import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const SIZE = 256;

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePng(rgba, w, h) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  const raw = Buffer.alloc(h * (1 + w * 4));
  for (let y = 0; y < h; y++) {
    raw[y * (1 + w * 4)] = 0;
    rgba.copy(raw, y * (1 + w * 4) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw, { level: 9 })), pngChunk('IEND', Buffer.alloc(0))]);
}

function roundedRectSdf(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - hw + r;
  const dy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function pointInPoly(px, py, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

// Crisp diagonal delta-wing fighter silhouette (centered, pointing up-right)
const JET_POLY = [
  [0.74, 0.25], // nose tip
  [0.57, 0.48], // right front fuselage
  [0.82, 0.67], // right wing tip
  [0.74, 0.72], // right wing trailing
  [0.52, 0.62], // right engine side
  [0.48, 0.80], // right tail tip
  [0.41, 0.76], // right tail inner
  [0.37, 0.68], // exhaust center
  [0.24, 0.65], // left tail tip
  [0.21, 0.58], // left tail outer
  [0.39, 0.50], // left engine side
  [0.27, 0.28], // left wing tip
  [0.33, 0.22], // left wing leading
  [0.53, 0.43], // left front fuselage
];

const rgba = Buffer.alloc(SIZE * SIZE * 4);
const samples = 4; // 2x2 supersampling for crisp edges
const offsets = [0.25, 0.75];

for (let y = 0; y < SIZE; y++) {
  for (let x = 0; x < SIZE; x++) {
    let accR = 0, accG = 0, accB = 0, accA = 0;
    for (const oy of offsets) {
      for (const ox of offsets) {
        const u = (x + ox) / SIZE;
        const v = (y + oy) / SIZE;
        const sdf = roundedRectSdf(u, v, 0.5, 0.5, 0.46, 0.46, 0.18);

        let r = 0, g = 0, b = 0, a = 0;
        if (sdf <= 0) {
          // Dark #0E0E10 base with subtle radial glow from center-top-right
          const dist = Math.hypot(u - 0.58, v - 0.42);
          const glow = Math.max(0, 1 - dist * 1.65);
          r = 16 + glow * 42;
          g = 16 + glow * 10;
          b = 20 + glow * 14;
          a = 255;

          // Subtle Nothing-style dot grid inside
          const gx = ((x + ox) % 24) - 12;
          const gy = ((y + oy) % 24) - 12;
          if (gx * gx + gy * gy < 2.2) {
            r += 14;
            g += 14;
            b += 16;
          }

          // Crisp hairline border
          if (sdf > -0.014) {
            r = 56;
            g = 56;
            b = 64;
          }

          // Red jet emblem (#D71921 -> #FE4B3C gradient)
          if (pointInPoly(u, v, JET_POLY)) {
            const t = Math.min(1, Math.max(0, (u - 0.25) / 0.55));
            r = 215 + t * 40;
            g = 25 + t * 50;
            b = 33 + t * 25;
          }
        }
        accR += r; accG += g; accB += b; accA += a;
      }
    }
    const i = (y * SIZE + x) * 4;
    rgba[i] = Math.round(accR / samples);
    rgba[i + 1] = Math.round(accG / samples);
    rgba[i + 2] = Math.round(accB / samples);
    rgba[i + 3] = Math.round(accA / samples);
  }
}

const png = encodePng(rgba, SIZE, SIZE);
const buildDir = path.resolve('build');
fs.mkdirSync(buildDir, { recursive: true });
fs.writeFileSync(path.join(buildDir, 'icon.png'), png);

// Wrap PNG inside a valid Windows ICO container (supported by Windows Vista/10/11 & Electron)
const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // type ICO
icoHeader.writeUInt16LE(1, 4); // count

const dirEntry = Buffer.alloc(16);
dirEntry[0] = 0; // 256px
dirEntry[1] = 0; // 256px
dirEntry[2] = 0;
dirEntry[3] = 0;
dirEntry.writeUInt16LE(1, 4); // color planes
dirEntry.writeUInt16LE(32, 6); // bpp
dirEntry.writeUInt32LE(png.length, 8);
dirEntry.writeUInt32LE(22, 12); // offset

fs.writeFileSync(path.join(buildDir, 'icon.ico'), Buffer.concat([icoHeader, dirEntry, png]));
console.log(`Generated build/icon.png (${png.length} bytes) and build/icon.ico`);
