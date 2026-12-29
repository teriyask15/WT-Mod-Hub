import fs from 'node:fs';
import path from 'node:path';
import type { OptimizeTgaResult } from './types.ts';
import { atomicWriteFileSync } from './pathSafety.ts';

interface DecodedImage {
  width: number;
  height: number;
  rgba: Uint8Array;
}

function decodeTgaFull(filePath: string): DecodedImage {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 18) {
    throw new Error(`Слишком маленький TGA файл: ${path.basename(filePath)}`);
  }

  const idLength = buf[0];
  const colorMapType = buf[1];
  const imageType = buf[2];
  const colorMapLen = buf.readUInt16LE(5);
  const colorMapDepth = buf[7];
  const width = buf.readUInt16LE(12);
  const height = buf.readUInt16LE(14);
  const bppBits = buf[16];
  const descriptor = buf[17];
  const topToBottom = (descriptor & 0x20) !== 0;

  if (width === 0 || height === 0 || width > 16384 || height > 16384) {
    throw new Error(`Некорректный размер TGA: ${width}x${height}`);
  }
  if (bppBits !== 24 && bppBits !== 32) {
    throw new Error(`Неподдерживаемая глубина цвета TGA (${bppBits} бит): ${path.basename(filePath)}`);
  }
  if (imageType !== 2 && imageType !== 10) {
    throw new Error(`Неподдерживаемый тип TGA (${imageType}): ${path.basename(filePath)}`);
  }

  const colorMapBytes = colorMapType === 1 ? colorMapLen * Math.ceil(colorMapDepth / 8) : 0;
  let offset = 18 + idLength + colorMapBytes;
  if (offset >= buf.length) {
    throw new Error(`Повреждённый или обрезанный TGA файл: ${path.basename(filePath)}`);
  }
  const bpp = bppBits / 8;
  const totalPixels = width * height;
  const rgba = new Uint8Array(totalPixels * 4);

  const writePixel = (idx: number, b: number, g: number, r: number, a: number) => {
    const sy = Math.floor(idx / width);
    const sx = idx - sy * width;
    const dy = topToBottom ? sy : height - 1 - sy;
    const di = (dy * width + sx) * 4;
    rgba[di] = r;
    rgba[di + 1] = g;
    rgba[di + 2] = b;
    rgba[di + 3] = a;
  };

  if (imageType === 2) {
    for (let i = 0; i < totalPixels && offset + bpp <= buf.length; i++, offset += bpp) {
      writePixel(
        i,
        buf[offset],
        buf[offset + 1],
        buf[offset + 2],
        bpp === 4 ? buf[offset + 3] : 255,
      );
    }
  } else {
    let pixelIdx = 0;
    while (pixelIdx < totalPixels && offset < buf.length) {
      const packet = buf[offset++];
      const count = (packet & 0x7f) + 1;
      const isRle = (packet & 0x80) !== 0;

      if (isRle) {
        if (offset + bpp > buf.length) break;
        const b = buf[offset];
        const g = buf[offset + 1];
        const r = buf[offset + 2];
        const a = bpp === 4 ? buf[offset + 3] : 255;
        offset += bpp;
        for (let k = 0; k < count && pixelIdx < totalPixels; k++, pixelIdx++) {
          writePixel(pixelIdx, b, g, r, a);
        }
      } else {
        for (let k = 0; k < count && pixelIdx < totalPixels; k++, pixelIdx++) {
          if (offset + bpp > buf.length) break;
          writePixel(
            pixelIdx,
            buf[offset],
            buf[offset + 1],
            buf[offset + 2],
            bpp === 4 ? buf[offset + 3] : 255,
          );
          offset += bpp;
        }
      }
    }
  }

  return { width, height, rgba };
}

