@echo off
REM ============================================================
REM  Tempe DD - jalankan server
REM  Klik dua kali file ini untuk menyalakan website.
REM ============================================================
title Tempe DD Server
cd /d "%~dp0"

if not exist "node_modules" (
  echo Memasang dependency pertama kali...
  call npm install --no-audit --no-fund
)

set PORT=3100
echo.
echo  Menyalakan Tempe DD di http://localhost:%PORT%
echo  Tutup jendela ini untuk mematikan server.
echo.

node index.js
pause
