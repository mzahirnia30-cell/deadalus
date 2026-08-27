# DAEDALUS BIM Studio - Revit Plugin

Bridge between DAEDALUS BIM Studio and Autodesk Revit 2026 via named pipe.

## How It Works

```
DAEDALUS BIM Studio (Python)
        |
        | named pipe (\\.\pipe\DaedalusBIM)
        |
Revit 2026 + DAEDALUS Add-in (C#)
```

DAEDALUS generates C# code from your floor plan design, sends it through
the named pipe, and Revit executes it to create walls, floors, doors,
windows, grids, and rooms.

## Prerequisites

- Windows 10/11
- Python 3.12+
- Autodesk Revit 2026
- pywin32 (`pip install pywin32`)

## Installation

### Option 1: Auto Install (Recommended)

```batch
REM Right-click install.bat -> Run as Administrator
install.bat
```

This copies the `.addin` manifest and bridge script to the Revit Addins folder:

```
%APPDATA%\Autodesk\Revit\Addins\2026\
  DaedalusBIM.addin          (manifest)
  DaedalusBIM\
    bridge.py                (Python bridge)
```

### Option 2: Manual Install

1. Copy `DaedalusBIM.addin` to:
   ```
   %APPDATA%\Autodesk\Revit\Addins\2026\
   ```

2. Create folder `DaedalusBIM\` in the same directory

3. Copy `bridge.py` into `DaedalusBIM\`

4. Restart Revit 2026

### Verify Installation

After restarting Revit:
1. Open a project
2. Check the **Add-Ins** ribbon tab
3. Look for "DAEDALUS BIM Studio" in the toolbar
4. If visible, the plugin is loaded

## Usage

### Step 1: Start the Bridge

```bash
cd daedalus-bim-studio
python revit-plugin/bridge.py
```

Output:
```
==================================================
  DAEDALUS BIM Studio - Revit Bridge Server
==================================================

  Pipe: \\.\pipe\DaedalusBIM
  Waiting for Revit MCP plugin...
  Connected to: \\.\pipe\DaedalusBIM
  Test OK: DAEDALUS OK

  Bridge is ready! Send code from DAEDALUS BIM Studio.
  Press Ctrl+C to stop.
```

### Step 2: Push Plan to Revit

In another terminal:

```bash
# Dry run (generate code only)
python examples/push_to_revit.py --dry-run

# See the C# code
python examples/push_to_revit.py --code-only

# Push to Revit (bridge must be running)
python examples/push_to_revit.py
```

### Step 3: Verify in Revit

After pushing, check Revit:
- Levels should appear in the Project Browser
- Grids should be visible in plan view
- Walls should form the floor plan
- Doors and windows should be placed (if KAKTUS families are loaded)

## Bridge Commands

```bash
# Test connection only
python revit-plugin/bridge.py --test

# Send a single C# snippet
python revit-plugin/bridge.py --code "return \"hello\";"

# Send C# code from a file
python revit-plugin/bridge.py --file examples/output.cs

# Use custom pipe name
python revit-plugin/bridge.py --pipe RevitMCP
```

## Troubleshooting

| Problem | Solution |
|---------|----------|
| "pywin32 not installed" | Run `pip install pywin32` |
| "Cannot connect to pipe" | Restart Revit to load the addin |
| "Connection test failed" | Check Revit has a project open |
| Plugin not in ribbon | Verify `.addin` file is in Addins folder |
| Walls not appearing | Check Revit has "Generic - 200mm" wall type |
| Doors not loading | Copy KAKTUS .rfa files to `revit-families/` |

## Pipe Protocol

The bridge uses a simple length-prefixed JSON protocol:

```
Client -> Pipe:  [4 bytes length][JSON message]
Pipe -> Client:  [4 bytes length][JSON response]
```

Message format:
```json
{
  "method": "execute_code",
  "params": {
    "code": "return \"hello\";"
  }
}
```

Response format:
```json
{
  "success": true,
  "result": "hello",
  "error": null
}
```

## File Structure

```
revit-plugin/
  DaedalusBIM.addin     Revit addin manifest (XML)
  install.bat           Windows installer script
  bridge.py             Python named pipe bridge
  README.md             This file
```

## Uninstall

```batch
REM Delete from Addins folder
del "%APPDATA%\Autodesk\Revit\Addins\2026\DaedalusBIM.addin"
rmdir /s /q "%APPDATA%\Autodesk\Revit\Addins\2026\DaedalusBIM"
```

Then restart Revit.