function generateMipLevel(src: DecodedImage): DecodedImage {
  const dstW = Math.max(1, src.width >> 1);
  const dstH = Math.max(1, src.height >> 1);
  const dst = new Uint8Array(dstW * dstH * 4);
  const s = src.rgba;

  for (let y = 0; y < dstH; y++) {
    const sy0 = Math.min(src.height - 1, y * 2);
    const sy1 = Math.min(src.height - 1, sy0 + 1);
    for (let x = 0; x < dstW; x++) {
      const sx0 = Math.min(src.width - 1, x * 2);
      const sx1 = Math.min(src.width - 1, sx0 + 1);

      const i00 = (sy0 * src.width + sx0) * 4;
      const i10 = (sy0 * src.width + sx1) * 4;
      const i01 = (sy1 * src.width + sx0) * 4;
      const i11 = (sy1 * src.width + sx1) * 4;
      const di = (y * dstW + x) * 4;

      dst[di] = (s[i00] + s[i10] + s[i01] + s[i11] + 2) >> 2;
      dst[di + 1] = (s[i00 + 1] + s[i10 + 1] + s[i01 + 1] + s[i11 + 1] + 2) >> 2;
      dst[di + 2] = (s[i00 + 2] + s[i10 + 2] + s[i01 + 2] + s[i11 + 2] + 2) >> 2;
      dst[di + 3] = (s[i00 + 3] + s[i10 + 3] + s[i01 + 3] + s[i11 + 3] + 2) >> 2;
    }
  }

  return { width: dstW, height: dstH, rgba: dst };
}

function rgbTo565(r: number, g: number, b: number): number {
  return ((r & 0xf8) << 8) | ((g & 0xfc) << 3) | (b >> 3);
}

function rgb565Expand(c: number): [number, number, number] {
  const r5 = (c >> 11) & 0x1f;
  const g6 = (c >> 5) & 0x3f;
  const b5 = c & 0x1f;
  return [(r5 << 3) | (r5 >> 2), (g6 << 2) | (g6 >> 4), (b5 << 3) | (b5 >> 2)];
}

