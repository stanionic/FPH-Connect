@echo off
cd /d %~dp0

REM Start API server in background
start "FPH API" cmd /k start_api.bat

timeout /t 5 >nul

REM Start PWA in background
start "FPH PWA" cmd /k start_pwa.bat

echo FPH Connect is starting...
echo API:  http://127.0.0.1:8000
echo PWA:  http://127.0.0.1:5000
echo Docs: http://127.0.0.1:8000/docs
