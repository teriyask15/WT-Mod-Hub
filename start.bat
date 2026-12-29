@echo off
cd /d "%~dp0"
title WT Mod Hub
if not exist "dist\index.html" (
  call npm run build
)
if not exist "dist-electron\main.cjs" (
  call npm run build:electron
)
npx electron .