function encodeDxt5MipLevel(img: DecodedImage): Buffer {
  const blocksX = Math.max(1, Math.ceil(img.width / 4));
  const blocksY = Math.max(1, Math.ceil(img.height / 4));
  const out = Buffer.alloc(blocksX * blocksY * 16);
  const src = img.rgba;

  const blockR = new Uint8Array(16);
  const blockG = new Uint8Array(16);
  const blockB = new Uint8Array(16);
  const blockA = new Uint8Array(16);

  const palR = new Int32Array(4);
  const palG = new Int32Array(4);
  const palB = new Int32Array(4);
  const alphaPal = new Int32Array(8);

  let outOff = 0;

  for (let by = 0; by < blocksY; by++) {
    const baseY = by * 4;
    for (let bx = 0; bx < blocksX; bx++) {
      const baseX = bx * 4;

      let minR = 255, minG = 255, minB = 255, minA = 255;
      let maxR = 0, maxG = 0, maxB = 0, maxA = 0;

      for (let py = 0; py < 4; py++) {
        const sy = Math.min(img.height - 1, baseY + py);
        const rowOff = sy * img.width;
        for (let px = 0; px < 4; px++) {
          const sx = Math.min(img.width - 1, baseX + px);
          const si = (rowOff + sx) * 4;
          const k = py * 4 + px;
          const r = src[si];
          const g = src[si + 1];
          const b = src[si + 2];
          const a = src[si + 3];
          blockR[k] = r;
          blockG[k] = g;
          blockB[k] = b;
          blockA[k] = a;
          if (r < minR) minR = r;
          if (g < minG) minG = g;
          if (b < minB) minB = b;
          if (a < minA) minA = a;
          if (r > maxR) maxR = r;
          if (g > maxG) maxG = g;
          if (b > maxB) maxB = b;
          if (a > maxA) maxA = a;
        }
      }

      // 1) Alpha block (8 bytes): BC3 interpolated 8-alpha palette
      out[outOff] = maxA;
      out[outOff + 1] = minA;

      if (maxA === minA) {
        // All indices 0
        out[outOff + 2] = 0;
        out[outOff + 3] = 0;
        out[outOff + 4] = 0;
        out[outOff + 5] = 0;
        out[outOff + 6] = 0;
        out[outOff + 7] = 0;
      } else {
        alphaPal[0] = maxA;
        alphaPal[1] = minA;
        alphaPal[2] = Math.round((6 * maxA + 1 * minA) / 7);
        alphaPal[3] = Math.round((5 * maxA + 2 * minA) / 7);
        alphaPal[4] = Math.round((4 * maxA + 3 * minA) / 7);
        alphaPal[5] = Math.round((3 * maxA + 4 * minA) / 7);
        alphaPal[6] = Math.round((2 * maxA + 5 * minA) / 7);
        alphaPal[7] = Math.round((1 * maxA + 6 * minA) / 7);

        let alphaBitsLow = 0;
        let alphaBitsHigh = 0;
        for (let k = 0; k < 16; k++) {
          const av = blockA[k];
          let bestIdx = 0;
          let bestDist = 256;
          for (let j = 0; j < 8; j++) {
            const d = Math.abs(av - alphaPal[j]);
            if (d < bestDist) {
              bestDist = d;
              bestIdx = j;
            }
          }
          const bitPos = k * 3;
          if (bitPos < 24) {
            alphaBitsLow |= bestIdx << bitPos;
          } else {
            alphaBitsHigh |= bestIdx << (bitPos - 24);
          }
        }
        out[outOff + 2] = alphaBitsLow & 0xff;
        out[outOff + 3] = (alphaBitsLow >>> 8) & 0xff;
        out[outOff + 4] = (alphaBitsLow >>> 16) & 0xff;
        out[outOff + 5] = alphaBitsHigh & 0xff;
        out[outOff + 6] = (alphaBitsHigh >>> 8) & 0xff;
        out[outOff + 7] = (alphaBitsHigh >>> 16) & 0xff;
      }

      // 2) Color block (8 bytes): RGB565 endpoints with subtle inset
      const insetR = (maxR - minR) >> 4;
      const insetG = (maxG - minG) >> 4;
      const insetB = (maxB - minB) >> 4;
      const hiR = Math.max(0, maxR - insetR);
      const hiG = Math.max(0, maxG - insetG);
      const hiB = Math.max(0, maxB - insetB);
      const loR = Math.min(255, minR + insetR);
      const loG = Math.min(255, minG + insetG);
      const loB = Math.min(255, minB + insetB);

      let c0 = rgbTo565(hiR, hiG, hiB);
      let c1 = rgbTo565(loR, loG, loB);
      if (c0 < c1) {
        const tmp = c0;
        c0 = c1;
        c1 = tmp;
      }

      out.writeUInt16LE(c0, outOff + 8);
      out.writeUInt16LE(c1, outOff + 10);

      if (c0 === c1) {
        out.writeUInt32LE(0, outOff + 12);
      } else {
        const [r0, g0, b0] = rgb565Expand(c0);
        const [r1, g1, b1] = rgb565Expand(c1);
        palR[0] = r0; palG[0] = g0; palB[0] = b0;
        palR[1] = r1; palG[1] = g1; palB[1] = b1;
        palR[2] = (2 * r0 + r1 + 1) / 3 | 0;
        palG[2] = (2 * g0 + g1 + 1) / 3 | 0;
        palB[2] = (2 * b0 + b1 + 1) / 3 | 0;
        palR[3] = (r0 + 2 * r1 + 1) / 3 | 0;
        palG[3] = (g0 + 2 * g1 + 1) / 3 | 0;
        palB[3] = (b0 + 2 * b1 + 1) / 3 | 0;

        let colorBits = 0;
        for (let k = 0; k < 16; k++) {
          const r = blockR[k];
          const g = blockG[k];
          const b = blockB[k];
          let bestIdx = 0;
          let bestDist = 0x7fffffff;
          for (let j = 0; j < 4; j++) {
            const dr = r - palR[j];
            const dg = g - palG[j];
            const db = b - palB[j];
            const d = dr * dr + dg * dg + db * db;
            if (d < bestDist) {
              bestDist = d;
              bestIdx = j;
            }
          }
          colorBits |= (bestIdx << (k * 2)) >>> 0;
        }
        out.writeUInt32LE(colorBits >>> 0, outOff + 12);
      }

      outOff += 16;
    }
  }

  return out;
}

function buildDdsHeaderDxt5(width: number, height: number, mipCount: number): Buffer {
  const header = Buffer.alloc(128);
  header.write('DDS ', 0, 'ascii');
  header.writeUInt32LE(124, 4); // dwSize
  // CAPS | HEIGHT | WIDTH | PIXELFORMAT | MIPMAPCOUNT | LINEARSIZE
  header.writeUInt32LE(0x1 | 0x2 | 0x4 | 0x1000 | 0x20000 | 0x80000, 8);
  header.writeUInt32LE(height, 12);
  header.writeUInt32LE(width, 16);
  const topLinearSize = Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4)) * 16;
  header.writeUInt32LE(topLinearSize, 20);
  header.writeUInt32LE(mipCount, 28);

  // DDS_PIXELFORMAT at offset 76
  header.writeUInt32LE(32, 76); // size
  header.writeUInt32LE(0x04, 80); // DDPF_FOURCC
  header.write('DXT5', 84, 'ascii');

  // dwCaps at offset 108: COMPLEX | TEXTURE | MIPMAP
  header.writeUInt32LE(0x8 | 0x1000 | 0x400000, 108);
  return header;
}

