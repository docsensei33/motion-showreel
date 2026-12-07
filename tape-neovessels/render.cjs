// Renders the scene frame by frame in headless Chromium and writes PNGs.
// usage: node render.cjs --out frames [--scale 1] [--start 0] [--end N] [--step 1] [--times 1.0,4.5]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, arr) => {
  if (a.startsWith('--')) acc.push([a.slice(2), arr[i + 1]]);
  return acc;
}, []));
const ROOT = path.resolve(__dirname, '..');
const OUT = path.resolve(args.out || path.join(__dirname, 'frames'));
const SCALE = args.scale || '1';
fs.mkdirSync(OUT, { recursive: true });

const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
  if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream' });
  fs.createReadStream(p).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch({
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  });
  const W = Math.round(1080 * parseFloat(SCALE)), H = Math.round(1920 * parseFloat(SCALE));
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  page.on('console', (m) => console.log('[page]', m.type(), m.text().slice(0, 2000)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://localhost:${port}/tape-neovessels/index.html?scale=${SCALE}`);
  await page.waitForFunction('window.ready === true', null, { timeout: 300000 });
  console.log('stats', await page.evaluate(() => JSON.stringify(window.stats)));
  if (args.dbg) await page.evaluate((d) => { window.DBG = JSON.parse(d); }, args.dbg);
  const total = await page.evaluate(() => window.TOTAL_FRAMES);

  const jobs = [];
  if (args.times) {
    for (const t of args.times.split(',')) jobs.push({ t: parseFloat(t), name: `t_${parseFloat(t).toFixed(2)}.png` });
  } else {
    const start = parseInt(args.start || '0'), end = parseInt(args.end || String(total - 1)), step = parseInt(args.step || '1');
    for (let f = start; f <= end; f += step) jobs.push({ f, name: `f_${String(f).padStart(4, '0')}.png` });
  }
  const t0 = Date.now();
  for (const [k, j] of jobs.entries()) {
    const ts = Date.now();
    const url = j.t !== undefined
      ? await page.evaluate((t) => window.renderTime(t), j.t)
      : await page.evaluate((f) => window.renderFrame(f), j.f);
    fs.writeFileSync(path.join(OUT, j.name), Buffer.from(url.split(',')[1], 'base64'));
    if (k % 10 === 0 || jobs.length < 20) console.log(`${j.name} ${(Date.now() - ts)}ms  (${k + 1}/${jobs.length})`);
  }
  console.log(`done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  await browser.close();
  server.close();
})().catch((e) => { console.error(e); process.exit(1); });
