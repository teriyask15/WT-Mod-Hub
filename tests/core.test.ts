import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  cloneSkinBlk,
  detectModTypeFromTree,
  parseSkinBlk,
} from '../electron/core/blkParser.ts';
import {
  readConfigStatus,
  restoreConfigBackup,
  setCustomHangar,
  setSoundModEnabled,
  setTestLocalization,
} from '../electron/core/configBlk.ts';
import { isDangerousHangarFile, isGenericSiteTitle, sanitizeFolderName } from '../electron/core/archiveInstaller.ts';
import { isInsideDir } from '../electron/core/pathSafety.ts';
import { cloneSkinBlkForVehicle, deleteSkin, renameSkin, toggleSkin } from '../electron/core/wtScanner.ts';
import { deleteSoundPack } from '../electron/core/soundPacks.ts';
import { verifyDownloadedExe } from '../electron/core/updater.ts';
import { generateTextureThumbnail } from '../electron/core/textureThumb.ts';
import { optimizeSkinTgaToDds } from '../electron/core/tgaToDds.ts';
import {
  installSoundPackFromFiles,
  listSoundPacks,
  toggleSoundPack,
} from '../electron/core/soundPacks.ts';
import {
  applyProfile,
  applyVanillaClean,
  listProfiles,
  saveCurrentAsProfile,
} from '../electron/core/profiles.ts';
import { isNewerVersion, selectWindowsAsset } from '../electron/core/updater.ts';
import { cleanUnusedSkinFiles, scanUnusedSkinFiles } from '../electron/core/skinCleaner.ts';
import {
  readKillMessages,
  restoreKillMessages,
  saveKillMessages,
} from '../electron/core/killMessages.ts';
import { parseSightBlkContent } from '../electron/core/sightParser.ts';

const SAMPLE_EF2000_BLK = `name:t="user"

replace_tex{
  from:t="ef_2000_block_10_c*"
  to:t="EurofighterMask.dds"
}

replace_tex{
  from:t="ef_2000_block_10_n*"
  to:t="ef_2000_block_10_n.dds"
}

replace_tex{
  from:t="eurofighter_typhoon_pylon1_c*"
  to:t="all_c.dds"
}
`;

const SAMPLE_CONFIG_BLK = `video{
  resolution:t="1920 x 1080"
  mode:t="fullscreenwindowed"
}

sound{
  fmod_sound_enable:b=yes
  speakerMode:t="auto"
}

download{
  UTP2:b=no
}
`;

