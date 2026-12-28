@echo off
chcp 65001 >nul
cd /d "%~dp0"
python make_zip.py
echo.
echo להעלות את sunset.zip במנהל הקבצים של iFastNet ולחלץ בתיקייה של האתר.
pause
