@echo off
chcp 65001 >nul
cd /d "%~dp0.."
python tools\build_search_index.py
echo.
echo 完成後把 js\static-search.json 一起推上去即可。
pause
