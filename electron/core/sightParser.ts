import fs from 'node:fs';
import path from 'node:path';
import type {
  ParsedSightData,
  SightCircle,
  SightDistance,
  SightLine,
  SightText,
} from './types.ts';

function extractBlock(text: string, blockName: string): string | null {
  const startMatch = new RegExp(`\\b${blockName}\\s*\\{`, 'i').exec(text);
  if (!startMatch) return null;
  let depth = 0;
  const openIdx = text.indexOf('{', startMatch.index);
  for (let i = openIdx; i < text.length; i++) {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') {
      depth--;
      if (depth === 0) {
        return text.slice(openIdx + 1, i);
      }
    }
  }
  return null;
}

function extractSubBlocks(body: string, subName: string): string[] {
  const results: string[] = [];
  const rx = new RegExp(`\\b${subName}\\s*\\{`, 'gi');
  let match: RegExpExecArray | null;
  while ((match = rx.exec(body)) !== null) {
    const openIdx = body.indexOf('{', match.index);
    let depth = 0;
    for (let i = openIdx; i < body.length; i++) {
      if (body[i] === '{') depth++;
      else if (body[i] === '}') {
        depth--;
        if (depth === 0) {
          results.push(body.slice(openIdx + 1, i));
          rx.lastIndex = i + 1;
          break;
        }
      }
    }
  }
  return results;
}

function parseNums(str: string): number[] {
  return str
    .split(',')
    .map((s) => Number.parseFloat(s.trim()))
    .filter((n) => Number.isFinite(n));
}

export function parseSightBlkContent(fileName: string, content: string): ParsedSightData {
  let crosshairHorVertSize: [number, number] = [3, 2];
  const hvMatch = content.match(/crosshairHorVertSize\s*:\s*p2\s*=\s*([0-9.,\s-]+)/i);
  if (hvMatch) {
    const nums = parseNums(hvMatch[1]);
    if (nums.length >= 2) crosshairHorVertSize = [nums[0], nums[1]];
  }

  let crosshairColor: [number, number, number, number] = [20, 20, 20, 255];
  const colMatch = content.match(/crosshairColor\s*:\s*c\s*=\s*([0-9.,\s-]+)/i);
  if (colMatch) {
    const nums = parseNums(colMatch[1]);
    if (nums.length >= 4) crosshairColor = [nums[0], nums[1], nums[2], nums[3]];
  }

  let crosshairLightColor: [number, number, number, number] = [255, 64, 48, 255];
  const lightMatch = content.match(/crosshairLightColor\s*:\s*c\s*=\s*([0-9.,\s-]+)/i);
  if (lightMatch) {
    const nums = parseNums(lightMatch[1]);
    if (nums.length >= 4) crosshairLightColor = [nums[0], nums[1], nums[2], nums[3]];
  }

  const lines: SightLine[] = [];
  const drawLinesBody = extractBlock(content, 'drawLines');
  if (drawLinesBody) {
    for (const block of extractSubBlocks(drawLinesBody, 'line')) {
      const p4 = block.match(/line\s*:\s*p4\s*=\s*([0-9.,\s-]+)/i);
      if (!p4) continue;
      const nums = parseNums(p4[1]);
      if (nums.length < 4) continue;
      const thMatch = block.match(/thousandth\s*:\s*b\s*=\s*(yes|no|true|false)/i);
      const thousandth = thMatch ? /^(yes|true)$/i.test(thMatch[1]) : false;
      lines.push({ x1: nums[0], y1: nums[1], x2: nums[2], y2: nums[3], thousandth });
    }
  }

  const circles: SightCircle[] = [];
  const drawCirclesBody = extractBlock(content, 'drawCircles');
  if (drawCirclesBody) {
    for (const block of extractSubBlocks(drawCirclesBody, 'circle')) {
      const posMatch = block.match(/pos\s*:\s*p2\s*=\s*([0-9.,\s-]+)/i);
      const diaMatch = block.match(/diameter\s*:\s*r\s*=\s*([0-9.-]+)/i);
      const sizeMatch = block.match(/size\s*:\s*r\s*=\s*([0-9.-]+)/i);
      const thMatch = block.match(/thousandth\s*:\s*b\s*=\s*(yes|no|true|false)/i);
      const pos = posMatch ? parseNums(posMatch[1]) : [0, 0];
      const diameter = diaMatch ? Number.parseFloat(diaMatch[1]) : 1;
      const size = sizeMatch ? Number.parseFloat(sizeMatch[1]) : 1;
      if (Number.isFinite(diameter)) {
        circles.push({
          x: pos[0] || 0,
          y: pos[1] || 0,
          diameter,
          size: Number.isFinite(size) ? size : 1,
          thousandth: thMatch ? /^(yes|true)$/i.test(thMatch[1]) : false,
        });
      }
    }
  }

  const texts: SightText[] = [];
  const drawTextsBody = extractBlock(content, 'drawTexts');
  if (drawTextsBody) {
    for (const block of extractSubBlocks(drawTextsBody, 'text')) {
      const tMatch = block.match(/text\s*:\s*t\s*=\s*"([^"]*)"/i);
      const posMatch = block.match(/pos\s*:\s*p2\s*=\s*([0-9.,\s-]+)/i);
      const sizeMatch = block.match(/size\s*:\s*r\s*=\s*([0-9.-]+)/i);
      if (!tMatch || !posMatch) continue;
      const pos = parseNums(posMatch[1]);
      if (pos.length < 2) continue;
      texts.push({
        text: tMatch[1],
        x: pos[0],
        y: pos[1],
        size: sizeMatch ? Number.parseFloat(sizeMatch[1]) : 1,
      });
    }
  }

  const distances: SightDistance[] = [];
  const distBody = extractBlock(content, 'crosshair_distances');
  if (distBody) {
    const rx = /distance\s*:\s*p[23]\s*=\s*([0-9.,\s-]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = rx.exec(distBody)) !== null) {
      const nums = parseNums(m[1]);
      if (nums.length >= 1) {
        distances.push({
          dist: nums[0],
          label: nums.length >= 2 && nums[1] !== 0 ? nums[1] : undefined,
        });
      }
    }
  }

  return {
    fileName,
    crosshairHorVertSize,
    crosshairColor,
    crosshairLightColor,
    lines,
    circles,
    texts,
    distances,
  };
}

export function parseSightBlk(filePath: string): ParsedSightData {
  const content = fs.readFileSync(filePath, 'utf8');
  return parseSightBlkContent(path.basename(filePath), content);
}
