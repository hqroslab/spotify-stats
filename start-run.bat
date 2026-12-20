@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title spotify-stats

where node >nul 2>nul
if not errorlevel 1 goto havenode
echo Node.js was not found. Install it from https://nodejs.org and start this again.
pause
exit /b 1

:havenode
if exist "%USERPROFILE%\.config\spotify-stats.json" goto haveconfig
echo No config yet.
echo Copy config.example.json to %USERPROFILE%\.config\spotify-stats.json
echo and put your Spotify client id in it. Details are in README.md.
pause
exit /b 1

:haveconfig
if exist "%USERPROFILE%\.config\spotify-stats-token.json" goto havetoken
echo Not logged in yet, starting the login ...
node auth.js login
if not errorlevel 1 goto havetoken
pause
exit /b 1

:havetoken

:menu
echo.
echo   spotify-stats
echo   -------------
echo   1  full run     (listeners, streams, missing song numbers)
echo   2  safe run     (Spotify API + kworb only, no scraping of Spotify pages)
echo   3  gaps only    (fill the missing song numbers of the last run)
echo   4  dashboard only
echo   5  quit
echo.
choice /c 12345 /n /m "Pick a number: "
if errorlevel 5 exit /b 0
if errorlevel 4 goto dash
if errorlevel 3 set ARGS=--gaps& goto run
if errorlevel 2 set ARGS=--no-listeners& goto run
set ARGS=

:run
call :server
echo.
echo Starting: node collect.js %ARGS%
echo The bar below and the bar at the top of the dashboard show how far it is.
echo Press Ctrl+C to stop. Numbers are only saved at the end of a run, so a stopped run starts over.
echo.
node collect.js %ARGS%
echo.
echo Finished with exit code %errorlevel%.
pause
goto menu

:dash
call :server
echo.
echo Dashboard: http://127.0.0.1:8765
pause
goto menu

:server
rem start the dashboard in its own small window if it is not running yet, then open it
netstat -ano | findstr /r /c:":8765 .*LISTENING" >nul
if not errorlevel 1 goto serverrunning
start "spotify-stats dashboard (close this window to stop it)" /min node server.js
timeout /t 2 /nobreak >nul
:serverrunning
start "" http://127.0.0.1:8765
exit /b 0