describe('blkParser', () => {
  it('parses real EF-2000 skin .blk and extracts vehicleId + texture pairs', () => {
    const parsed = parseSkinBlk('D:/Skins/ef_2000_block_10.blk', SAMPLE_EF2000_BLK);
    assert.ok(parsed);
    assert.equal(parsed.vehicleId, 'ef_2000_block_10');
    assert.equal(parsed.textures.length, 3);
    assert.equal(parsed.textures[0].from, 'ef_2000_block_10_c*');
    assert.equal(parsed.textures[0].to, 'EurofighterMask.dds');
  });

  it('clones skin .blk cleanly to sister vehicle ID', () => {
    const cloned = cloneSkinBlk(SAMPLE_EF2000_BLK, 'ef_2000_block_10', 'ef_2000_aesa');
    assert.match(cloned, /from:t="ef_2000_aesa_c\*"/);
    assert.match(cloned, /from:t="ef_2000_aesa_n\*"/);
    // Shared pylon texture name must remain untouched
    assert.match(cloned, /from:t="eurofighter_typhoon_pylon1_c\*"/);
  });

  it('detects double-nested skin folder and unwraps to correct directory', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-test-'));
    try {
      const nested = path.join(tmp, 'outer_wrapper', 'inner_skin');
      fs.mkdirSync(nested, { recursive: true });
      fs.writeFileSync(path.join(nested, 'ef_2000_block_10.blk'), SAMPLE_EF2000_BLK);
      fs.writeFileSync(path.join(nested, 'EurofighterMask.dds'), 'fake');

      const detected = detectModTypeFromTree(tmp);
      assert.equal(detected.modType, 'skin');
      assert.deepEqual(detected.vehicleIds, ['ef_2000_block_10']);
      assert.equal(detected.skinDirs.length, 1);
      assert.equal(path.resolve(detected.skinDirs[0]), path.resolve(nested));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('detects sound (.bank), sight, and mission mods', () => {
    const tmpSound = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-snd-'));
    const tmpSight = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-sgt-'));
    const tmpMission = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-msn-'));
    try {
      fs.writeFileSync(path.join(tmpSound, 'mod_engines.bank'), 'bank');
      assert.equal(detectModTypeFromTree(tmpSound).modType, 'sound');

      fs.writeFileSync(path.join(tmpSight, 'leopard_sight.blk'), 'crosshairColor:c=0,255,0,255\ndrawLines{}');
      assert.equal(detectModTypeFromTree(tmpSight).modType, 'sight');

      fs.writeFileSync(path.join(tmpMission, 'polygon.blk'), 'mission_settings{\n  player{}\n}');
      assert.equal(detectModTypeFromTree(tmpMission).modType, 'mission');
    } finally {
      fs.rmSync(tmpSound, { recursive: true, force: true });
      fs.rmSync(tmpSight, { recursive: true, force: true });
      fs.rmSync(tmpMission, { recursive: true, force: true });
    }
  });
});

describe('configBlk', () => {
  it('safely toggles sound.enable_mod, sets/clears hangarBlk, creates backup and restores', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-cfg-'));
    try {
      const cfgPath = path.join(tmp, 'config.blk');
      fs.writeFileSync(cfgPath, SAMPLE_CONFIG_BLK, 'utf8');

      const initial = readConfigStatus(tmp);
      assert.equal(initial.soundModEnabled, false);
      assert.equal(initial.hangarBlk, null);
      assert.equal(initial.hasBackup, false);

      const enabled = setSoundModEnabled(tmp, true);
      assert.equal(enabled.soundModEnabled, true);
      assert.equal(enabled.hasBackup, true);

      const withHangar = setCustomHangar(tmp, 'custom_hangar.blk');
      assert.equal(withHangar.hangarBlk, 'custom_hangar.blk');
      assert.equal(withHangar.soundModEnabled, true);

      const disabled = setSoundModEnabled(tmp, false);
      assert.equal(disabled.soundModEnabled, false);
      assert.equal(disabled.hangarBlk, 'custom_hangar.blk');

      const clearedHangar = setCustomHangar(tmp, null);
      assert.equal(clearedHangar.hangarBlk, null);

      const restored = restoreConfigBackup(tmp);
      assert.equal(restored.soundModEnabled, false);
      assert.equal(restored.hangarBlk, null);
      assert.equal(fs.readFileSync(cfgPath, 'utf8'), SAMPLE_CONFIG_BLK);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('textureThumb & isGenericSiteTitle', () => {
  it('filters out generic WT Live feed titles', () => {
    assert.equal(isGenericSiteTitle('WT Live // Camouflages'), true);
    assert.equal(isGenericSiteTitle('War Thunder Live - Feed'), true);
    assert.equal(isGenericSiteTitle('Camouflages'), true);
    assert.equal(isGenericSiteTitle(''), true);
    assert.equal(isGenericSiteTitle('EF-2000 Team 404 HK416'), false);
  });

  it('generates valid PNG thumbnails for uncompressed DDS, DXT5 DDS, and TGA', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-thumb-'));
    const cacheDir = path.join(tmp, 'cache');
    try {
      // 1) Synthetic 8x8 uncompressed BGRA DDS
      const uDds = Buffer.alloc(128 + 8 * 8 * 4);
      uDds.write('DDS ', 0, 'ascii');
      uDds.writeUInt32LE(124, 4);
      uDds.writeUInt32LE(8, 12); // height
      uDds.writeUInt32LE(8, 16); // width
      uDds.writeUInt32LE(0x40, 80); // DDPF_RGB
      uDds.writeUInt32LE(32, 88); // 32 bpp
      uDds.writeUInt32LE(0x00ff0000, 92);
      uDds.writeUInt32LE(0x0000ff00, 96);
      uDds.writeUInt32LE(0x000000ff, 100);
      for (let i = 128; i < uDds.length; i += 4) {
        uDds[i] = 20;
        uDds[i + 1] = 180;
        uDds[i + 2] = 240;
        uDds[i + 3] = 255;
      }
      const uDdsPath = path.join(tmp, 'uncomp.dds');
      fs.writeFileSync(uDdsPath, uDds);
      const uThumb = generateTextureThumbnail(uDdsPath, cacheDir);
      assert.ok(uThumb && fs.existsSync(uThumb));
      const uPng = fs.readFileSync(uThumb);
      assert.deepEqual(Array.from(uPng.subarray(0, 4)), [137, 80, 78, 71]);

      // 2) Synthetic 8x8 DXT5 DDS (2x2 blocks, 16 bytes each)
      const dxt5 = Buffer.alloc(128 + 4 * 16);
      dxt5.write('DDS ', 0, 'ascii');
      dxt5.writeUInt32LE(124, 4);
      dxt5.writeUInt32LE(8, 12);
      dxt5.writeUInt32LE(8, 16);
      dxt5.writeUInt32LE(0x04, 80); // DDPF_FOURCC
      dxt5.write('DXT5', 84, 'ascii');
      for (let b = 0; b < 4; b++) {
        const off = 128 + b * 16 + 8;
        dxt5.writeUInt16LE(0xf800, off); // pure red RGB565
        dxt5.writeUInt16LE(0x001f, off + 2); // pure blue RGB565
        dxt5.writeUInt32LE(0, off + 4);
      }
      const dxt5Path = path.join(tmp, 'dxt5.dds');
      fs.writeFileSync(dxt5Path, dxt5);
      const dxt5Thumb = generateTextureThumbnail(dxt5Path, cacheDir);
      assert.ok(dxt5Thumb && fs.existsSync(dxt5Thumb));
      assert.deepEqual(Array.from(fs.readFileSync(dxt5Thumb).subarray(0, 4)), [137, 80, 78, 71]);

      // 3) Synthetic 8x8 uncompressed 24-bit TGA
      const tga = Buffer.alloc(18 + 8 * 8 * 3);
      tga[2] = 2; // uncompressed true-color
      tga.writeUInt16LE(8, 12);
      tga.writeUInt16LE(8, 14);
      tga[16] = 24;
      for (let i = 18; i < tga.length; i += 3) {
        tga[i] = 50;
        tga[i + 1] = 200;
        tga[i + 2] = 100;
      }
      const tgaPath = path.join(tmp, 'sample.tga');
      fs.writeFileSync(tgaPath, tga);
      const tgaThumb = generateTextureThumbnail(tgaPath, cacheDir);
      assert.ok(tgaThumb && fs.existsSync(tgaThumb));
      assert.deepEqual(Array.from(fs.readFileSync(tgaThumb).subarray(0, 4)), [137, 80, 78, 71]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('tgaToDds optimizer', () => {
  it('converts 32-bit uncompressed TGA and 24-bit RLE TGA to DXT5 DDS, updates .blk, and round-trips via thumbnailer', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-opt-'));
    const cacheDir = path.join(tmp, 'thumbs');
    try {
      // 16x16 32-bit uncompressed TGA
      const w = 16, h = 16;
      const tga32 = Buffer.alloc(18 + w * h * 4);
      tga32[2] = 2;
      tga32.writeUInt16LE(w, 12);
      tga32.writeUInt16LE(h, 14);
      tga32[16] = 32;
      for (let i = 18; i < tga32.length; i += 4) {
        tga32[i] = 40;
        tga32[i + 1] = 160;
        tga32[i + 2] = 220;
        tga32[i + 3] = 255;
      }
      fs.writeFileSync(path.join(tmp, 'body.tga'), tga32);

      // 8x8 24-bit RLE TGA (single RLE run of 64 pixels)
      const rle = Buffer.alloc(18 + 1 + 3);
      rle[2] = 10; // RLE true-color
      rle.writeUInt16LE(8, 12);
      rle.writeUInt16LE(8, 14);
      rle[16] = 24;
      rle[18] = 0x80 | 63; // run length 64
      rle[19] = 10;
      rle[20] = 220;
      rle[21] = 80;
      fs.writeFileSync(path.join(tmp, 'rle_part.tga'), rle);

      const blk = `name:t="user"\nreplace_tex{\n  from:t="jet_c*"\n  to:t="body.tga"\n}\nreplace_tex{\n  from:t="part_c*"\n  to:t="rle_part.tga"\n}\n`;
      fs.writeFileSync(path.join(tmp, 'jet.blk'), blk, 'utf8');

      const res = optimizeSkinTgaToDds(tmp, 'test_jet');
      assert.equal(res.convertedCount, 2);
      assert.equal(fs.existsSync(path.join(tmp, 'body.tga')), false);
      assert.equal(fs.existsSync(path.join(tmp, 'rle_part.tga')), false);
      assert.equal(fs.existsSync(path.join(tmp, 'body.dds')), true);
      assert.equal(fs.existsSync(path.join(tmp, 'rle_part.dds')), true);

      const ddsBuf = fs.readFileSync(path.join(tmp, 'body.dds'));
      assert.equal(ddsBuf.toString('ascii', 0, 4), 'DDS ');
      assert.equal(ddsBuf.toString('ascii', 84, 88), 'DXT5');
      assert.ok(ddsBuf.readUInt32LE(28) >= 4); // mipmaps generated

      const updatedBlk = fs.readFileSync(path.join(tmp, 'jet.blk'), 'utf8');
      assert.match(updatedBlk, /to:t="body\.dds"/);
      assert.match(updatedBlk, /to:t="rle_part\.dds"/);

      // Round-trip decode via textureThumb
      const thumb = generateTextureThumbnail(path.join(tmp, 'body.dds'), cacheDir);
      assert.ok(thumb && fs.existsSync(thumb));
      assert.deepEqual(Array.from(fs.readFileSync(thumb).subarray(0, 4)), [137, 80, 78, 71]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('soundPacks & profiles', () => {
  it('detects conflicts between overlapping sound packs and cleans up on toggle off', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-sp-'));
    try {
      const store = path.join(tmp, 'sound-packs.json');
      const bankA = path.join(tmp, 'srcA', 'engines.bank');
      const bankB = path.join(tmp, 'srcB', 'engines.bank');
      fs.mkdirSync(path.dirname(bankA), { recursive: true });
      fs.mkdirSync(path.dirname(bankB), { recursive: true });
      fs.writeFileSync(bankA, 'A');
      fs.writeFileSync(bankB, 'B');

      const p1 = installSoundPackFromFiles('Pack One', [bankA], tmp, store);
      const p2 = installSoundPackFromFiles('Pack Two', [bankB], tmp, store);
      assert.equal(p1.conflictsWith.length, 0);
      assert.equal(p2.conflictsWith.length, 1);
      assert.deepEqual(p2.conflictsWith[0].files, ['engines.bank']);
      assert.equal(fs.existsSync(path.join(tmp, 'sound', 'mod', 'engines.bank')), true);

      // Disable Pack Two -> conflict clears, engines.bank still provided by Pack One
      let list = toggleSoundPack(p2.id, false, tmp, store);
      assert.equal(list.every((p) => p.conflictsWith.length === 0), true);
      assert.equal(fs.existsSync(path.join(tmp, 'sound', 'mod', 'engines.bank')), true);

      // Disable Pack One -> engines.bank removed from sound/mod
      list = toggleSoundPack(p1.id, false, tmp, store);
      assert.equal(fs.existsSync(path.join(tmp, 'sound', 'mod', 'engines.bank')), false);
      assert.equal(listSoundPacks(tmp, store).filter((p) => p.enabled).length, 0);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('saves profile snapshot, switches to vanilla clean, and restores profile', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-prof-'));
    try {
      fs.mkdirSync(path.join(tmp, 'UserSkins', 'ef_skin'), { recursive: true });
      fs.writeFileSync(path.join(tmp, 'config.blk'), SAMPLE_CONFIG_BLK, 'utf8');
      const spStore = path.join(tmp, 'sound-packs.json');
      const profStore = path.join(tmp, 'profiles.json');

      setSoundModEnabled(tmp, true);
      setCustomHangar(tmp, 'night.blk');

      const saved = saveCurrentAsProfile('Anime', 'Test', tmp, spStore, profStore);
      assert.equal(saved.length, 1);
      assert.deepEqual(saved[0].enabledSkins, ['ef_skin']);
      assert.equal(saved[0].soundModEnabled, true);
      assert.equal(saved[0].hangarBlk, 'night.blk');

      applyVanillaClean(tmp, spStore);
      assert.equal(fs.existsSync(path.join(tmp, 'UserSkins', 'ef_skin')), false);
      assert.equal(fs.existsSync(path.join(tmp, '_wtmodhub_disabled', 'UserSkins', 'ef_skin')), true);
      assert.equal(readConfigStatus(tmp).soundModEnabled, false);
      assert.equal(readConfigStatus(tmp).hangarBlk, null);

      applyProfile(listProfiles(profStore)[0], tmp, spStore);
      assert.equal(fs.existsSync(path.join(tmp, 'UserSkins', 'ef_skin')), true);
      assert.equal(readConfigStatus(tmp).soundModEnabled, true);
      assert.equal(readConfigStatus(tmp).hangarBlk, 'night.blk');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe('updater helpers', () => {
  it('compares semver tags accurately', () => {
    assert.equal(isNewerVersion('v0.2.1', '0.2.0'), true);
    assert.equal(isNewerVersion('v0.3.0', '0.2.9'), true);
    assert.equal(isNewerVersion('v1.0.0', '0.9.9'), true);
    assert.equal(isNewerVersion('v0.2.0', '0.2.0'), false);
    assert.equal(isNewerVersion('v0.1.9', '0.2.0'), false);
  });

  it('selects portable or setup Windows .exe asset', () => {
    const assets = [
      { name: 'WT-Mod-Hub-0.3.0.AppImage', browser_download_url: 'u1', size: 1 },
      { name: 'WT-Mod-Hub-0.3.0-setup.exe', browser_download_url: 'u2', size: 2 },
      { name: 'WT-Mod-Hub-0.3.0-portable.exe', browser_download_url: 'u3', size: 3 },
    ];
    assert.equal(selectWindowsAsset(assets, true)?.name, 'WT-Mod-Hub-0.3.0-portable.exe');
    assert.equal(selectWindowsAsset(assets, false)?.name, 'WT-Mod-Hub-0.3.0-setup.exe');
    assert.equal(selectWindowsAsset([], true), null);
  });
});

describe('v0.3 modules', () => {
  it('toggles debug.testLocalization in config.blk without losing existing settings', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-loc-'));
    try {
      const cfgPath = path.join(tmp, 'config.blk');
      fs.writeFileSync(cfgPath, `${SAMPLE_CONFIG_BLK}\ndebug{\n  netLogerr:b=yes\n}\n`, 'utf8');
      assert.equal(readConfigStatus(tmp).testLocalization, false);
      assert.equal(setTestLocalization(tmp, true).testLocalization, true);
      assert.match(fs.readFileSync(cfgPath, 'utf8'), /netLogerr:b=yes/);
      assert.equal(setTestLocalization(tmp, false).testLocalization, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('finds and removes only unreferenced textures in UserSkins', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-clean-'));
    try {
      const skinDir = path.join(tmp, 'UserSkins', 'ef_test');
      fs.mkdirSync(skinDir, { recursive: true });
      fs.writeFileSync(path.join(skinDir, 'ef_2000_block_10.blk'), SAMPLE_EF2000_BLK, 'utf8');
      fs.writeFileSync(path.join(skinDir, 'EurofighterMask.dds'), 'used');
      fs.writeFileSync(path.join(skinDir, 'ef_2000_block_10_n.dds'), 'used');
      fs.writeFileSync(path.join(skinDir, 'all_c.dds'), 'used');
      fs.writeFileSync(path.join(skinDir, 'leftover_template.tga'), 'junkjunkjunk');

      const unused = scanUnusedSkinFiles(tmp);
      assert.equal(unused.length, 1);
      assert.equal(unused[0].fileName, 'leftover_template.tga');

      const res = cleanUnusedSkinFiles(tmp, unused.map((u) => u.fullPath));
      assert.equal(res.removedCount, 1);
      assert.equal(res.freedBytes, 12);
      assert.equal(fs.existsSync(path.join(skinDir, 'EurofighterMask.dds')), true);
      assert.equal(fs.existsSync(path.join(skinDir, 'leftover_template.tga')), false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('reads, edits, backs up, and restores kill messages in lang/menu.csv', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-km-'));
    try {
      const langDir = path.join(tmp, 'lang');
      fs.mkdirSync(langDir, { recursive: true });
      const csv = [
        '"<ID|readonly|noverify>";"<English>";"<Russian>"',
        '"exp_reasons/kill";"Aircraft destroyed";"Самолёт уничтожен"',
        '"exp_reasons/hit";"Hit";"Попадание"',
      ].join('\n');
      fs.writeFileSync(path.join(langDir, 'menu.csv'), csv, 'utf8');

      const initial = readKillMessages(tmp);
      assert.equal(initial.langExists, true);
      assert.equal(initial.entries.find((e) => e.key === 'exp_reasons/kill')?.ru, 'Самолёт уничтожен');

      const saved = saveKillMessages(tmp, {
        'exp_reasons/kill': { ru: 'В АНГАР!', en: 'BACK TO HANGAR!' },
      });
      assert.equal(saved.hasBackup, true);
      assert.equal(saved.entries.find((e) => e.key === 'exp_reasons/kill')?.ru, 'В АНГАР!');

      const restored = restoreKillMessages(tmp);
      assert.equal(restored.entries.find((e) => e.key === 'exp_reasons/kill')?.ru, 'Самолёт уничтожен');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('parses tank sight .blk lines, circles, texts, and distances', () => {
    const sampleSight = `
crosshairHorVertSize:p2=3, 2
crosshairColor:c=20, 20, 20, 255
crosshairLightColor:c=255, 40, 40, 255
crosshair_distances{
  distance:p3=400, 4, 0
  distance:p3=800, 8, 0
}
drawLines{
  line{ line:p4=-10, 0, 10, 0; thousandth:b=yes }
}
drawCircles{
  circle{ pos:p2=0, 0; diameter:r=8; size:r=2; thousandth:b=yes }
}
drawTexts{
  text{ text:t="RANGE"; pos:p2=0, -14; size:r=1 }
}`;
    const parsed = parseSightBlkContent('test_sight.blk', sampleSight);
    assert.equal(parsed.lines.length, 1);
    assert.equal(parsed.circles.length, 1);
    assert.equal(parsed.texts.length, 1);
    assert.equal(parsed.distances.length, 2);
    assert.equal(parsed.texts[0].text, 'RANGE');
  });

  it('ensures every ipcRenderer.invoke channel in preload.ts is registered in main.ts', () => {
    const preload = fs.readFileSync(path.resolve('electron/preload.ts'), 'utf8');
    const main = fs.readFileSync(path.resolve('electron/main.ts'), 'utf8');

    const invoked = Array.from(preload.matchAll(/ipcRenderer\.invoke\(\s*'([^']+)'/g)).map(
      (m) => m[1],
    );
    const handled = new Set(
      Array.from(main.matchAll(/ipcMain\.handle\(\s*'([^']+)'/g)).map((m) => m[1]),
    );

    const missing = invoked.filter((ch) => !handled.has(ch));
    assert.deepEqual(missing, [], `Missing ipcMain.handle for: ${missing.join(', ')}`);
  });
});

describe('security & crash-test suite', () => {
  it('blocks sibling prefix bypass and path traversal via isInsideDir & sanitizeFolderName', () => {
    const base = path.join(os.tmpdir(), 'War Thunder');
    const sibling = path.join(os.tmpdir(), 'War Thunder_evil', 'file.blk');
    const traversal = path.join(base, '..', 'secret.txt');
    const child = path.join(base, 'UserSkins', 'ef_2000');

    assert.equal(isInsideDir(base, sibling), false);
    assert.equal(isInsideDir(base, traversal), false);
    assert.equal(isInsideDir(base, base), false);
    assert.equal(isInsideDir(base, child), true);

    assert.equal(sanitizeFolderName('CON'), '_CON');
    assert.equal(sanitizeFolderName('NUL'), '_NUL');
    assert.equal(sanitizeFolderName('AUX.txt'), '_AUX.txt');
    assert.equal(sanitizeFolderName('COM1'), '_COM1');
    assert.equal(sanitizeFolderName('skin...   '), 'skin');
    assert.equal(sanitizeFolderName('../../evil'), '_.._evil');
  });

  it('rejects traversal names in skin and sound pack operations', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-sec-'));
    try {
      const store = path.join(tmp, 'sound-packs.json');
      const meta = {};
      assert.throws(() => toggleSkin(tmp, '../outside', true));
      assert.throws(() => deleteSkin(tmp, '../outside', true, meta));
      assert.throws(() => renameSkin(tmp, '../outside', 'safe', true, meta));
      assert.throws(() => cloneSkinBlkForVehicle(tmp, '../outside', true, 'a.blk', 'b'));
      assert.throws(() => deleteSoundPack('../outside', tmp, store));
      assert.throws(() => setCustomHangar(tmp, 'evil.blk"\nfoo:b=yes'));
      assert.throws(() => setCustomHangar(tmp, '../outside.blk'));
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('blocks dangerous executables and config.blk in hangar archives', () => {
    assert.equal(isDangerousHangarFile('payload.exe'), true);
    assert.equal(isDangerousHangarFile('sub/hook.dll'), true);
    assert.equal(isDangerousHangarFile('run.bat'), true);
    assert.equal(isDangerousHangarFile('script.ps1'), true);
    assert.equal(isDangerousHangarFile('config.blk'), true);
    assert.equal(isDangerousHangarFile('config.blk.wtmodhub.bak'), true);

    assert.equal(isDangerousHangarFile('hangar_custom.blk'), false);
    assert.equal(isDangerousHangarFile('levels/my_hangar.bin'), false);
    assert.equal(isDangerousHangarFile('tex/sky.dds'), false);
  });

  it('handles malformed/corrupt DDS and TGA textures without crashing or leaving partial files', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-fuzz-'));
    const cacheDir = path.join(tmp, 'cache');
    try {
      // Truncated files
      const truncDds = path.join(tmp, 'trunc.dds');
      const truncTga = path.join(tmp, 'trunc.tga');
      fs.writeFileSync(truncDds, Buffer.alloc(50, 0));
      fs.writeFileSync(truncTga, Buffer.alloc(50, 0));
      assert.equal(generateTextureThumbnail(truncDds, cacheDir), null);
      assert.equal(generateTextureThumbnail(truncTga, cacheDir), null);

      // RLE TGA where idLength + colorMapBytes exceeds file size (previously negative Buffer.alloc!)
      const badOffsetTga = Buffer.alloc(160, 0);
      badOffsetTga[0] = 255; // idLength = 255 > file size 160
      badOffsetTga[2] = 10; // RLE
      badOffsetTga.writeUInt16LE(8, 12);
      badOffsetTga.writeUInt16LE(8, 14);
      badOffsetTga[16] = 24;
      const badOffsetPath = path.join(tmp, 'bad_offset.tga');
      fs.writeFileSync(badOffsetPath, badOffsetTga);
      assert.equal(generateTextureThumbnail(badOffsetPath, cacheDir), null);

      // Malformed huge dimensions TGA
      const hugeTga = Buffer.alloc(200, 0);
      hugeTga[2] = 2;
      hugeTga.writeUInt16LE(65535, 12);
      hugeTga.writeUInt16LE(65535, 14);
      hugeTga[16] = 32;
      const hugeTgaPath = path.join(tmp, 'huge.tga');
      fs.writeFileSync(hugeTgaPath, hugeTga);
      assert.equal(generateTextureThumbnail(hugeTgaPath, cacheDir), null);

      // Corrupt DDS with huge width
      const hugeDds = Buffer.alloc(200, 0);
      hugeDds.write('DDS ', 0, 'ascii');
      hugeDds.writeUInt32LE(124, 4);
      hugeDds.writeUInt32LE(16, 12);
      hugeDds.writeUInt32LE(999999, 16);
      const hugeDdsPath = path.join(tmp, 'huge.dds');
      fs.writeFileSync(hugeDdsPath, hugeDds);
      assert.equal(generateTextureThumbnail(hugeDdsPath, cacheDir), null);

      // Rollback test for optimizeSkinTgaToDds: valid 1st TGA + invalid 2nd TGA
      const rollDir = path.join(tmp, 'rollback');
      fs.mkdirSync(rollDir, { recursive: true });
      const validTga = Buffer.alloc(18 + 4 * 4 * 4, 128);
      validTga[2] = 2;
      validTga.writeUInt16LE(4, 12);
      validTga.writeUInt16LE(4, 14);
      validTga[16] = 32;
      fs.writeFileSync(path.join(rollDir, 'a_valid.tga'), validTga);

      const invalidTga = Buffer.alloc(100, 0);
      invalidTga[2] = 2;
      invalidTga.writeUInt16LE(30000, 12);
      invalidTga.writeUInt16LE(30000, 14);
      invalidTga[16] = 32;
      fs.writeFileSync(path.join(rollDir, 'b_invalid.tga'), invalidTga);

      assert.throws(() => optimizeSkinTgaToDds(rollDir, 'rollback'));
      assert.equal(fs.existsSync(path.join(rollDir, 'a_valid.dds')), false);
      assert.equal(fs.existsSync(path.join(rollDir, 'a_valid.tga')), true);
      assert.equal(fs.existsSync(path.join(rollDir, 'b_invalid.tga')), true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('sanitizes multiline kill messages so CSV structure stays intact', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-csv-'));
    try {
      const langDir = path.join(tmp, 'lang');
      fs.mkdirSync(langDir, { recursive: true });
      const csvPath = path.join(langDir, 'menu.csv');
      fs.writeFileSync(
        csvPath,
        [
          '"<ID|readonly|noverify>";"<English>";"<Russian>"',
          '"exp_reasons/kill";"Aircraft destroyed";"Самолёт уничтожен"',
        ].join('\n'),
        'utf8',
      );
      saveKillMessages(tmp, {
        'exp_reasons/kill': { ru: 'ПЕРВАЯ\r\nВТОРАЯ', en: 'LINE1\nLINE2' },
      });
      const lines = fs.readFileSync(csvPath, 'utf8').split(/\r?\n/);
      assert.equal(lines.length, 2);
      const state = readKillMessages(tmp);
      assert.equal(state.entries.find((e) => e.key === 'exp_reasons/kill')?.ru, 'ПЕРВАЯ ВТОРАЯ');
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it('verifies downloaded updater executable signature and size', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wtmodhub-upd-'));
    try {
      const fakeHtml = path.join(tmp, 'fake.exe');
      fs.writeFileSync(fakeHtml, '<html>Not an exe</html>'.repeat(5000));
      assert.equal(verifyDownloadedExe(fakeHtml).ok, false);

      const goodExe = path.join(tmp, 'good.exe');
      const buf = Buffer.alloc(70 * 1024, 0);
      buf[0] = 0x4d; // 'M'
      buf[1] = 0x5a; // 'Z'
      fs.writeFileSync(goodExe, buf);
      assert.equal(verifyDownloadedExe(goodExe, buf.length).ok, true);
      assert.equal(verifyDownloadedExe(goodExe, buf.length + 10).ok, false);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
