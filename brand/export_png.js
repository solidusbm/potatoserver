// Rasterise the type-free marks to PNG.
//
// Only the marks and favicons are exported: they are pure geometry, so the
// output is identical everywhere. The lockups contain live Helvetica Neue
// text, which this container does not have -- rasterising them here would
// silently bake in a substitute font. Export those from a machine with the
// real font, or convert their text to outlines first.
//
// Run: NODE_PATH=/opt/node22/lib/node_modules node brand/export_png.js

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, 'sas');
const OUT = path.join(SRC, 'png');

const JOBS = [
  ['mark-2color.svg', [512, 1024]],
  ['mark-mono-black.svg', [512, 1024]],
  ['mark-mono-cream.svg', [512, 1024]],
  ['mark-reverse.svg', [512, 1024]],
  ['favicon.svg', [32, 64, 180, 512]],
  ['favicon-small.svg', [16, 32, 48]],
];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [file, sizes] of JOBS) {
    const svg = fs.readFileSync(path.join(SRC, file), 'utf8');
    for (const size of sizes) {
      const page = await browser.newPage({
        viewport: { width: size, height: size },
        deviceScaleFactor: 1,
      });
      await page.setContent(
        `<html><body style="margin:0">
         <div style="width:${size}px;height:${size}px">${svg}</div>
         <style>svg{display:block;width:100%;height:100%}</style></body></html>`
      );
      const name = `${path.basename(file, '.svg')}-${size}.png`;
      await page.screenshot({
        path: path.join(OUT, name),
        omitBackground: true,
      });
      await page.close();
      console.log('wrote', path.join('brand/sas/png', name));
    }
  }
  await browser.close();
})();