export function convertTgaFileToDds(tgaPath: string, ddsPath: string): { originalBytes: number; newBytes: number } {
  const originalBytes = fs.statSync(tgaPath).size;
  let current = decodeTgaFull(tgaPath);
  const mipBuffers: Buffer[] = [];
  const topW = current.width;
  const topH = current.height;

  while (true) {
    mipBuffers.push(encodeDxt5MipLevel(current));
    if (current.width === 1 && current.height === 1) break;
    current = generateMipLevel(current);
  }

  const header = buildDdsHeaderDxt5(topW, topH, mipBuffers.length);
  const outBuf = Buffer.concat([header, ...mipBuffers]);
  atomicWriteFileSync(ddsPath, outBuf);

  const newBytes = fs.statSync(ddsPath).size;
  if (newBytes <= 128) {
    throw new Error(`Ошибка записи DDS файла: ${path.basename(ddsPath)}`);
  }
  return { originalBytes, newBytes };
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function optimizeSkinTgaToDds(skinFolderPath: string, folderName: string): OptimizeTgaResult {
  if (!fs.existsSync(skinFolderPath)) {
    throw new Error(`Папка скина не найдена: ${skinFolderPath}`);
  }

  const entries = fs.readdirSync(skinFolderPath, { withFileTypes: true });
  const tgaFiles = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.tga'));
  const blkFiles = entries.filter((e) => e.isFile() && e.name.toLowerCase().endsWith('.blk'));

  if (tgaFiles.length === 0) {
    return {
      folderName,
      convertedCount: 0,
      originalBytes: 0,
      newBytes: 0,
      savedBytes: 0,
      convertedFiles: [],
    };
  }

  let totalOrig = 0;
  let totalNew = 0;
  const convertedFiles: string[] = [];
  const createdDdsPaths: string[] = [];
  const replacements: { fromName: string; toName: string }[] = [];

  try {
    for (const tgaEntry of tgaFiles) {
      const tgaPath = path.join(skinFolderPath, tgaEntry.name);
      const ddsName = tgaEntry.name.replace(/\.tga$/i, '.dds');
      const ddsPath = path.join(skinFolderPath, ddsName);
      const existedBefore = fs.existsSync(ddsPath);

      const { originalBytes, newBytes } = convertTgaFileToDds(tgaPath, ddsPath);
      if (!existedBefore) {
        createdDdsPaths.push(ddsPath);
      }
      totalOrig += originalBytes;
      totalNew += newBytes;
      convertedFiles.push(tgaEntry.name);
      replacements.push({ fromName: tgaEntry.name, toName: ddsName });
    }

    // Update references in all .blk files inside the skin folder
    for (const blkEntry of blkFiles) {
      const blkPath = path.join(skinFolderPath, blkEntry.name);
      let content = fs.readFileSync(blkPath, 'utf8');
      let changed = false;
      for (const rep of replacements) {
        const rx = new RegExp(`(to\\s*:\\s*t\\s*=\\s*")${escapeRegExp(rep.fromName)}(")`, 'gi');
        const next = content.replace(rx, `$1${rep.toName}$2`);
        if (next !== content) {
          content = next;
          changed = true;
        }
      }
      if (changed) {
        atomicWriteFileSync(blkPath, content, 'utf8');
      }
    }
  } catch (err) {
    for (const createdPath of createdDdsPaths) {
      try {
        if (fs.existsSync(createdPath)) fs.unlinkSync(createdPath);
      } catch {
        // ignore rollback error
      }
    }
    throw err;
  }

  // Delete original .tga ONLY after .dds & .blk succeeded
  for (const tgaName of convertedFiles) {
    const tgaPath = path.join(skinFolderPath, tgaName);
    if (fs.existsSync(tgaPath)) {
      fs.unlinkSync(tgaPath);
    }
  }

  return {
    folderName,
    convertedCount: convertedFiles.length,
    originalBytes: totalOrig,
    newBytes: totalNew,
    savedBytes: Math.max(0, totalOrig - totalNew),
    convertedFiles,
  };
}
