// Renders the PWA icons from public/icons/icon.svg:  node scripts/make-icons.mjs
import sharp from "sharp";
import { readFileSync } from "node:fs";

const svg = readFileSync("public/icons/icon.svg");
const maskable = Buffer.from(
  svg.toString().replace('rx="112"', 'rx="0"').replace("scale(4.2)", "scale(3.3)"),
);
const jobs = [
  [svg, 192, "public/icons/icon-192.png"],
  [svg, 512, "public/icons/icon-512.png"],
  [maskable, 512, "public/icons/maskable-512.png"],
  [maskable, 180, "public/icons/apple-touch-icon.png"],
  [svg, 96, "public/icons/badge-96.png"],
];
for (const [src, size, out] of jobs) {
  await sharp(src, { density: 300 }).resize(size, size).png({ compressionLevel: 9, palette: true }).toFile(out);
  console.log(out);
}
