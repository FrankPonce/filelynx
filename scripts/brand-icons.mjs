// Raster favicons from the SVG favicon, for search engines and devices that want PNG/ICO
// (Google asks for a square icon in a multiple of 48 px). Run after `pnpm brand`.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';

// Black mark on transparent: search results and home screens draw icons on light backgrounds.
const svg = readFileSync('packages/ui/brand/favicon-black.svg');
const png = (size) => sharp(svg, { density: 384 }).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 }).toBuffer();

// iOS fills transparency with black, so the home-screen icon is white on a black square.
const appleIcon = (size) => {
  const white = svg.toString().replace('fill="#000000"', 'fill="#ffffff"').replace(/(<svg[^>]*viewBox="0 0 (\d+) (\d+)"[^>]*>)/, '$1<rect width="$2" height="$3" fill="#000"/>');
  return sharp(Buffer.from(white), { density: 384 }).resize(size, size).flatten({ background: '#000' }).png().toBuffer();
};

// ICO with embedded PNGs (16, 32, 48): the header and directory are written by hand.
async function ico(sizes) {
  const images = await Promise.all(sizes.map(png));
  const header = Buffer.alloc(6 + 16 * sizes.length);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(sizes.length, 4);
  let offset = header.length;
  sizes.forEach((s, i) => {
    const e = 6 + 16 * i;
    header.writeUInt8(s >= 256 ? 0 : s, e);
    header.writeUInt8(s >= 256 ? 0 : s, e + 1);
    header.writeUInt16LE(1, e + 4);
    header.writeUInt16LE(32, e + 6);
    header.writeUInt32LE(images[i].length, e + 8);
    header.writeUInt32LE(offset, e + 12);
    offset += images[i].length;
  });
  return Buffer.concat([header, ...images]);
}

for (const app of ['apps/web/public/', 'apps/workspace/public/']) {
  writeFileSync(app + 'favicon.ico', await ico([16, 32, 48]));
  writeFileSync(app + 'favicon-48.png', await png(48));
  writeFileSync(app + 'favicon-96.png', await png(96));
  writeFileSync(app + 'icon-192.png', await png(192));
  writeFileSync(app + 'icon-512.png', await png(512));
  writeFileSync(app + 'apple-touch-icon.png', await appleIcon(180));
}
console.log('raster favicons written');
