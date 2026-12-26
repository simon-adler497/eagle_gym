@echo off
title Eagle Gym - Lokaler Server
echo.
echo  ============================================
echo   EAGLE GYM startet auf http://localhost:8080
echo  ============================================
echo  (Fenster einfach offen lassen, zum Beenden Strg+C druecken)
echo.
start "" http://localhost:8080
python -m http.server 8080
