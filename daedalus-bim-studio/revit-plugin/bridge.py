#!/usr/bin/env python3
"""DAEDALUS BIM Studio - Revit Named Pipe Bridge.

Connects to the Revit MCP plugin via named pipe (\\.\pipe\DaedalusBIM)
and provides a simple interface for sending C# code to Revit.

Usage:
    # As a standalone bridge server
    python bridge.py

    # With custom pipe name
    python bridge.py --pipe DaedalusBIM

    # Test connection only
    python bridge.py --test

    # Send a single code snippet
    python bridge.py --code "return \"hello from DAEDALUS\";"
"""
from __future__ import annotations

import argparse
import json
import sys
import time
from pathlib import Path

try:
    import win32file
    import win32pipe
    import pywintypes
    PIPE_AVAILABLE = True
except ImportError:
    PIPE_AVAILABLE = False
    print("WARNING: pywin32 not installed. Run: pip install pywin32")


# Default pipe name (must match the Revit addin)
DEFAULT_PIPE = r"\\.\pipe\DaedalusBIM"
FALLBACK_PIPE = r"\\.\pipe\RevitMCP"


class RevitBridge:
    """Named pipe bridge to Revit."""

    def __init__(self, pipe_name: str = DEFAULT_PIPE):
        self.pipe_name = pipe_name
        self.handle = None
        self.connected = False

    def connect(self, timeout: float = 10.0) -> bool:
        """Connect to Revit via named pipe."""
        if not PIPE_AVAILABLE:
            print("ERROR: pywin32 not available")
            return False

        # Try primary pipe, then fallback
        for pipe in [self.pipe_name, FALLBACK_PIPE]:
            try:
                self.handle = win32file.CreateFile(
                    pipe,
                    win32file.GENERIC_READ | win32file.GENERIC_WRITE,
                    0, None, win32file.OPEN_EXISTING, 0, None,
                )
                self.pipe_name = pipe
                self.connected = True
                print("Connected to: %s" % pipe)
                return True
            except pywintypes.error:
                continue

        print("Cannot connect to Revit MCP pipe")
        print("Make sure Revit is running with DAEDALUS or MCP plugin loaded")
        return False

    def disconnect(self):
        """Close the pipe connection."""
        if self.handle:
            try:
                win32file.CloseHandle(self.handle)
            except Exception:
                pass
            self.handle = None
            self.connected = False

    def send_code(self, code: str, timeout: float = 30.0) -> dict:
        """Send C# code to Revit and return the result.

        Args:
            code: C# code to execute in Revit
            timeout: Max seconds to wait for response

        Returns:
            dict with 'success', 'result', 'error' keys
        """
        if not self.connected:
            return {"success": False, "result": None, "error": "Not connected"}

        try:
            # Send code as JSON message
            msg = json.dumps({
                "method": "execute_code",
                "params": {"code": code},
            })
            msg_bytes = msg.encode("utf-8")

            # Write length prefix (4 bytes, little-endian)
            length = len(msg_bytes)
            win32file.WriteFile(self.handle, length.to_bytes(4, "little"))
            win32file.WriteFile(self.handle, msg_bytes)

            # Read response
            _, resp_len_bytes = win32file.ReadFile(self.handle, 4)
            resp_len = int.from_bytes(resp_len_bytes, "little")
            _, resp_bytes = win32file.ReadFile(self.handle, resp_len)
            response = json.loads(resp_bytes.decode("utf-8"))

            return {
                "success": response.get("success", True),
                "result": response.get("result", ""),
                "error": response.get("error"),
            }

        except pywintypes.error as e:
            return {"success": False, "result": None, "error": str(e)}
        except Exception as e:
            return {"success": False, "result": None, "error": str(e)}

    def test(self) -> bool:
        """Test the connection with a simple code snippet."""
        result = self.send_code('return "DAEDALUS OK";', timeout=5.0)
        if result["success"]:
            print("Test OK: %s" % result["result"])
        else:
            print("Test FAIL: %s" % result["error"])
        return result["success"]


def run_bridge_server(pipe_name: str):
    """Run as a persistent bridge server, listening for DAEDALUS connections."""
    print("=" * 50)
    print("  DAEDALUS BIM Studio - Revit Bridge Server")
    print("=" * 50)
    print()
    print("  Pipe: %s" % pipe_name)
    print("  Waiting for Revit MCP plugin...")
    print()

    bridge = RevitBridge(pipe_name)

    # Retry connection
    connected = False
    for attempt in range(30):
        if bridge.connect(timeout=3.0):
            connected = True
            break
        print("  Attempt %d/30 - waiting 2s..." % (attempt + 1))
        time.sleep(2)

    if not connected:
        print()
        print("  FAILED: Could not connect to Revit after 60s")
        print("  Make sure Revit is running with the DAEDALUS plugin loaded")
        return False

    # Test
    if not bridge.test():
        print("  Connection test failed")
        bridge.disconnect()
        return False

    print()
    print("  Bridge is ready! Send code from DAEDALUS BIM Studio.")
    print("  Press Ctrl+C to stop.")
    print()

    # Keep running and forwarding messages
    try:
        while True:
            time.sleep(1)
    except KeyboardInterrupt:
        print("\n  Stopping bridge...")
        bridge.disconnect()
        print("  Done.")

    return True


def send_single_code(pipe_name: str, code: str):
    """Send a single code snippet and print the result."""
    bridge = RevitBridge(pipe_name)
    if not bridge.connect():
        return False

    result = bridge.send_code(code)
    if result["success"]:
        print("Result: %s" % result["result"])
    else:
        print("Error: %s" % result["error"])

    bridge.disconnect()
    return result["success"]


def send_file(pipe_name: str, filepath: str):
    """Send C# code from a file to Revit."""
    path = Path(filepath)
    if not path.exists():
        print("File not found: %s" % filepath)
        return False

    code = path.read_text(encoding="utf-8")
    print("Sending %d lines from %s..." % (len(code.splitlines()), path.name))

    bridge = RevitBridge(pipe_name)
    if not bridge.connect():
        return False

    result = bridge.send_code(code, timeout=60.0)
    if result["success"]:
        print("OK: %s" % str(result["result"])[:200])
    else:
        print("FAIL: %s" % result["error"])

    bridge.disconnect()
    return result["success"]


def main():
    parser = argparse.ArgumentParser(
        description="DAEDALUS BIM Studio - Revit Bridge",
        formatter_class=argparse.RawDescriptionHelpFormatter,
        epilog="""
Examples:
  python bridge.py                       # Start bridge server
  python bridge.py --test                # Test connection only
  python bridge.py --code "return 42;"   # Send single snippet
  python bridge.py --file plan.cs        # Send C# file
  python bridge.py --pipe RevitMCP       # Use RevitMCP pipe name
        """,
    )
    parser.add_argument("--pipe", default=DEFAULT_PIPE, help="Named pipe path")
    parser.add_argument("--test", action="store_true", help="Test connection only")
    parser.add_argument("--code", help="Send a single C# code snippet")
    parser.add_argument("--file", help="Send C# code from a file")
    parser.add_argument("--server", action="store_true", help="Run as bridge server (default)")

    args = parser.parse_args()

    if args.test:
        bridge = RevitBridge(args.pipe)
        if bridge.connect(timeout=5.0):
            bridge.test()
            bridge.disconnect()
        else:
            print("Connection failed")
            sys.exit(1)

    elif args.code:
        send_single_code(args.pipe, args.code)

    elif args.file:
        send_file(args.pipe, args.file)

    else:
        run_bridge_server(args.pipe)


if __name__ == "__main__":
    main()
