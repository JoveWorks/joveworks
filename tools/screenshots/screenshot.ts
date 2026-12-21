/**
 * Screenshots of the editor for the README and other documentation.
 *
 *   node tools/screenshots/screenshot.ts [--example <id>] [--out <file.png>]
 *        [--width 1600] [--height 900] [--scale 2] [--theme split|light|dark]
 *        [--split 0.5] [--keep] [--palette] [--embed canvas|notebook]
 *        [--only notebook]
 *
 * It builds the editor (with the public site's domains) into a
 * temporary folder, serves it on a local port, opens `?example=<id>` once
 * with the browser in light mode and once in dark mode, and joins the two
 * along a diagonal: light on the left, dark on the right. `--split` is where
 * the diagonal crosses the middle of the image, as a fraction of its width.
 * `--theme light` or `dark` writes one plain capture instead, which suits a
 * slide better than the split. `--keep` also writes the two plain captures
 * beside a split. `--embed` opens the editor as a page embedding it would
 * (`packages/editor/src/embed.ts`): the canvas alone, or with its NodeBook. The palette
 * is closed so the graph has the room; `--palette` keeps it open.
 * `--only notebook` captures the NodeBook panel alone, `--notebook-width`
 * wide, as the slide deck shows it beside its text (`docs/slides`), and
 * leaves out the empty caption and author prompts as an embed does; it needs
 * `--theme light` or `dark`.
 *
 * The browser is the Chromium that Playwright keeps in `~/.cache/ms-playwright`
 * (or `PLAYWRIGHT_CHROMIUM` if set); install one with
 * `pnpm exec playwright-core install chromium` if there is none.
 *
 * This never runs `pnpm dev`: it captures a production build, which is also
 * what students see.
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, type Browser } from 'playwright-core';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

const { values: args } = parseArgs({
  options: {
    example: { type: 'string', default: 'milling-power-envelope' },
    out: { type: 'string', default: 'docs/images/editor-overview.png' },
    width: { type: 'string', default: '1600' },
    height: { type: 'string', default: '900' },
    scale: { type: 'string', default: '2' },
    theme: { type: 'string', default: 'split' },
    embed: { type: 'string' },
    split: { type: 'string', default: '0.5' },
    keep: { type: 'boolean', default: false },
    palette: { type: 'boolean', default: false },
    only: { type: 'string' },
    'notebook-width': { type: 'string', default: '420' },
  },
});

const viewport = { width: Number(args.width), height: Number(args.height) };
const scale = Number(args.scale);
const out = resolve(ROOT, args.out);

const TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
};

function build(into: string): void {
  const result = spawnSync(join(ROOT, 'node_modules/.bin/vite'), ['build', '--outDir', into, '--emptyOutDir'], {
    cwd: join(ROOT, 'packages/editor'),
    env: { ...process.env, JOVEWORKS_DOMAINS: 'examples,photography,shafts', JOVEWORKS_CHANNEL: 'docs' },
    encoding: 'utf8',
  });
  if (result.status !== 0) throw new Error(`the editor build failed:\n${result.stdout}${result.stderr}`);
}

/** A static server for the build, falling back to index.html like the deployed site. */
function serve(dir: string): Promise<{ server: Server; url: string }> {
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname);
    const file = resolve(dir, `.${path}`);
    const target = file.startsWith(dir) && existsSync(file) && extname(file) !== '' ? file : join(dir, 'index.html');
    response.writeHead(200, { 'content-type': TYPES[extname(target)] ?? 'application/octet-stream' });
    response.end(readFileSync(target));
  });
  return new Promise((done) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address !== null ? address.port : 0;
      done({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

function chromiumPath(): string | undefined {
  if (process.env['PLAYWRIGHT_CHROMIUM']) return process.env['PLAYWRIGHT_CHROMIUM'];
  const cache = join(homedir(), '.cache/ms-playwright');
  if (!existsSync(cache)) return undefined;
  const found = readdirSync(cache)
    .filter((name) => /^chromium-\d+$/.test(name))
    .sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))
    .map((name) => join(cache, name, 'chrome-linux64/chrome'))
    .find((path) => existsSync(path));
  return found;
}

async function capture(browser: Browser, url: string, colorScheme: 'light' | 'dark'): Promise<Buffer> {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, colorScheme, locale: 'en-GB' });
  // A first visit opens the walkthrough over the canvas; the screenshot is of a returning user.
  await context.addInitScript(() => window.localStorage.setItem('joveworks:settings:tutorialSeen', 'true'));
  if (args.only === 'notebook') {
    await context.addInitScript((width) => window.localStorage.setItem('joveworks:settings:notebookWidth', width), args['notebook-width']);
  }
  const page = await context.newPage();
  await page.goto(url, { waitUntil: 'networkidle' });
  // A report for a reader: the empty prompts an embed leaves out (styles.css), left out here too.
  if (args.only === 'notebook') {
    await page.addStyleTag({ content: '.caption:placeholder-shown, .notebook-author:placeholder-shown { display: none; }' });
  }
  await page.waitForSelector('.react-flow__node');
  // An example opens its own tour, zoomed onto one node: close it and show the whole graph.
  const closeTour = page.getByRole('button', { name: 'Close tutorial' });
  if (await closeTour.isVisible().catch(() => false)) await closeTour.click();
  if (!args.palette && args.embed === undefined) await page.getByRole('button', { name: 'Close palette' }).click();
  await page.locator('.react-flow__controls-fitview').click();
  await page.mouse.move(0, viewport.height - 1);
  // Let the plots lay out and the fit-to-view animation finish.
  await page.waitForTimeout(1500);
  const png = args.only === 'notebook'
    ? await page.locator('aside.right').screenshot({ type: 'png' })
    : await page.screenshot({ type: 'png' });
  await context.close();
  return png;
}

