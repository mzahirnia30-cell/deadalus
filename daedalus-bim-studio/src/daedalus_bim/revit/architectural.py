"""DAEDALUS BIM Studio - Architectural Commands.

High-level architectural operations that translate DESIGN INTENT
into Revit operations. Not boxes - Architecture.

Each method represents an architectural MOVE, not a geometric operation.
"""
from __future__ import annotations
from typing import Optional
from .bridge import RevitBridge


class ArchitecturalCommands:
    """High-level architectural operations for Revit."""
    
    def __init__(self, bridge: RevitBridge):
        self.bridge = bridge
    
    # SPATIAL MOVES
    
    def carve_courtyard(self, x, y, width, depth, level='Ground Floor', height=3.0):
        """Carve a courtyard void - BIG signature move."""
        walls = [
            self.bridge.create_wall(x, y, x+width, y, height, level),
            self.bridge.create_wall(x, y+depth, x+width, y+depth, height, level),
            self.bridge.create_wall(x, y, x, y+depth, height, level),
            self.bridge.create_wall(x+width, y, x+width, y+depth, height, level),
        ]
        floor = self.bridge.create_floor([[x,y],[x+width,y],[x+width,y+depth],[x,y+depth]], level)
        return {'type': 'courtyard', 'walls': walls, 'floor': floor, 'area': width*depth}
    
    def create_threshold(self, x, y, width, depth, level='Ground Floor', height=3.0, name='Entrance'):
        """Create threshold space - Hashti in Iranian architecture."""
        walls = [
            self.bridge.create_wall(x, y, x+width, y, height, level),
            self.bridge.create_wall(x+width, y, x+width, y+depth, height, level),
            self.bridge.create_wall(x+width, y+depth, x, y+depth, height, level),
            self.bridge.create_wall(x, y+depth, x, y, height, level),
        ]
        room = self.bridge.create_room(x+width/2, y+depth/2, name, level)
        return {'type': 'threshold', 'name': name, 'walls': walls, 'room': room}
    
    def create_light_slot(self, x, y, length, direction='East', level='Ground Floor'):
        """Narrow window slot - Tadao Ando signature."""
        if direction in ('East', 'West'):
            wall = self.bridge.create_wall(x, y, x, y+length, 3.0, level)
        else:
            wall = self.bridge.create_wall(x, y, x+length, y, 3.0, level)
        return {'type': 'light_slot', 'direction': direction, 'wall': wall}
    
    def create_water_feature(self, x, y, width, depth, level='Ground Floor'):
        """Reflecting pool - Barragan/Ando water element."""
        floor = self.bridge.create_floor([[x,y],[x+width,y],[x+width,y+depth],[x,y+depth]], level)
        room = self.bridge.create_room(x+width/2, y+depth/2, 'Water', level)
        return {'type': 'water_feature', 'floor': floor, 'room': room, 'area': width*depth}
    
    # ENVELOPE MOVES
    
    def create_curved_facade(self, points, height, level='Ground Floor'):
        """Curved facade from polyline - Zaha/BIG/Gehry."""
        walls = []
        for i in range(len(points)-1):
            w = self.bridge.create_wall(points[i][0], points[i][1], points[i+1][0], points[i+1][1], height, level)
            walls.append(w)
        return {'type': 'curved_facade', 'walls': walls, 'segments': len(points)-1}
    
    def create_brise_soleil(self, x, y, width, height, fin_count=8, fin_depth=0.4, level='Ground Floor'):
        """Sun breaker fins - Le Corbusier/Foster."""
        fins = []
        spacing = width / (fin_count + 1)
        for i in range(1, fin_count + 1):
            fx = x + i * spacing
            fin = self.bridge.create_wall(fx, y, fx, y+fin_depth, height, level)
            fins.append(fin)
        return {'type': 'brise_soleil', 'fins': fins, 'count': fin_count}
    
    # VIEW COMPOSITION
    
    def create_view_axis(self, name, sx, sy, ex, ey, view_type='Section'):
        """Key section/elevation - the building story."""
        if view_type == 'Section':
            result = self.bridge.create_section(name, sx, sy, ex, ey)
        else:
            result = self.bridge.create_elevation(name, sx, sy, 'North' if ey > sy else 'South')
        return {'type': 'view_axis', 'name': name, 'result': result}
    
    def create_framed_view(self, fx, fy, fw, fh, tx, ty, level='Ground Floor'):
        """Window framing specific view - architect eye."""
        wall = self.bridge.create_wall(fx, fy, fx+fw, fy, fh, level)
        return {'type': 'framed_view', 'wall': wall, 'target': {'x': tx, 'y': ty}}
