@echo off
rem Starts the backend and the frontend, then opens the dashboard. No .env file is needed.
set "ROOT=%~dp0"

if not exist "%ROOT%Backend\node_modules" (
  echo Installing backend packages, first run only...
  pushd "%ROOT%Backend"
  call npm ci
  popd
)
if not exist "%ROOT%Frontend\node_modules" (
  echo Installing frontend packages, first run only...
  pushd "%ROOT%Frontend"
  call npm ci
  popd
)

start "Backend" /D "%ROOT%Backend" cmd /k npm run start:dev
timeout /t 8 /nobreak >nul
start "Frontend" /D "%ROOT%Frontend" cmd /k npm run dev
timeout /t 6 /nobreak >nul
start http://localhost:5173
