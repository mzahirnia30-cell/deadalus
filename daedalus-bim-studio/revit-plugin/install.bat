@echo off
REM ============================================================
REM  DAEDALUS BIM Studio - Revit Plugin Installer
REM  
REM  Copies the .addin manifest and plugin files to the
REM  Revit 2026 Addins folder so Revit loads them on startup.
REM
REM  Usage: Right-click -> Run as Administrator
REM ============================================================

set ADDINS_DIR=%APPDATA%\Autodesk\Revit\Addins\2026
set PLUGIN_DIR=%ADDINS_DIR%\DaedalusBIM
set SCRIPT_DIR=%~dp0

echo.
echo  DAEDALUS BIM Studio - Revit Plugin Installer
echo  ============================================
echo.

REM Check if Revit Addins folder exists
if not exist "%ADDINS_DIR%" (
    echo  ERROR: Revit 2026 Addins folder not found:
    echo    %ADDINS_DIR%
    echo.
    echo  Make sure Revit 2026 is installed.
    pause
    exit /b 1
)

echo  Target: %ADDINS_DIR%
echo.

REM Create plugin directory
if not exist "%PLUGIN_DIR%" (
    mkdir "%PLUGIN_DIR%"
    echo  Created: %PLUGIN_DIR%
)

REM Copy .addin manifest
copy /Y "%SCRIPT_DIR%DaedalusBIM.addin" "%ADDINS_DIR%\DaedalusBIM.addin" >nul
echo  Copied: DaedalusBIM.addin

REM Copy bridge script
copy /Y "%SCRIPT_DIR%bridge.py" "%PLUGIN_DIR%\bridge.py" >nul
echo  Copied: bridge.py

REM Copy DLL if it exists
if exist "%SCRIPT_DIR%DaedalusBIMBridge.dll" (
    copy /Y "%SCRIPT_DIR%DaedalusBIMBridge.dll" "%PLUGIN_DIR%\DaedalusBIMBridge.dll" >nul
    echo  Copied: DaedalusBIMBridge.dll
) else (
    echo  NOTE: DaedalusBIMBridge.dll not found (C# build required)
    echo        The Python bridge will work without it.
)

echo.
echo  Installation complete!
echo.
echo  Next steps:
echo    1. Restart Revit 2026
echo    2. Open a project
echo    3. Run: python bridge.py
echo    4. DAEDALUS will connect via named pipe
echo.
pause
