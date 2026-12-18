@echo off
echo Starting Fathalla Market 3D Wayfinding Kiosk on http://localhost:8787 ...
start "" "http://localhost:8787"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-kiosk.ps1" -Port 8787
