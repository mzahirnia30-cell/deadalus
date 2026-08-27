"""DAEDALUS BIM Studio - Revit Bridge.

Connects to the EXISTING RevitMCP plugin via named pipe.
No new C# plugin needed - uses the 60+ commands already available.

Named pipe: r"\\.\\pipe\\RevitMCP"
Protocol: JSON {"Command": "...", "Parameters": {...}}
"""
from __future__ import annotations

import json
import time
from typing import Any, Optional

try:
    import win32file
    import win32pipe
    import pywintypes
    HAS_WIN32 = True
except ImportError:
    HAS_WIN32 = False


class RevitBridge:
    """Bridge to existing RevitMCP plugin via named pipe."""
    
    PIPE_NAME = r"\.\pipe\RevitMCP"
    
    def __init__(self, timeout: int = 30):
        self.timeout = timeout
        self._pipe = None
    
    def connect(self) -> bool:
        """Connect to RevitMCP named pipe."""
        if not HAS_WIN32:
            return False
        try:
            self._pipe = win32file.CreateFile(
                self.PIPE_NAME,
                win32file.GENERIC_READ | win32file.GENERIC_WRITE,
                0, None, win32file.OPEN_EXISTING, 0, None
            )
            return True
        except pywintypes.error:
            self._pipe = None
            return False
    
    def disconnect(self):
        """Close the pipe."""
        if self._pipe:
            try:
                win32file.CloseHandle(self._pipe)
            except Exception:
                pass
            self._pipe = None
    
    def send_command(self, command: str, parameters: dict = None) -> dict:
        """Send a command to RevitMCP and return the result.
        
        Args:
            command: Command name (e.g. 'create_wall', 'get_elements_by_category')
            parameters: Command parameters dict
            
        Returns:
            dict with 'success', plus command-specific data
        """
        if not self._pipe:
            if not self.connect():
                return {"success": False, "error": "Cannot connect to RevitMCP pipe"}
        
        request = {"Command": command, "Parameters": parameters or {}}
        request_json = json.dumps(request) + "\n"
        
        try:
            # Write request
            win32file.WriteFile(self._pipe, request_json.encode("utf-8"))
            
            # Read response
            _, data = win32file.ReadFile(self._pipe, 65536)
            response = json.loads(data.decode("utf-8").strip())
            return response
            
        except pywintypes.error as e:
            # Pipe broken, reconnect once
            self._pipe = None
            if self.connect():
                try:
                    win32file.WriteFile(self._pipe, request_json.encode("utf-8"))
                    _, data = win32file.ReadFile(self._pipe, 65536)
                    return json.loads(data.decode("utf-8").strip())
                except Exception:
                    pass
            return {"success": False, "error": f"Pipe error: {e}"}
        except Exception as e:
            return {"success": False, "error": str(e)}
    
    def test(self) -> bool:
        """Quick connection test."""
        result = self.send_command("say_hello")
        return result.get("success", False)
    
    # ------------------------------------------------------------------
    #  Architectural commands (high-level)
    # ------------------------------------------------------------------
    
    def create_level(self, name: str, elevation: float) -> dict:
        """Create a level at given elevation (meters)."""
        return self.send_command("create_level", {
            "name": name,
            "elevation": elevation
        })
    
    def create_wall(self, start_x: float, start_y: float, 
                    end_x: float, end_y: float,
                    height: float, level_name: str = "Level 1",
                    wall_type: str = "Generic - 200mm") -> dict:
        """Create a wall between two points (meters)."""
        return self.send_command("create_wall", {
            "start_x": start_x, "start_y": start_y,
            "end_x": end_x, "end_y": end_y,
            "height": height,
            "level_name": level_name,
            "wall_type": wall_type
        })
    
    def create_floor(self, points: list[list[float]], 
                     level_name: str = "Level 1") -> dict:
        """Create a floor from boundary points (meters)."""
        return self.send_command("create_surface_based_element", {
            "type": "floor",
            "points": points,
            "level_name": level_name
        })
    
    def create_door(self, x: float, y: float, 
                    wall_id: int, level_name: str = "Level 1") -> dict:
        """Create a door on a wall."""
        return self.send_command("create_point_based_element", {
            "type": "door",
            "x": x, "y": y,
            "host_id": wall_id,
            "level_name": level_name
        })
    
    def create_window(self, x: float, y: float,
                      wall_id: int, level_name: str = "Level 1") -> dict:
        """Create a window on a wall."""
        return self.send_command("create_point_based_element", {
            "type": "window",
            "x": x, "y": y,
            "host_id": wall_id,
            "level_name": level_name
        })
    
    def create_room(self, x: float, y: float, 
                    name: str, level_name: str = "Level 1") -> dict:
        """Create and place a room."""
        return self.send_command("create_room", {
            "x": x, "y": y,
            "name": name,
            "level_name": level_name
        })
    
    def create_grid(self, name: str, x: float = None, y: float = None) -> dict:
        """Create a grid line."""
        params = {"name": name}
        if x is not None:
            params["x"] = x
        if y is not None:
            params["y"] = y
        return self.send_command("create_grid", params)
    
    def get_elements(self, category: str) -> dict:
        """Get all elements of a category."""
        return self.send_command("get_elements_by_category", {
            "category": category
        })
    
    def get_family_types(self, category: str = None) -> dict:
        """Get available family types."""
        params = {}
        if category:
            params["category"] = category
        return self.send_command("get_family_types", params)
    
    def load_family(self, file_path: str) -> dict:
        """Load an RFA family file."""
        return self.send_command("load_family_tool", {
            "file_path": file_path
        })
    
    def create_elevation(self, name: str, x: float, y: float, 
                         direction: str = "North") -> dict:
        """Create an elevation view."""
        return self.send_command("create_view", {
            "view_type": "Elevation",
            "name": name,
            "x": x, "y": y,
            "direction": direction
        })
    
    def create_section(self, name: str, 
                       start_x: float, start_y: float,
                       end_x: float, end_y: float) -> dict:
        """Create a section view."""
        return self.send_command("create_view", {
            "view_type": "Section",
            "name": name,
            "start_x": start_x, "start_y": start_y,
            "end_x": end_x, "end_y": end_y
        })
    
    def send_code(self, code: str) -> dict:
        """Send raw C# code (fallback for complex operations)."""
        return self.send_command("send_code_to_revit", {"code": code})
    
    def get_project_info(self) -> dict:
        """Get project information."""
        return self.send_command("get_project_info")
    
    def set_active_view(self, view_type: str) -> dict:
        """Set the active view."""
        return self.send_command("set_active_view", {"view_type": view_type})