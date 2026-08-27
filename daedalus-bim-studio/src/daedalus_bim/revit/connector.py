"""DAEDALUS BIM Studio - Revit MCP Connector.

Connects to Revit via TCP JSON-RPC bridge (port 8080) and sends
auto-generated C# code from the codegen module.

Protocol:
    TCP -> {"jsonrpc":"2.0","id":"1","method":"send_code_to_revit","params":{"code":"..."}}
    <- {"jsonrpc":"2.0","id":"1","result":{"result":"..."}}
"""
from __future__ import annotations

import json
import socket
import time
from typing import Optional

from ..models import FloorPlan
from .codegen import RevitCodegen


class RevitConnector:
    """Send C# code to Revit via TCP JSON-RPC bridge."""

    def __init__(self, host: str = "127.0.0.1", port: int = 8080, timeout: int = 60):
        self.host = host
        self.port = port
        self.timeout = timeout

    # ------------------------------------------------------------------
    #  Low-level transport
    # ------------------------------------------------------------------

    def _send_code(self, code: str, label: str = "DAEDALUS", wait: float = 10.0) -> dict:
        """Send C# code to Revit and return the result.

        Args:
            code: C# code to execute in Revit
            label: Transaction label for error messages
            wait: Seconds to wait for Revit to execute

        Returns:
            dict with 'success', 'result', 'error' keys
        """
        try:
            s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            s.settimeout(self.timeout)
            s.connect((self.host, self.port))

            msg = json.dumps({
                "jsonrpc": "2.0",
                "id": "1",
                "method": "send_code_to_revit",
                "params": {"code": code},
            })
            s.sendall((msg + "\n").encode("utf-8"))
            time.sleep(wait)

            response = s.recv(65536).decode("utf-8")
            s.close()

            data = json.loads(response)
            if "error" in data:
                return {
                    "success": False,
                    "result": None,
                    "error": data["error"].get("message", "Unknown error"),
                }
            result = data.get("result", {}).get("result", "?")
            return {"success": True, "result": result, "error": None}

        except ConnectionRefusedError:
            return {"success": False, "result": None, "error": "Connection refused - is Revit running with MCP?"}
        except socket.timeout:
            return {"success": False, "result": None, "error": "Timeout waiting for Revit response"}
        except Exception as e:
            return {"success": False, "result": None, "error": str(e)}

    def test_connection(self) -> bool:
        """Quick test if Revit MCP is reachable."""
        result = self._send_code("return \"DAEDALUS OK\";", wait=3.0)
        return result["success"]

    # ------------------------------------------------------------------
    #  High-level push methods
    # ------------------------------------------------------------------

    def push_levels_and_grids(self, plan: FloorPlan) -> dict:
        """Push levels and grids only (first pass)."""
        codegen = RevitCodegen(plan)
        code = codegen.generate_levels_and_grids()
        return self._send_code(code, "DAEDALUS Levels+Grids", wait=15.0)

    def push_walls_and_floors(self, plan: FloorPlan) -> dict:
        """Push walls and floors (second pass)."""
        codegen = RevitCodegen(plan)
        code = codegen.generate_walls_and_floors()
        return self._send_code(code, "DAEDALUS Walls+Floors", wait=20.0)

    def push_doors_and_windows(self, plan: FloorPlan) -> dict:
        """Push doors and windows (third pass, requires families)."""
        codegen = RevitCodegen(plan)
        code = codegen.generate_doors_windows()
        return self._send_code(code, "DAEDALUS Doors+Windows", wait=25.0)

    def push_rooms(self, plan: FloorPlan) -> dict:
        """Push room tags (fourth pass)."""
        codegen = RevitCodegen(plan)
        code = codegen.generate_rooms()
        return self._send_code(code, "DAEDALUS Rooms", wait=15.0)

    def push_plan(self, plan: FloorPlan, staged: bool = True) -> list[dict]:
        """Push complete floor plan to Revit.

        Args:
            plan: FloorPlan to push
            staged: If True, push in 4 passes (safer). If False, push all at once.

        Returns:
            List of result dicts for each stage
        """
        results = []

        if staged:
            # Pass 1: Levels + Grids
            r1 = self.push_levels_and_grids(plan)
            results.append({"stage": "levels_grids", **r1})

            if not r1["success"]:
                return results  # stop if levels failed

            # Pass 2: Walls + Floors
            r2 = self.push_walls_and_floors(plan)
            results.append({"stage": "walls_floors", **r2})

            # Pass 3: Doors + Windows
            r3 = self.push_doors_and_windows(plan)
            results.append({"stage": "doors_windows", **r3})

            # Pass 4: Rooms
            r4 = self.push_rooms(plan)
            results.append({"stage": "rooms", **r4})
        else:
            # All-in-one
            codegen = RevitCodegen(plan)
            code = codegen.generate_all()
            r = self._send_code(code, "DAEDALUS Full Plan", wait=45.0)
            results.append({"stage": "all", **r})

        return results

    # ------------------------------------------------------------------
    #  Code generation only (for inspection)
    # ------------------------------------------------------------------

    def get_code(self, plan: FloorPlan, stage: str = "all") -> str:
        """Generate C# code without sending it.

        Args:
            plan: FloorPlan
            stage: 'levels_grids', 'walls_floors', 'doors_windows', 'rooms', or 'all'

        Returns:
            C# source code string
        """
        codegen = RevitCodegen(plan)
        if stage == "levels_grids":
            return codegen.generate_levels_and_grids()
        elif stage == "walls_floors":
            return codegen.generate_walls_and_floors()
        elif stage == "doors_windows":
            return codegen.generate_doors_windows()
        elif stage == "rooms":
            return codegen.generate_rooms()
        else:
            return codegen.generate_all()
