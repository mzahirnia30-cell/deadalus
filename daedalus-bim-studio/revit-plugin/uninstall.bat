@echo off
REM ============================================================
REM  DAEDALUS BIM Studio - Revit Plugin Uninstaller
REM ============================================================

set ADDINS_DIR=%APPDATA%\Autodesk\Revit\Addins\2026

echo.
echo  DAEDALUS BIM Studio - Revit Plugin Uninstaller
echo  ===============================================
echo.

REM Remove .addin manifest
if exist "%ADDINS_DIR%\DaedalusBIM.addin" (
    del "%ADDINS_DIR%\DaedalusBIM.addin"
    echo  Removed: DaedalusBIM.addin
)

REM Remove plugin directory
if exist "%ADDINS_DIR%\DaedalusBIM" (
    rmdir /s /q "%ADDINS_DIR%\DaedalusBIM"
    echo  Removed: DaedalusBIM\
)

echo.
echo  Uninstall complete!
echo  Restart Revit to apply changes.
echo.
pause
