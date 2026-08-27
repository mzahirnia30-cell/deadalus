"""DAEDALUS BIM Studio - Revit MCP Connector"""
from __future__ import annotations
import socket
import json
import time
from ..models import FloorPlan, Wall, Door, Window, Level, Grid, Point

class RevitConnector:
    def __init__(self, host="127.0.0.1", port=8080):
        self.host = host
        self.port = port

    def _send(self, code, wait=15):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        s.settimeout(60)
        s.connect((self.host, self.port))
        msg = json.dumps({"jsonrpc":"2.0","id":"1","method":"send_code_to_revit","params":{"code":code}})
        s.sendall((msg + chr(10)).encode())
        time.sleep(wait)
        r = s.recv(65536).decode()
        s.close()
        d = json.loads(r)
        if "error" in d:
            return "ERR: " + d["error"].get("message","")[:500]
        return d.get("result",{}).get("result","?")

    def test(self):
        return self._send("return OK;")

    def create_walls(self, walls, level_elev=0):
        lines = []
        for w in walls:
            sx = w.start.x * 1000 / 304.8
            sy = w.start.y * 1000 / 304.8
            ex = w.end.x * 1000 / 304.8
            ey = w.end.y * 1000 / 304.8
            z = level_elev / 304.8
            line = "Wall.Create(document, Line.CreateBound(XYZ(" + str(round(sx,4)) + "," + str(round(sy,4)) + "," + str(round(z,4)) + "), XYZ(" + str(round(ex,4)) + "," + str(round(ey,4)) + "," + str(round(z,4)) + ")), document.GetElement(Levels[0].Id).Id, false)"
            lines.append(line)
        return self._send(chr(10).join(lines))

    def push_plan(self, plan: FloorPlan):
        results = []
        if plan.walls:
            r = self.create_walls(plan.walls)
            results.append(("walls", r))
        if plan.grids:
            code = ""
            for g in plan.grids:
                sx = g.start.x * 1000 / 304.8
                sy = g.start.y * 1000 / 304.8
                ex = g.end.x * 1000 / 304.8
                ey = g.end.y * 1000 / 304.8
                line = "Grid.Create(document, Line.CreateBound(XYZ(" + str(round(sx,4)) + "," + str(round(sy,4)) + ",0), XYZ(" + str(round(ex,4)) + "," + str(round(ey,4)) + ",0)))"
                code += line + chr(10)
            r = self._send(code)
            results.append(("grids", r))
        return results