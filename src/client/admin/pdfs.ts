/* PDFs (/not-an-admin/pdfs): upload a PDF for an entry of
   src/lectures/registry.ts and get the line its entry needs; list what is
   stored. Each upload is a new version (src/worker/routes/pdfs.ts), so
   nothing here replaces or deletes a file.

   Runs as the page's module script, so it does its wiring at import time. */
import { LECTURES, lectureKind } from '../../lectures/index.ts';
import { pdfFileName } from '../../shared/media.ts';
import { ApiError, PASSWORD_HEADER, listPdfs, pdfUploadUrl, type PdfUploaded, type StoredPdf } from '../api.ts';
import { signIn, storedPassword } from './auth.ts';

function $<T extends HTMLElement = HTMLElement>(sel: string): T {
  const el = document.querySelector<T>(sel);
  if (!el) throw new Error(`${sel} is missing from the page`);
  return el;
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const size = (b: number) => (b < 1048576 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const titleOf = (id: string) => LECTURES.find((l) => l.id === id)?.title ?? id;

main();

function main(): void {
  if (!LECTURES.length) return;
  let PW = '';

  const sel = $<HTMLSelectElement>('#entry'), fileIn = $<HTMLInputElement>('#file'), nameIn = $<HTMLInputElement>('#name');
  const send = $<HTMLButtonElement>('#send');

  /* Books first (this is where most PDFs go), then the rest, each by title. */
  const order = [...LECTURES].sort((a, b) => Number(b.kind === 'book') - Number(a.kind === 'book') || a.title.localeCompare(b.title));
  for (const l of order) {
    const o = document.createElement('option');
    o.value = l.id; o.textContent = `${l.title} (${lectureKind(l) || 'Lecture'})`;
    sel.appendChild(o);
  }
  /* The download's name comes from the entry's English title, until it is typed over. */
  let typed = false;
  const suggest = () => { if (!typed) nameIn.value = pdfFileName(titleOf(sel.value)) ?? ''; ready(); };
  sel.addEventListener('change', suggest);
  nameIn.addEventListener('input', () => { typed = true; ready(); });
  fileIn.addEventListener('change', ready);
  suggest();

  function ready(): void { send.disabled = !(fileIn.files?.length && nameIn.value.trim()); }
  function say(t: string, k: 'ok' | 'err' | 'warn' = 'ok'): void { const m = $('#msg'); m.className = 'msg ' + k; m.textContent = t; }
  function quiet(): void { $('#msg').className = 'msg'; $('#msg').textContent = ''; }

  async function unlock(pw = $<HTMLInputElement>('#pw').value.trim()): Promise<void> {
    if (!pw) return;
    const btn = $<HTMLButtonElement>('#unlock');
    btn.disabled = true; $('#gateMsg').textContent = '';
    let ok: boolean;
    try { ok = await signIn(pw); }
    catch { btn.disabled = false; $('#gateMsg').textContent = 'Could not reach the server.'; return; }
    btn.disabled = false;
    if (!ok) { $('#gateMsg').textContent = 'Wrong password.'; return; }
    PW = pw;
    $('#gate').classList.add('hidden'); $('#main').classList.remove('hidden');
    void refresh();
  }
  $('#unlock').addEventListener('click', () => { void unlock(); });
  $('#pw').addEventListener('keydown', (e) => { if (e.key === 'Enter') void unlock(); });
  if (storedPassword()) void unlock(storedPassword());

  async function refresh(): Promise<void> {
    const box = $('#stored');
    let files: StoredPdf[];
    try { files = (await listPdfs(PW)).files; }
    catch (e) { box.innerHTML = `<div class="msg-in">Could not read the stored PDFs${e instanceof ApiError ? `: ${esc(e.message)}` : ''}.</div>`; return; }
    if (!files.length) { box.innerHTML = '<div class="msg-in">No PDF is stored yet.</div>'; return; }
    const offered = new Set(LECTURES.flatMap((l) => (l.pdf ? [l.pdf.url] : [])));
    box.innerHTML = '<ul class="pdfs">' + files.map((f) => '<li>'
      + `<div class="pt">${esc(titleOf(f.lecture))}${offered.has(f.url) ? '<span class="pill">Offered</span>' : ''}</div>`
      + `<div class="pm">v${f.version} · ${size(f.bytes)} · uploaded ${esc(new Date(f.uploadedAt).toLocaleDateString())}</div>`
      + `<a href="${esc(f.url)}" target="_blank" rel="noopener">${esc(f.file)}</a></li>`).join('') + '</ul>';
  }

  send.addEventListener('click', () => {
    const file = fileIn.files?.[0];
    const name = pdfFileName(nameIn.value.trim());
    if (!file) return;
    if (!name) { say('Give it a name in latin letters, digits and dashes, ending .pdf.', 'err'); return; }
    if (file.type && file.type !== 'application/pdf') { say('That file is not a PDF.', 'err'); return; }
    nameIn.value = name;
    quiet(); $('#done').classList.add('hidden');
    send.disabled = true; sel.disabled = true;
    const prog = $('#prog'), bar = $('#progBar');
    prog.classList.remove('hidden'); bar.style.width = '0';

    const xhr = new XMLHttpRequest();
    xhr.open('PUT', pdfUploadUrl(sel.value, name));
    xhr.setRequestHeader(PASSWORD_HEADER, PW);
    xhr.setRequestHeader('content-type', 'application/pdf');
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) bar.style.width = `${Math.round((e.loaded / e.total) * 100)}%`; };
    const finish = () => { send.disabled = false; sel.disabled = false; prog.classList.add('hidden'); ready(); };
    xhr.onerror = () => { finish(); say('The upload did not get through; check the connection and try again.', 'err'); };
    xhr.onload = () => {
      finish();
      let out: Partial<PdfUploaded> & { error?: string } = {};
      try { out = JSON.parse(xhr.responseText) as typeof out; } catch { /* not JSON */ }
      if (xhr.status !== 200 || !out.url) { say(out.error || `The upload failed (HTTP ${xhr.status}).`, 'err'); return; }
      $('#doneT').textContent = `Stored for ${titleOf(sel.value)} as version ${out.version} · ${size(out.bytes ?? 0)}.`;
      $('#line').textContent = `pdf: { url: '${out.url}', bytes: ${out.bytes} },`;
      $('#done').classList.remove('hidden');
      fileIn.value = ''; ready();
      void refresh();
    };
    xhr.send(file);
  });

  $('#copy').addEventListener('click', () => {
    const t = $('#line').textContent || '';
    void navigator.clipboard?.writeText(t).then(() => { $('#copy').textContent = 'Copied'; setTimeout(() => { $('#copy').textContent = 'Copy'; }, 1500); });
  });
}
