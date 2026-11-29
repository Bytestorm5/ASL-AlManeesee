/* Whether this build carries the development fixtures: the example matn
   (src/poems/example.ts) and the example Qurʾān recitation
   (fixtures/quran-recitation.json). Never in a production build.

   Replaced at build time: by Vite (astro.config.ts, vitest.config.ts) for the
   pages and tests, and by Wrangler (`--define`) for the worker. Where nothing
   defines it — a Node script such as `npm run pdf`, or the build's own
   integration — the same MUTUN_EXAMPLE=1 switch the build uses turns it on. */
declare const __INCLUDE_EXAMPLE__: boolean | undefined;
export const WITH_EXAMPLE: boolean = typeof __INCLUDE_EXAMPLE__ !== 'undefined'
  ? __INCLUDE_EXAMPLE__ === true
  : (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.MUTUN_EXAMPLE === '1';
