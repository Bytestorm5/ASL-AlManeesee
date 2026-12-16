/* End-to-end smoke test: the real worker serving a real build, driven in
   Chromium. Self-contained — its own build directory, its own empty local
   bucket, its own password — so it runs the same on a laptop and in CI.

     npm run test:e2e        (MUTUN_EXAMPLE=1: the test reads the same
                             example-build config the build it tests uses)

   1. builds the site with the example matn compiled in;
   2. starts `wrangler dev` on that build with a fresh R2 state;
   3. loads the fixture through the admin API (scripts/seed-example.ts);
   4. checks the pages a reader and an editor depend on, failing on any
      console error or failed request. */
import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chromium, type Page } from 'playwright';
import { ADMIN_PATH } from '../src/config/site.ts';
import { LECTURES, lectureHref } from '../src/lectures/index.ts';
import { SHOWN_LISTS, SHOWN_QURAN, SHOWN_SECTIONS } from '../src/config/sections.ts';
import type { Recitation } from '../src/quran/types.ts';

const PORT = Number(process.env.E2E_PORT || 8790);
const ORIGIN = `http://127.0.0.1:${PORT}`;
const PASSWORD = 'e2e-password';
const root = path.join(import.meta.dirname, '..');
const work = await mkdtemp(path.join(tmpdir(), 'asl-e2e-'));
const outDir = path.join(work, 'dist');

function run(cmd: string, args: string[], env: Record<string, string> = {}): Promise<void> {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
    p.on('exit', (code) => (code ? reject(new Error(`${cmd} ${args.join(' ')} exited ${code}`)) : resolve()));
  });
}

async function waitFor(url: string, ms = 60000): Promise<void> {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try { if ((await fetch(url)).ok) return; } catch { /* not up yet */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`timed out waiting for ${url}`);
}

const failures: string[] = [];
function check(ok: unknown, what: string): void {
  console.log(`${ok ? '✓' : '✗'} ${what}`);
  if (!ok) failures.push(what);
}

/** Open a page, collecting console errors and failed same-origin requests. */
async function open(page: Page, url: string): Promise<string[]> {
  const problems: string[] = [];
  page.removeAllListeners('console');
  page.removeAllListeners('pageerror');
  page.removeAllListeners('requestfailed');
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('requestfailed', (r) => { if (r.url().startsWith(ORIGIN)) problems.push(`request failed: ${r.url()}`); });
  await page.goto(ORIGIN + url, { waitUntil: 'networkidle' });
  return problems;
}