/** Light on the left, dark on the right, joined along a diagonal with a thin rule. */
async function split(browser: Browser, light: Buffer, dark: Buffer): Promise<Buffer> {
  const at = Number(args.split);
  const lean = 0.12; // how far the diagonal leans, as a fraction of the width
  const top = (at + lean / 2) * 100;
  const bottom = (at - lean / 2) * 100;
  const image = (png: Buffer): string => `data:image/png;base64,${png.toString('base64')}`;
  const html = `<!doctype html><html><head><style>
    html, body { margin: 0; width: ${viewport.width}px; height: ${viewport.height}px; overflow: hidden; }
    img, svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    .dark { clip-path: polygon(${top}% 0, 100% 0, 100% 100%, ${bottom}% 100%); }
  </style></head><body>
    <img src="${image(light)}">
    <img class="dark" src="${image(dark)}">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none">
      <line x1="${top}" y1="0" x2="${bottom}" y2="100" stroke="#8a8f98" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
    </svg>
  </body></html>`;
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale });
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  const png = await page.screenshot({ type: 'png' });
  await context.close();
  return png;
}

async function main(): Promise<void> {
  const executablePath = chromiumPath();
  if (executablePath === undefined) {
    throw new Error('no Chromium found: run `pnpm exec playwright-core install chromium`, or set PLAYWRIGHT_CHROMIUM');
  }
  if (args.only !== undefined && args.only !== 'notebook') throw new Error(`--only is notebook, not '${args.only}'`);
  if (args.only !== undefined && args.theme === 'split') throw new Error('--only needs --theme light or dark');
  const dir = mkdtempSync(join(tmpdir(), 'joveworks-screenshot-'));
  try {
    build(dir);
    const { server, url } = await serve(dir);
    const browser = await chromium.launch({ executablePath });
    try {
      const page = `${url}?example=${encodeURIComponent(args.example)}${args.embed === undefined ? '' : `&embed=${encodeURIComponent(args.embed)}`}`;
      if (args.theme === 'light' || args.theme === 'dark') {
        writeFileSync(out, await capture(browser, page, args.theme));
        console.log(`wrote ${out}`);
        return;
      }
      if (args.theme !== 'split') throw new Error(`--theme is split, light or dark, not '${args.theme}'`);
      const light = await capture(browser, page, 'light');
      const dark = await capture(browser, page, 'dark');
      writeFileSync(out, await split(browser, light, dark));
      if (args.keep) {
        writeFileSync(out.replace(/\.png$/, '.light.png'), light);
        writeFileSync(out.replace(/\.png$/, '.dark.png'), dark);
      }
      console.log(`wrote ${out}`);
    } finally {
      await browser.close();
      server.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

await main();
