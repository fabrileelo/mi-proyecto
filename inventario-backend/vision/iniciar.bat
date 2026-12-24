@echo off
title Vision best.pt - dejar esta ventana abierta
set PY=C:\Users\fabricio\AppData\Local\Programs\Python\Python312\python.exe
echo ======================================================
echo  Cargando modelo best.pt ... NO cierres esta ventana
echo  Cuando diga "Running on http://127.0.0.1:5001" ya esta listo
echo  El aviso "development server" de Flask es NORMAL:
echo  NO presiones Ctrl+C ni cierres esta ventana.
echo ======================================================
"%PY%" "%~dp0yolo_service.py"
echo.
echo El servicio se detuvo. Cierra esta ventana o pulsa una tecla para reintentar.
pause
