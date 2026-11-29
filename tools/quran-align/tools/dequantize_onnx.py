#!/usr/bin/env python3
"""Turn the dynamically-quantized (int8 MatMul) FastConformer ONNX back into an fp32 graph.

ONNX Runtime's dynamic quantization quantizes each MatMul's *activation* per tensor at run time
(DynamicQuantizeLinear). On long inputs the per-tensor range grows and every frame loses precision.
Here each  DynamicQuantizeLinear -> MatMulInteger -> Cast -> Mul(scale)  chain becomes a float MatMul
with the weight dequantized once:  W = (W_q - W_zp) * W_scale.  Weights keep int8 precision; activations
stay float.

Usage: python3 tools/dequantize_onnx.py model_int8.onnx model_fp32w.onnx
"""
import collections
import sys

import numpy as np
import onnx
from onnx import helper, numpy_helper


def main(src, dst):
    m = onnx.load(src)
    g = m.graph
    init = {i.name: i for i in g.initializer}
    prod, cons = {}, collections.defaultdict(list)
    for n in g.node:
        for o in n.output:
            prod[o] = n
        for i in n.input:
            cons[i].append(n)
    remove, new_inits, replace = set(), [], {}
    for n in g.node:
        if n.op_type != "MatMulInteger":
            continue
        dq = prod[n.input[0]]
        assert dq.op_type == "DynamicQuantizeLinear"
        x_float = dq.input[0]
        (cast,) = cons[n.output[0]]
        (mul,) = cons[cast.output[0]]
        assert cast.op_type == "Cast" and mul.op_type == "Mul"
        scale_name = [i for i in mul.input if i != cast.output[0]][0]
        scale_node = prod.get(scale_name)  # Mul(x_scale, w_scale)
        w_scale_name = [i for i in scale_node.input if i in init][0]
        w_q = numpy_helper.to_array(init[n.input[1]]).astype(np.float32)
        w_zp = numpy_helper.to_array(init[n.input[3]]).astype(np.float32) if len(n.input) > 3 else 0.0
        w_s = numpy_helper.to_array(init[w_scale_name]).astype(np.float32)
        w = ((w_q - w_zp) * w_s).astype(np.float32)
        wname = n.input[1].replace("_quantized", "") + "_deq"
        new_inits.append(numpy_helper.from_array(w, wname))
        replace[id(mul)] = helper.make_node("MatMul", [x_float, wname], [mul.output[0]], name=n.name + "_fp")
        remove.update({id(n), id(cast), id(scale_node)})
    nodes = []
    for n in g.node:
        if id(n) in replace:
            nodes.append(replace[id(n)])
        elif id(n) not in remove:
            nodes.append(n)
    # drop DynamicQuantizeLinear nodes nobody consumes any more
    used = {i for n in nodes for i in n.input} | {o.name for o in g.output}
    nodes = [n for n in nodes if not (n.op_type == "DynamicQuantizeLinear" and not any(o in used for o in n.output))]
    del g.node[:]
    g.node.extend(nodes)
    used = {i for n in nodes for i in n.input}
    keep = [i for i in g.initializer if i.name in used]
    del g.initializer[:]
    g.initializer.extend(keep + new_inits)
    onnx.checker.check_model(m)
    onnx.save(m, dst)
    print(f"wrote {dst}: {sum(1 for n in nodes if n.op_type == 'MatMul')} float MatMuls, "
          f"{sum(1 for n in nodes if n.op_type == 'MatMulInteger')} int8 left")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
