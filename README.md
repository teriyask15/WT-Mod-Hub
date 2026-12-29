# WT Mod Hub

Modern desktop mod manager for **War Thunder** with an embedded **WT Live** catalog (**Electron + React + TypeScript**).
Works strictly with official user folders (`UserSkins`, `UserSights`, `UserMissions`, `sound/mod`, `lang`) and `config.blk` — **does not touch the game process or memory (EAC-safe)**.

## Download (.exe)

- **Latest release:** https://github.com/teriyask15/WT-Mod-Hub/releases/latest
- **Portable Windows build:** download `WT-Mod-Hub-*-portable.exe` from Releases — no installation required. Built-in background auto-updater automatically downloads future releases from GitHub.

## Features (v0.3.0)

- **Embedded WT Live** — browse & search by tags/categories with automatic download interception (`.zip / .rar / .7z / .bank`) and smart folder unwrapping.
- **My Skins** — auto-generated thumbnails directly from `.dds` (`DXT1 / DXT3 / DXT5 / RGB`) and `.tga`, custom cover picker, **On / Off** toggle (`_wtmodhub_disabled`), rename, bulk select/toggle/delete, **unused texture cleaner**, and `.blk` cloner with built-in **sister-vehicle families** (`EF-2000`, `F/A-18C`, `MiG-29`, `Su-27 / J-11`, `Su-25`, `F-4`, `Tornado`, `Leopard 2`, `T-80`).
- **TGA → DDS Optimizer (DXT5 + mipmaps)** — compresses heavy `.tga` textures, updates `.blk` references, and frees gigabytes of disk space.
- **Sound Packs** — independent **On / Off** switches per pack, `sound/mod` sync, and `.bank` conflict detection.
- **Mod Profiles** — save/restore complete mod sets in 1 click plus **Vanilla Clean** mode without deleting files.
- **Custom Kill Messages Editor** — edit `lang/menu.csv` (with `testLocalization` toggle, presets, backup & restore).
- **Tank Sight Preview** — live canvas reticle preview for `UserSights/*.blk` with illumination toggle & zoom.
- **War Thunder Process Guard (`aces.exe`)** — warns before editing `config.blk` while the game is running.
- **System Tray + Downloads Watcher + Auto-Updater** — minimizes cleanly to tray, detects external browser downloads, and updates itself from GitHub Releases.
- **Bilingual UI (`RU / EN`)** + **4 OpenUI themes** (*Nothing X*, *Linear*, *Apple Games*, *HUD*).

---

## Возможности (RU)

- **Встроенный WT Live** с автоперехватом загрузок и починкой вложенности архивов.
- **Мои скины:** авто-превью из `.dds`/`.tga`, своя обложка, **Вкл/Выкл**, массовые действия, **чистильщик лишних `.tga`/`.dds`**, оптимизатор **TGA → DDS (DXT5 с мипмапами)** и справочник сестринских машин в клонере `.blk`.
- **Паки озвучек** с проверкой конфликтов `.bank`, **профили модов** (+ «Чистая игра»), **редактор надписей убийств (`lang/menu.csv`)**, **предпросмотр прицелов (`UserSights`)**.
- **Защита от запущенного War Thunder (`aces.exe`)**, **системный трей**, **автоподхват из «Загрузок»**, **фоновое автообновление с GitHub**, **RU / EN** и **4 темы Open UI**.

## Development

```bash
npm install
npm test
npm run build
npm run start
npm run dist:portable
```
