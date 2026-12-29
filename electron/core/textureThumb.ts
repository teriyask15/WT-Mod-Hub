import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { atomicWriteFileSync } from './pathSafety.ts';

const DEFAULT_MAX_WIDTH = 384;
const DEFAULT_MAX_HEIGHT = 240;

const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

export function encodeRgbaToPng(rgba: Buffer, width: number, height: number): Buffer {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0; // filter type None
    rgba.copy(raw, y * (1 + stride) + 1, y * stride, y * stride + stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 6 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function rgb565ToRgb(c: number): [number, number, number] {
  const r5 = (c >>> 11) & 0x1f;
  const g6 = (c >>> 5) & 0x3f;
  const b5 = c & 0x1f;
  return [
    (r5 << 3) | (r5 >>> 2),
    (g6 << 2) | (g6 >>> 4),
    (b5 << 3) | (b5 >>> 2),
  ];
}

function decodeDxtColorBlockPixel(
  blockBuf: Buffer,
  colorOffset: number,
  px: number,
  py: number,
  isDxt1: boolean,
): [number, number, number, number] {
  const c0 = blockBuf.readUInt16LE(colorOffset);
  const c1 = blockBuf.readUInt16LE(colorOffset + 2);
  const bits = blockBuf.readUInt32LE(colorOffset + 4);
  const idx = (bits >>> ((py * 4 + px) * 2)) & 0x03;

  const [r0, g0, b0] = rgb565ToRgb(c0);
  const [r1, g1, b1] = rgb565ToRgb(c1);

  if (idx === 0) return [r0, g0, b0, 255];
  if (idx === 1) return [r1, g1, b1, 255];

  if (c0 > c1 || !isDxt1) {
    if (idx === 2) {
      return [
        Math.round((2 * r0 + r1) / 3),
        Math.round((2 * g0 + g1) / 3),
        Math.round((2 * b0 + b1) / 3),
        255,
      ];
    }
    return [
      Math.round((r0 + 2 * r1) / 3),
      Math.round((g0 + 2 * g1) / 3),
      Math.round((b0 + 2 * b1) / 3),
      255,
    ];
  }

  // DXT1 1-bit alpha mode
  if (idx === 2) {
    return [(r0 + r1) >> 1, (g0 + g1) >> 1, (b0 + b1) >> 1, 255];
  }
  return [0, 0, 0, 255];
}

function maskShiftAndScale(mask: number): { shift: number; max: number } {
  const m = mask >>> 0;
  if (m === 0) return { shift: 0, max: 0 };
  let shift = 0;
  let tmp = m;
  while ((tmp & 1) === 0 && shift < 32) {
    tmp >>>= 1;
    shift++;
  }
  return { shift, max: tmp >>> 0 };
}

function extractMaskedChannel(val: number, mask: number, info: { shift: number; max: number }): number {
  if (info.max === 0) return 255;
  const raw = ((val >>> 0) & (mask >>> 0)) >>> info.shift;
  return info.max === 255 ? raw : Math.round((raw * 255) / info.max);
}

function calcThumbSize(srcW: number, srcH: number, maxW: number, maxH: number): { outW: number; outH: number } {
  if (srcW <= 0 || srcH <= 0) return { outW: maxW, outH: maxH };
  const scale = Math.min(maxW / srcW, maxH / srcH, 1);
  return {
    outW: Math.max(1, Math.round(srcW * scale)),
    outH: Math.max(1, Math.round(srcH * scale)),
  };
}

function decodeDdsToRgba(filePath: string, maxW: number, maxH: number): { rgba: Buffer; width: number; height: number } | null {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(148);
    const bytesRead = fs.readSync(fd, header, 0, 148, 0);
    if (bytesRead < 128) return null;
    if (header.toString('ascii', 0, 4) !== 'DDS ') return null;

    const srcH = header.readUInt32LE(12);
    const srcW = header.readUInt32LE(16);
    if (srcW === 0 || srcH === 0 || srcW > 32768 || srcH > 32768) return null;

    const pfFlags = header.readUInt32LE(80);
    const fourCC = header.toString('ascii', 84, 88);
    const rgbBitCount = header.readUInt32LE(88);
    let rMask = header.readUInt32LE(92);
    let gMask = header.readUInt32LE(96);
    let bMask = header.readUInt32LE(100);
    let dataOffset = 128;

    let effectiveFormat = fourCC;
    if (fourCC === 'DX10' && bytesRead >= 148) {
      dataOffset = 148;
      const dxgi = header.readUInt32LE(128);
      if (dxgi === 71 || dxgi === 72) effectiveFormat = 'DXT1';
      else if (dxgi === 74 || dxgi === 75) effectiveFormat = 'DXT3';
      else if (dxgi === 77 || dxgi === 78) effectiveFormat = 'DXT5';
      else if (dxgi === 28 || dxgi === 29) {
        effectiveFormat = '';
        rMask = 0x000000ff;
        gMask = 0x0000ff00;
        bMask = 0x00ff0000;
      } else if (dxgi === 87 || dxgi === 91) {
        effectiveFormat = '';
        rMask = 0x00ff0000;
        gMask = 0x0000ff00;
        bMask = 0x000000ff;
      } else {
        return null;
      }
    }

    const { outW, outH } = calcThumbSize(srcW, srcH, maxW, maxH);
    const out = Buffer.alloc(outW * outH * 4);
    const stat = fs.fstatSync(fd);

    if (effectiveFormat === 'DXT1' || effectiveFormat === 'DXT3' || effectiveFormat === 'DXT5') {
      const isDxt1 = effectiveFormat === 'DXT1';
      const blockSize = isDxt1 ? 8 : 16;
      const colorOffset = isDxt1 ? 0 : 8;
      const blocksX = Math.max(1, Math.ceil(srcW / 4));
      const blocksY = Math.max(1, Math.ceil(srcH / 4));
      const blockBuf = Buffer.alloc(blockSize);

      for (let ty = 0; ty < outH; ty++) {
        const sy = Math.min(srcH - 1, Math.floor(((ty + 0.5) * srcH) / outH));
        const by = Math.min(blocksY - 1, sy >> 2);
        const py = sy & 3;
        for (let tx = 0; tx < outW; tx++) {
          const sx = Math.min(srcW - 1, Math.floor(((tx + 0.5) * srcW) / outW));
          const bx = Math.min(blocksX - 1, sx >> 2);
          const px = sx & 3;
          const pos = dataOffset + (by * blocksX + bx) * blockSize;
          if (pos + blockSize <= stat.size) {
            fs.readSync(fd, blockBuf, 0, blockSize, pos);
            const [r, g, b, a] = decodeDxtColorBlockPixel(blockBuf, colorOffset, px, py, isDxt1);
            const oi = (ty * outW + tx) * 4;
            out[oi] = r;
            out[oi + 1] = g;
            out[oi + 2] = b;
            out[oi + 3] = a;
          }
        }
      }
      return { rgba: out, width: outW, height: outH };
    }

    // Uncompressed RGB/BGRA/RGBA
    const isUncompressed = (pfFlags & 0x40) !== 0 || effectiveFormat.trim() === '';
    if (!isUncompressed || (rgbBitCount !== 24 && rgbBitCount !== 32)) {
      return null;
    }

    // Default BGRA masks if header leaves them empty
    if (rMask === 0 && gMask === 0 && bMask === 0) {
      rMask = 0x00ff0000;
      gMask = 0x0000ff00;
      bMask = 0x000000ff;
    }

    const rInfo = maskShiftAndScale(rMask);
    const gInfo = maskShiftAndScale(gMask);
    const bInfo = maskShiftAndScale(bMask);
    const bpp = rgbBitCount / 8;
    const pixBuf = Buffer.alloc(4);

    for (let ty = 0; ty < outH; ty++) {
      const sy = Math.min(srcH - 1, Math.floor(((ty + 0.5) * srcH) / outH));
      for (let tx = 0; tx < outW; tx++) {
        const sx = Math.min(srcW - 1, Math.floor(((tx + 0.5) * srcW) / outW));
        const pos = dataOffset + (sy * srcW + sx) * bpp;
        if (pos + bpp <= stat.size) {
          pixBuf.fill(0);
          fs.readSync(fd, pixBuf, 0, bpp, pos);
          const val = pixBuf.readUInt32LE(0);
          const oi = (ty * outW + tx) * 4;
          out[oi] = extractMaskedChannel(val, rMask, rInfo);
          out[oi + 1] = extractMaskedChannel(val, gMask, gInfo);
          out[oi + 2] = extractMaskedChannel(val, bMask, bInfo);
          out[oi + 3] = 255;
        }
      }
    }

    return { rgba: out, width: outW, height: outH };
  } finally {
    fs.closeSync(fd);
  }
}

function decodeTgaToRgba(filePath: string, maxW: number, maxH: number): { rgba: Buffer; width: number; height: number } | null {
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(18);
    if (fs.readSync(fd, header, 0, 18, 0) < 18) return null;

    const idLength = header[0];
    const colorMapType = header[1];
    const imageType = header[2];
    const colorMapLen = header.readUInt16LE(5);
    const colorMapDepth = header[7];
    const srcW = header.readUInt16LE(12);
    const srcH = header.readUInt16LE(14);
    const bppBits = header[16];
    const descriptor = header[17];
    const topToBottom = (descriptor & 0x20) !== 0;

    if (
      srcW === 0 ||
      srcH === 0 ||
      srcW > 16384 ||
      srcH > 16384 ||
      (bppBits !== 24 && bppBits !== 32)
    ) {
      return null;
    }
    if (imageType !== 2 && imageType !== 10) return null;

    const colorMapBytes = colorMapType === 1 ? colorMapLen * Math.ceil(colorMapDepth / 8) : 0;
    const dataOffset = 18 + idLength + colorMapBytes;
    const bpp = bppBits / 8;
    const stat = fs.fstatSync(fd);
    if (dataOffset >= stat.size) return null;

    const { outW, outH } = calcThumbSize(srcW, srcH, maxW, maxH);
    const out = Buffer.alloc(outW * outH * 4);

    if (imageType === 2) {
      // Uncompressed true-color TGA: stride-sample directly from disk (handles 256MB+ safely!)
      const pixBuf = Buffer.alloc(4);
      for (let ty = 0; ty < outH; ty++) {
        const mappedY = Math.min(srcH - 1, Math.floor(((ty + 0.5) * srcH) / outH));
        const sy = topToBottom ? mappedY : srcH - 1 - mappedY;
        for (let tx = 0; tx < outW; tx++) {
          const sx = Math.min(srcW - 1, Math.floor(((tx + 0.5) * srcW) / outW));
          const pos = dataOffset + (sy * srcW + sx) * bpp;
          if (pos + bpp <= stat.size) {
            fs.readSync(fd, pixBuf, 0, bpp, pos);
            const oi = (ty * outW + tx) * 4;
            out[oi] = pixBuf[2]; // R
            out[oi + 1] = pixBuf[1]; // G
            out[oi + 2] = pixBuf[0]; // B
            out[oi + 3] = 255;
          }
        }
      }
      return { rgba: out, width: outW, height: outH };
    }

    // RLE compressed true-color TGA (imageType === 10)
    if (stat.size > 64 * 1024 * 1024) return null; // avoid huge RAM decode for giant RLE
    const raw = Buffer.alloc(stat.size - dataOffset);
    fs.readSync(fd, raw, 0, raw.length, dataOffset);

    const xSamples = new Int32Array(outW);
    for (let tx = 0; tx < outW; tx++) {
      xSamples[tx] = Math.min(srcW - 1, Math.floor(((tx + 0.5) * srcW) / outW));
    }
    const yToTy = new Int32Array(srcH).fill(-1);
    for (let ty = 0; ty < outH; ty++) {
      const mappedY = Math.min(srcH - 1, Math.floor(((ty + 0.5) * srcH) / outH));
      const sy = topToBottom ? mappedY : srcH - 1 - mappedY;
      yToTy[sy] = ty;
    }

    let rlePos = 0;
    let pixelIndex = 0;
    const totalPixels = srcW * srcH;

    while (pixelIndex < totalPixels && rlePos < raw.length) {
      const packet = raw[rlePos++];
      const count = (packet & 0x7f) + 1;
      const isRle = (packet & 0x80) !== 0;

      if (isRle) {
        if (rlePos + bpp > raw.length) break;
        const b = raw[rlePos];
        const g = raw[rlePos + 1];
        const r = raw[rlePos + 2];
        rlePos += bpp;
        for (let i = 0; i < count && pixelIndex < totalPixels; i++, pixelIndex++) {
          const sy = Math.floor(pixelIndex / srcW);
          const ty = yToTy[sy];
          if (ty === -1) continue;
          const sx = pixelIndex - sy * srcW;
          for (let tx = 0; tx < outW; tx++) {
            if (xSamples[tx] === sx) {
              const oi = (ty * outW + tx) * 4;
              out[oi] = r;
              out[oi + 1] = g;
              out[oi + 2] = b;
              out[oi + 3] = 255;
            }
          }
        }
      } else {
        for (let i = 0; i < count && pixelIndex < totalPixels; i++, pixelIndex++) {
          if (rlePos + bpp > raw.length) break;
          const b = raw[rlePos];
          const g = raw[rlePos + 1];
          const r = raw[rlePos + 2];
          rlePos += bpp;
          const sy = Math.floor(pixelIndex / srcW);
          const ty = yToTy[sy];
          if (ty === -1) continue;
          const sx = pixelIndex - sy * srcW;
          for (let tx = 0; tx < outW; tx++) {
            if (xSamples[tx] === sx) {
              const oi = (ty * outW + tx) * 4;
              out[oi] = r;
              out[oi + 1] = g;
              out[oi + 2] = b;
              out[oi + 3] = 255;
            }
          }
        }
      }
    }

    return { rgba: out, width: outW, height: outH };
  } finally {
    fs.closeSync(fd);
  }
}

