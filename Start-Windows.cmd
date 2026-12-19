@echo off
cd /d "%~dp0"
where py >nul 2>nul
if errorlevel 1 (
  python start.py --open
) else (
  py -3 start.py --open
)
if errorlevel 1 pause