let worker: ChildProcess | undefined;
try {
  await run('npx', ['astro', 'build', '--outDir', outDir], { MUTUN_EXAMPLE: '1' });
  /* the fixture's Qurʾān "recitation" (tones), into the bucket the worker will serve */
  const RECITATION = JSON.parse(await readFile(path.join(root, 'fixtures/quran-recitation.json'), 'utf8')) as Recitation;
  for (const a of Object.values(RECITATION.surahs)) {
    const key = RECITATION.audio.replace(/^\/media\//, '') + a.file;
    await run('npx', ['wrangler', 'r2', 'object', 'put', `asl-almaneesee/${key}`, '--file', path.join('fixtures/quran', a.file),
      '--content-type', 'audio/mp4', '--local', '--persist-to', path.join(work, 'state')]);
  }
  /* Run wrangler itself (not through npx) as the head of its own process
     group, so stopping it below also stops the workerd it starts. */
  worker = spawn(path.join(root, 'node_modules/.bin/wrangler'), ['dev', '--port', String(PORT), '--assets', outDir,
    '--persist-to', path.join(work, 'state'), '--define', '__INCLUDE_EXAMPLE__:true', '--var', `ADMIN_PASSWORD:${PASSWORD}`],
  { cwd: root, stdio: 'ignore', detached: true });
  await waitFor(`${ORIGIN}/api/manifest`);
  await run('node', ['scripts/seed-example.ts', '--origin', ORIGIN], { ADMIN_PASSWORD: PASSWORD });

  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  /* The walkthrough auto-plays 800 ms into a first visit and covers the page;
     whether a click lands before or after it is a race, not a result. */
  await page.addInitScript(() => { try { localStorage.setItem('asl-tour', '1'); localStorage.setItem('asl-home-tour', '1'); } catch { /* ignore */ } });

  // ── the reading page ──
  let problems = await open(page, '/example');
  check(problems.length === 0, `/example loads cleanly ${problems.join(' | ')}`);
  check(await page.locator('#main .verse').count() === 8, '/example renders all 8 abyāt');
  check(await page.locator('#tocGrid .toc-card').count() === 2, 'contents lists both chapters');
  check(await page.locator('.hemi .ann[data-tp]').count() >= 1, 'a ramz is drawn above its word');
  check(await page.locator('.nk-mark').count() === 1, 'the bayt that differs between editions carries ⇄');
  await page.locator('#ch1').scrollIntoViewIfNeeded();
  await page.waitForSelector('#ch1 .hemi .seg[data-g]');
  check(true, 'word-gloss spans are built as the chapter comes into view');
  await page.locator('#viewBtn').click();
  await page.locator('#viewDrop [data-k="en"]').click();
  check(await page.locator('#main .verse .translation').first().isVisible(), 'the Translation menu shows English');

  // ── the home page (the example is a draft, so the collection is empty) ──
  problems = await open(page, '/');
  check(problems.length === 0, `/ loads cleanly ${problems.join(' | ')}`);
  check(await page.locator('a[href^="/example"]').count() === 0, 'drafts are not listed on the home page');

  check(await page.locator('.sec-tab').count() === SHOWN_SECTIONS.length, `home shows a tab for each shown section (${SHOWN_SECTIONS.map((s) => s.short).join(', ')})`);
  check(await page.locator('#tab-shuruh').count() === (SHOWN_SECTIONS.some((s) => s.id === 'shuruh') ? 1 : 0), 'a hidden section has no tab');
  check(await page.locator('.sec-panel:not([hidden])').count() === 1, 'home shows one section at a time');
  const firstList = SHOWN_LISTS[0];
  if (firstList) {
    await page.click(`#tab-${firstList.id}`);
    check(await page.locator(`#sec-${firstList.id}`).isVisible() && !(await page.locator('#sec-mutun').isVisible()), `the ${firstList.en} tab swaps the list`);
  }

  // ── the Qurʾān: the list, a sūrah, and the text following the recitation ──
  if (SHOWN_QURAN) {
    problems = await open(page, '/quran');
    check(problems.length === 0, `/quran loads cleanly ${problems.join(' | ')}`);
    check(await page.locator('.qi-row').count() === 114, '/quran lists the 114 sūrahs');
    await page.fill('#qiFind', 'ikhlas');
    check(await page.locator('.qi-row:not([hidden])').count() === 1, 'the search finds a sūrah by name, without its marks');
    problems = await open(page, '/quran/112');
    check(problems.length === 0, `/quran/112 loads cleanly ${problems.join(' | ')}`);
    check(await page.locator('.qr-basmalah[data-a="0"]').count() === 1 && await page.locator('.ay[id]').count() === 4, 'a sūrah shows its basmalah and its āyāt');
    check(await page.locator('.qr-sheet .qr-band:not(a)').count() === 1 && await page.locator('.qr-sheet').count() === await page.locator('.qr-sheet .qr-folio').count(), 'a sūrah is set as muṣḥaf pages: its band on the first, a page number on each');
    check(await page.locator('.qr-sheet[data-pg="604"] .qr-x').count() === 2, 'its page is the whole page, the sūrahs beside it included (604: al-Falaq and al-Nās)');
    await page.waitForSelector('.qr-text[data-fit]', { state: 'attached', timeout: 10000 }).catch(() => undefined);
    const lines = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.ln')].map((l) => {
      const r = document.createRange();
      r.selectNodeContents(l);
      return { f: r.getBoundingClientRect().width / l.getBoundingClientRect().width, at: `page ${l.closest<HTMLElement>('.qr-sheet')?.dataset.pg}${l.closest('.qr-x') ? ', another sūrah' : ''}, --s ${l.style.getPropertyValue('--s') || '1'}: ${(l.textContent ?? '').slice(0, 24)}…` };
    }));
    const widest = lines.reduce((a, b) => (b.f > a.f ? b : a), { f: 0, at: '' });
    check(lines.length > 0 && widest.f <= 1.003, `each of the muṣḥaf's lines fits the page (${lines.length} lines, widest ${widest.f.toFixed(3)}${widest.f > 1.003 ? ` at ${widest.at}` : ''})`);
    check(await page.locator('#qrPlayer').isVisible(), 'a recited sūrah has its player');
    await page.click('.qp-main');
    await page.waitForFunction(() => document.querySelector('.ay.on, .qr-basmalah.on'), null, { timeout: 8000 }).catch(() => undefined);
    check(await page.locator('.ay.on, .qr-basmalah.on').count() === 1, 'the āyah being recited is lit');
    await page.click('#a3');
    await page.click('.qr-pop [data-p="play"]');
    await page.waitForTimeout(800);
    check(await page.locator('#a3.on').count() === 1, 'tapping an āyah plays from it');
    await page.click('.qp-main');
    await page.click('#a2');
    await page.click('.qr-pop [data-p="mark"]');
    await open(page, '/quran/112');
    check(await page.locator('#a2.bm').count() === 1 && await page.locator('.qr-text .ay svg').count() === 0, 'a bookmarked āyah keeps its end sign highlighted, with nothing added to the text');
    await page.click('#qrBmBtn');
    check(await page.locator('#qrBmN').textContent() === '1' && await page.locator('.qb-row').count() === 1, 'the top bar’s ribbon button lists every bookmark');
    await page.keyboard.press('Escape');
    check(await page.locator('#qpMsg').textContent().then((t) => /stopped at āyah/.test(t ?? '')), 'a sūrah opens where the reader stopped');
    await open(page, '/quran#bookmarks');
    check(await page.locator('.qi-mark').count() === 1, 'the Bookmarks tab lists it');
    problems = await open(page, '/quran/2');
    check(problems.length === 0 && await page.locator('.ay[id]').count() === 286, `a sūrah with no recording yet is its text alone (286 āyāt) ${problems.join(' | ')}`);
    check(await page.locator('.qr-sheet[data-pg="9"] .ln').count() === 15 && await page.locator('.qr-sheet[data-pg="9"] .ln').last().locator('.an').textContent() === '۝٦١', 'a page of the muṣḥaf has its fifteen lines, ending where the print does');
    check(await page.locator('.qr-sheet[data-pg="9"] .qr-mq').textContent() === 'ثلاثة أرباع الحزب ١'
      && await page.locator('#a60 .rb').count() === 1 && (await page.locator('#a60').textContent())!.startsWith('۞'),
      'a quarter of a ḥizb has the rubʿ sign in the text (still ۞ when copied) and its name in the margin (2:60)');
    // the pages turn right to left: facing pages on a wide screen, one on a phone
    const shown = () => page.evaluate(() => {
      const box = document.getElementById('qrText')!.getBoundingClientRect();
      return [...document.querySelectorAll<HTMLElement>('.qr-sheet')].filter((sh) => {
        const r = sh.getBoundingClientRect();
        return Math.min(r.right, box.right) - Math.max(r.left, box.left) > r.width / 2;
      }).map((sh) => sh.dataset.pg).join('+');
    });
    const settle = () => page.waitForTimeout(900);
    check(await shown() === '1+2', 'a sūrah opens on its first page, facing the page before it (al-Baqarah begins on page 2)');
    const still = () => page.evaluate(() => {
      const se = document.scrollingElement!;
      const main = document.getElementById('qrMain')!;
      // nothing of the sūrah's part of the page shows but its strip of pages
      const other = [...main.children].filter((el) => !el.matches('.qr-pager, script') && el.getBoundingClientRect().width > 1);
      return document.documentElement.classList.contains('qr-still') && se.scrollHeight <= innerHeight && other.length === 0;
    });
    check(await still(), 'a sūrah’s screen is the ribbon, the page and nothing else, and holds still');
    check(await page.locator('#qrSnPrev').textContent() === 'al-Fātiḥah' && (await page.locator('#qrSnNext').textContent())?.trim() === 'Āl ʿImrān',
      'the top ribbon names the sūrahs either side');
    check(await page.evaluate(() => {
      const x = (id: string) => document.getElementById(id)!.getBoundingClientRect().left;
      const [nx, t, pv] = [x('qrSnNext'), x('qrBarT'), x('qrSnPrev')];
      const turns = [...document.querySelectorAll<HTMLElement>('.qr-turn')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
      return nx < t && t < pv && turns[0]!.dataset.turn === '1' && turns[1]!.dataset.turn === '-1';
    }), 'right to left: the next sūrah and the next-page arrow on the left, the ones before on the right');
    await page.click('.qr-turn[data-turn="1"]');
    await settle();
    check(await shown() === '3+4', 'the next-page button turns to the next two facing pages');
    await page.keyboard.press('ArrowRight');
    await settle();
    check(await shown() === '1+2', 'the right arrow key turns back');
    await page.setViewportSize({ width: 390, height: 844 });
    await settle();
    const one = await shown();
    await page.keyboard.press('ArrowLeft');
    await settle();
    check(/^\d+$/.test(one) && await shown() === String(Number(one) + 1), `on a phone one page shows, and the left arrow key turns to the next (${one} → ${await shown()})`);
    const fit = await page.evaluate(() => {
      const strip = document.getElementById('qrText')!.getBoundingClientRect();
      return strip.height <= innerHeight - document.querySelector<HTMLElement>('.gbar')!.offsetHeight + 1 && document.documentElement.scrollWidth <= innerWidth;
    });
    check(fit, 'a whole page fits a phone’s screen, with nothing wider than it');
    check(await still(), 'and holds still there too');
    // pinched in, a finger moves about the page rather than turning it; pinched out, a swipe turns it again
    {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
      const swipe = async () => {
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 60, y: 400 }] });
        for (let i = 1; i <= 12; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: 60 + 20 * i, y: 400 }] });
        await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        await settle();
      };
      const at = await shown();
      await cdp.send('Input.synthesizePinchGesture', { x: 195, y: 400, scaleFactor: 2, relativeSpeed: 400 });
      await page.waitForTimeout(600);
      const zoomed = await page.evaluate(() => document.documentElement.classList.contains('qr-zoomed')
        && getComputedStyle(document.documentElement).overflowY === 'visible'
        && getComputedStyle(document.getElementById('qrText')!).touchAction === 'auto');
      await swipe();
      check(zoomed && await shown() === at, `pinched in, the page can be moved about with a finger and a swipe does not turn it (${at} → ${await shown()})`);
      await cdp.send('Input.synthesizePinchGesture', { x: 60, y: 100, scaleFactor: 0.3, relativeSpeed: 400 });
      await page.waitForTimeout(600);
      await swipe();
      check(await still() && await shown() === String(Number(at) + 1), `pinched back out, it holds still and a swipe turns it again (${at} → ${await shown()})`);
      await page.keyboard.press('ArrowRight');
      await settle();
      await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await cdp.detach();
    }
    await page.click('#qrAa');
    check(await page.evaluate(() => getComputedStyle(document.getElementById('qrText')!).display) === 'block', 'large print stacks the pages instead');
    await page.click('#qrAa');
    // a phone too short for a whole page: read down to its foot, turn, and the next opens at its top
    await page.setViewportSize({ width: 375, height: 520 });
    await settle();
    const from = await shown();
    await page.evaluate(() => scrollBy(0, document.getElementById('qrText')!.getBoundingClientRect().bottom - innerHeight));
    await page.waitForTimeout(300);
    await page.keyboard.press('ArrowLeft');
    await settle();
    const top = await page.evaluate(() => document.getElementById('qrText')!.getBoundingClientRect().top - document.querySelector<HTMLElement>('.gbar')!.getBoundingClientRect().bottom);
    check(await shown() === String(Number(from) + 1) && Math.abs(top) <= 2, `on a phone too short for a page, a page turned to opens at its top (${from} → ${await shown()}, ${Math.round(top)}px from the bar)`);
    await page.setViewportSize({ width: 1280, height: 900 });
    await open(page, '/quran/1');
    await open(page, '/quran/2#a61');
    await settle();
    check(await shown() === '9+10', 'an āyah’s address opens its page (2:61, a right-hand page, with the page facing it)');
    await page.evaluate(() => { location.hash = '#a100'; });
    await settle();
    check(await shown() === '15+16', 'so does following one within the page (2:100)');
    // a sūrah that begins part way down a page: that page is whole, and turning on crosses into the next sūrah
    await open(page, '/quran/5');
    await settle();
    check(await shown() === '105+106' && await page.locator('.qr-sheet[data-pg="106"] .qr-x[data-s="4"]').count() === 1
      && await page.locator('.qr-sheet[data-pg="106"] .qr-band:not(a)').count() === 1,
      `al-Māʾidah opens on page 106 as the muṣḥaf has it, after the end of al-Nisāʾ (${await shown()})`);
    await page.keyboard.press('ArrowRight');
    await page.waitForURL(/\/quran\/4$/, { timeout: 5000 }).catch(() => undefined);
    await settle();
    check(/\/quran\/4$/.test(page.url()) && await shown() === '103+104' && await page.locator('#a176').count() === 1,
      `turning back past a sūrah's first page carries on into the one before it (${page.url()}, ${await shown()})`);
    // the navigator: Ctrl K, a sūrah and āyah typed as 2:255
    await page.keyboard.press('Control+k');
    check(await page.locator('.qg-ov .qg').isVisible(), 'Ctrl K opens the navigator');
    await page.fill('.qg-in', '2:255');
    await page.keyboard.press('Enter');
    await page.waitForURL(/\/quran\/2#a255$/, { timeout: 5000 }).catch(() => undefined);
    await settle();
    check(/\/quran\/2#a255$/.test(page.url()) && (await shown()).split('+').includes('42'), `typing 2:255 goes to Āyat al-Kursī, on page 42 (${page.url()}, ${await shown()})`);
    const map = await (await fetch(`${ORIGIN}/sitemap.xml`)).text();
    check(map.includes('/quran/114<'), 'the sitemap lists the sūrahs');
  }

  const written = LECTURES.find((l) => l.written);
  if (written) {
    await open(page, lectureHref(written));
    const pairs = await page.locator('.ls-p').count();
    const bothShown = await page.locator('.ls-p').first().locator('.ar').isVisible() && await page.locator('.ls-p').first().locator('.en').isVisible();
    check(pairs > 0 && bothShown, `a written lecture shows each paragraph's Arabic with its English under it (${pairs} paragraphs)`);
    await page.click('.ls-show [data-show="ar"]');
    check(!(await page.locator('.ls-p .en').first().isVisible()), 'its switch shows the Arabic alone');
  }

  // ── PDFs: an upload is stored and served as a PDF; a book offers the one its entry names ──
  const withPdf = LECTURES.find((x) => x.pdf);
  if (withPdf) {
    const body = new TextEncoder().encode('%PDF-1.4\n% e2e\n%%EOF\n');
    const put = await fetch(`${ORIGIN}/api/pdfs/${withPdf.id}/E2E-Check.pdf`, {
      method: 'PUT', body, headers: { 'x-admin-password': PASSWORD, 'content-type': 'application/pdf' },
    });
    const out = (await put.json().catch(() => ({}))) as { url?: string };
    const got = out.url ? await fetch(ORIGIN + out.url) : null;
    check(put.ok && got?.ok && /application\/pdf/.test(got.headers.get('content-type') ?? ''), `an uploaded PDF is served as a PDF (${put.status} ${got?.headers.get('content-type')})`);
    await got?.body?.cancel();
    if (withPdf.written) {
      await open(page, lectureHref(withPdf));
      check(await page.locator(`.ls-dl a[download][href="${withPdf.pdf!.url}"]`).count() === 1, `${lectureHref(withPdf)} offers its PDF`);
    }
  }

  for (const url of [...SHOWN_LISTS.map((x) => x.list.path), ...LECTURES.filter((l) => l.written).map(lectureHref), '/guide', '/privacy', '/layout-check', '/does-not-exist']) {
    problems = await open(page, url);
    check(problems.filter((p) => !(url === '/does-not-exist' && p.includes('404'))).length === 0, `${url} loads cleanly ${problems.join(' | ')}`);
  }

  // ── the admin tools load, and the password gate accepts the password ──
  const TOOLS = ['', '/editor', '/content', '/import', '/recordings', '/upload', '/loader', '/orthography', '/pdfs'];
  for (const url of TOOLS.map((t) => ADMIN_PATH + t)) {
    problems = await open(page, url);
    check(problems.length === 0, `${url} loads cleanly ${problems.join(' | ')}`);
  }

  // ── …and stay out of sight: not at the guessable address, not indexed or
  //    followed, not sent as a referrer, never named on a public page ──
  for (const t of ['', '/editor']) {
    check((await fetch(`${ORIGIN}/admin${t}`)).status === 404, `/admin${t} is not served`);
  }
  for (const t of TOOLS) {
    const h = await fetch(`${ORIGIN}${ADMIN_PATH}${t}`);
    check((h.headers.get('x-robots-tag') ?? '').includes('noindex, nofollow')
      && h.headers.get('referrer-policy') === 'no-referrer', `${ADMIN_PATH}${t} is served noindex, nofollow, no-referrer`);
  }
  const publicPages = ['/', ...SHOWN_LISTS.map((x) => x.list.path), ...(SHOWN_QURAN ? ['/quran', '/quran/1'] : []), ...LECTURES.filter((l) => l.written).map(lectureHref), '/guide', '/privacy', '/robots.txt', '/sitemap.xml', '/manifest.webmanifest', '/sw.js'];
  const named = [];
  for (const u of publicPages) if ((await (await fetch(ORIGIN + u)).text()).includes(ADMIN_PATH)) named.push(u);
  check(named.length === 0, `no public page names the admin path ${named.join(' ')}`);
  const sw = await fetch(`${ORIGIN}/sw.js`);
  check(sw.ok && (await sw.text()).includes('asl-shell-'), 'the service worker is built');

  await browser.close();
} finally {
  if (worker?.pid) { try { process.kill(-worker.pid, 'SIGTERM'); } catch { /* already gone */ } }
  await rm(work, { recursive: true, force: true });
}

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed`);
  process.exitCode = 1;
} else console.log('\nAll end-to-end checks passed.');