export function generateTextureThumbnail(
  texturePath: string,
  cacheDir: string,
  maxW = DEFAULT_MAX_WIDTH,
  maxH = DEFAULT_MAX_HEIGHT,
): string | null {
  try {
    if (!fs.existsSync(texturePath)) return null;
    const stat = fs.statSync(texturePath);
    if (stat.size < 128) return null;

    fs.mkdirSync(cacheDir, { recursive: true });
    const hash = crypto
      .createHash('sha1')
      .update(`${texturePath}|${stat.size}|${Math.floor(stat.mtimeMs)}|${maxW}x${maxH}`)
      .digest('hex')
      .slice(0, 16);
    const cachePath = path.join(cacheDir, `auto_${hash}.png`);

    if (fs.existsSync(cachePath)) {
      return cachePath;
    }

    const lower = texturePath.toLowerCase();
    const decoded = lower.endsWith('.dds')
      ? decodeDdsToRgba(texturePath, maxW, maxH)
      : lower.endsWith('.tga')
        ? decodeTgaToRgba(texturePath, maxW, maxH)
        : null;

    if (!decoded) return null;

    const png = encodeRgbaToPng(decoded.rgba, decoded.width, decoded.height);
    atomicWriteFileSync(cachePath, png);
    return cachePath;
  } catch {
    return null;
  }
}
