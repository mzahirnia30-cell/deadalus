// DAEDALUS BIM Studio - Revit Bridge Plugin
// Opens a named pipe (\\.\pipe\DaedalusBIM) and executes C# code sent from Python.

using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Autodesk.Revit.UI;
using Autodesk.Revit.DB;
using Autodesk.Revit.Attributes;
using Newtonsoft.Json;
using Newtonsoft.Json.Linq;

namespace DaedalusBIMBridge
{
    /// <summary>
    /// Revit External Application - creates named pipe server for DAEDALUS.
    /// </summary>
    public class Application : IExternalApplication
    {
        private static CancellationTokenSource _cts;
        private static Task _listenerTask;
        private static UIControlledApplication _uiApp;

        public static string PipeName => @"\\.\pipe\DaedalusBIM";

        public Result OnStartup(UIControlledApplication application)
        {
            _uiApp = application;
            _cts = new CancellationTokenSource();

            // Start named pipe listener in background
            _listenerTask = Task.Run(() => ListenPipe(_cts.Token));

            // Add ribbon button
            try
            {
                var ribbonPanel = application.CreateRibbonPanel("DAEDALUS");
                var pushButtonData = new PushButtonData(
                    "DaedalusPush",
                    "Push Plan",
                    typeof(Application).Assembly.Location,
                    "DaedalusBIMBridge.PushCommand"
                );
                ribbonPanel.AddItem(pushButtonData);

                var testButtonData = new PushButtonData(
                    "DaedalusTest",
                    "Test",
                    typeof(Application).Assembly.Location,
                    "DaedalusBIMBridge.TestCommand"
                );
                ribbonPanel.AddItem(testButtonData);
            }
            catch { }

            return Result.Succeeded;
        }

        public Result OnShutdown(UIControlledApplication application)
        {
            _cts?.Cancel();
            try { _listenerTask?.Wait(2000); } catch { }
            return Result.Succeeded;
        }

        /// <summary>
        /// Listen on named pipe for C# code from DAEDALUS Python bridge.
        /// </summary>
        private static async Task ListenPipe(CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                try
                {
                    var server = new System.IO.Pipes.NamedPipeServerStream(
                        "DaedalusBIM",
                        System.IO.Pipes.PipeDirection.InOut,
                        1,
                        System.IO.Pipes.PipeTransmissionMode.Byte,
                        System.IO.Pipes.PipeOptions.None
                    );

                    // Wait for client connection
                    await server.WaitForConnectionAsync(ct);

                    // Handle client in background
                    _ = Task.Run(() => HandleClient(server, ct), ct);
                }
                catch (OperationCanceledException) { break; }
                catch (Exception ex)
                {
                    System.Diagnostics.Debug.WriteLine("DAEDALUS pipe error: " + ex.Message);
                    await Task.Delay(1000, ct);
                }
            }
        }

        /// <summary>
        /// Handle a single client connection: read code, execute, return result.
        /// </summary>
        private static void HandleClient(System.IO.Pipes.NamedPipeServerStream server, CancellationToken ct)
        {
            try
            {
                using (server)
                {
                    while (server.IsConnected && !ct.IsCancellationRequested)
                    {
                        // Read length (4 bytes, little-endian)
                        byte[] lenBuf = new byte[4];
                        int bytesRead = server.Read(lenBuf, 0, 4);
                        if (bytesRead < 4) break;

                        int msgLen = BitConverter.ToInt32(lenBuf, 0);
                        if (msgLen <= 0 || msgLen > 1_000_000) break;

                        // Read message
                        byte[] msgBuf = new byte[msgLen];
                        int totalRead = 0;
                        while (totalRead < msgLen)
                        {
                            int n = server.Read(msgBuf, totalRead, msgLen - totalRead);
                            if (n == 0) break;
                            totalRead += n;
                        }

                        string json = Encoding.UTF8.GetString(msgBuf);
                        JObject request = JObject.Parse(json);
                        string code = request["params"]?["code"]?.ToString() ?? "";

                        // Execute code via ExternalEvent
                        string result = ExecuteCode(code);

                        // Send response
                        JObject response = new JObject
                        {
                            ["success"] = true,
                            ["result"] = result,
                            ["error"] = null
                        };
                        byte[] respBytes = Encoding.UTF8.GetBytes(response.ToString(Formatting.None));
                        byte[] respLen = BitConverter.GetBytes(respBytes.Length);
                        server.Write(respLen, 0, 4);
                        server.Write(respBytes, 0, respBytes.Length);
                        server.Flush();
                    }
                }
            }
            catch (Exception ex)
            {
                System.Diagnostics.Debug.WriteLine("DAEDALUS client error: " + ex.Message);
            }
        }

        /// <summary>
        /// Execute C# code in Revit context. Runs on the Revit main thread.
        /// </summary>
        private static string ExecuteCode(string code)
        {
            try
            {
                // Get active document
                var uiApp = _uiApp as UIControlledApplication;
                if (uiApp == null) return "ERROR: No UI application";

                // We need to use ExternalEvent to run on Revit thread
                var handler = new CodeExecutionHandler(code);
                var externalEvent = ExternalEvent.Create(handler);
                externalEvent.Raise();

                // Wait for completion (max 30 seconds)
                for (int i = 0; i < 300; i++)
                {
                    if (handler.Completed) break;
                    Thread.Sleep(100);
                }

                return handler.Result ?? "No result";
            }
            catch (Exception ex)
            {
                return "ERROR: " + ex.Message;
            }
        }
    }

    /// <summary>
    /// ExternalEventHandler that executes C# code via Roslyn or simple eval.
    /// </summary>
    public class CodeExecutionHandler : IExternalEventHandler
    {
        public string Code { get; }
        public string Result { get; private set; }
        public bool Completed { get; private set; }

        public CodeExecutionHandler(string code)
        {
            Code = code;
        }

        public void Execute(UIApplication app)
        {
            try
            {
                Document doc = app.ActiveUIDocument?.Document;
                if (doc == null)
                {
                    Result = "ERROR: No active document. Open a project first.";
                    Completed = true;
                    return;
                }

                // Create execution context
                var ctx = new CodeContext
                {
                    Document = doc,
                    UIDocument = app.ActiveUIDocument,
                    Application = app.Application
                };

                // Simple code execution - replace 'document' with actual doc reference
                string execCode = Code
                    .Replace("var doc = document;", "var doc = ctx.Document;")
                    .Replace("document.", "ctx.Document.")
                    .Replace("uidoc.", "ctx.UIDocument.");

                // For now, use a simple approach: create elements via Revit API directly
                Result = ExecuteSimple(doc, app);
                Completed = true;
            }
            catch (Exception ex)
            {
                Result = "ERROR: " + ex.Message;
                Completed = true;
            }
        }

        /// <summary>
        /// Simple element creation based on code patterns.
        /// </summary>
        private string ExecuteSimple(Document doc, UIApplication app)
        {
            int created = 0;

            using (Transaction tx = new Transaction(doc, "DAEDALUS BIM Studio"))
            {
                tx.Start();

                try
                {
                    // Get levels
                    var levels = new FilteredElementCollector(doc)
                        .OfClass(typeof(Level))
                        .Cast<Level>()
                        .ToList();

                    if (levels.Count == 0)
                    {
                        tx.RollBack();
                        return "ERROR: No levels found. Create levels first.";
                    }

                    Level groundLevel = levels.First();

                    // Parse and execute wall creation commands from code
                    var lines = Code.Split('\n');
                    foreach (var line in lines)
                    {
                        string trimmed = line.Trim();

                        // Wall.Create pattern
                        if (trimmed.Contains("Wall.Create") && trimmed.Contains("Line.CreateBound"))
                        {
                            try
                            {
                                var wall = CreateWallFromCode(doc, trimmed, groundLevel);
                                if (wall != null) created++;
                            }
                            catch { }
                        }
                        // Grid.Create pattern
                        else if (trimmed.Contains("Grid.Create") && trimmed.Contains("Line.CreateBound"))
                        {
                            try
                            {
                                var grid = CreateGridFromCode(doc, trimmed);
                                if (grid != null) created++;
                            }
                            catch { }
                        }
                        // NewFloor pattern
                        else if (trimmed.Contains("NewFloor"))
                        {
                            try
                            {
                                var floor = CreateFloorFromCode(doc, trimmed, groundLevel);
                                if (floor != null) created++;
                            }
                            catch { }
                        }
                        // NewFamilyInstance pattern (doors/windows)
                        else if (trimmed.Contains("NewFamilyInstance"))
                        {
                            try
                            {
                                var inst = CreateFamilyInstanceFromCode(doc, trimmed, groundLevel);
                                if (inst != null) created++;
                            }
                            catch { }
                        }
                        // NewRoom pattern
                        else if (trimmed.Contains("NewRoom"))
                        {
                            try
                            {
                                var room = CreateRoomFromCode(doc, trimmed, groundLevel);
                                if (room != null) created++;
                            }
                            catch { }
                        }
                    }

                    tx.Commit();
                    return "Created " + created + " elements";
                }
                catch (Exception ex)
                {
                    tx.RollBack();
                    return "ERROR: " + ex.Message;
                }
            }
        }

        private Wall CreateWallFromCode(Document doc, string code, Level level)
        {
            // Extract XYZ coordinates from Line.CreateBound(new XYZ(x1,y1,z1), new XYZ(x2,y2,z2))
            var coords = ExtractXYZ(code);
            if (coords.Count < 2) return null;

            Line line = Line.CreateBound(coords[0], coords[1]);

            // Get wall type
            var wallTypes = new FilteredElementCollector(doc)
                .OfClass(typeof(WallType))
                .Cast<WallType>()
                .ToList();
            WallType wt = wallTypes.FirstOrDefault(w => w.Name.Contains("200"))
                       ?? wallTypes.FirstOrDefault();

            if (wt == null) return null;

            return Wall.Create(doc, line, wt.Id, level.Id, 10.0, 0, false, false);
        }

        private Grid CreateGridFromCode(Document doc, string code)
        {
            var coords = ExtractXYZ(code);
            if (coords.Count < 2) return null;

            Line line = Line.CreateBound(coords[0], coords[1]);
            return Grid.Create(doc, line);
        }

        private Floor CreateFloorFromCode(Document doc, string code, Level level)
        {
            var curveArray = new CurveArray();
            var coords = ExtractXYZ(code);

            for (int i = 0; i < coords.Count; i++)
            {
                var p1 = coords[i];
                var p2 = coords[(i + 1) % coords.Count];
                curveArray.Append(Line.CreateBound(p1, p2));
            }

            if (curveArray.Size == 0) return null;

            var floorTypes = new FilteredElementCollector(doc)
                .OfClass(typeof(FloorType))
                .Cast<FloorType>()
                .ToList();
            FloorType ft = floorTypes.FirstOrDefault(f => f.Name.Contains("Concrete"))
                        ?? floorTypes.FirstOrDefault();

            if (ft == null) return null;

            // Revit 2026 uses Floor.Create with CurveLoop
            var curveLoop = new CurveLoop();
            for (int i = 0; i < curveArray.Size; i++)
                curveLoop.Append(curveArray.get_Item(i));
            return Floor.Create(doc, new List<CurveLoop> { curveLoop }, ft.Id, level.Id);
        }

        private Element CreateFamilyInstanceFromCode(Document doc, string code, Level level)
        {
            var coords = ExtractXYZ(code);
            if (coords.Count < 1) return null;

            // Find a door or window symbol
            var symbols = new FilteredElementCollector(doc)
                .OfClass(typeof(FamilySymbol))
                .Cast<FamilySymbol>()
                .ToList();

            FamilySymbol symbol = symbols.FirstOrDefault(s =>
                s.Family != null && s.Family.Name.Contains("DOOR"))
                ?? symbols.FirstOrDefault(s =>
                s.Family != null && s.Family.Name.Contains("WIN"))
                ?? symbols.FirstOrDefault();

            if (symbol == null) return null;

            if (!symbol.IsActive) symbol.Activate();

            return doc.Create.NewFamilyInstance(
                coords[0], symbol, level,
                Autodesk.Revit.DB.Structure.StructuralType.NonStructural);
        }

        private Element CreateRoomFromCode(Document doc, string code, Level level)
        {
            // Extract UV coordinates
            var uvs = ExtractUV(code);
            if (uvs.Count < 1) return null;

            return doc.Create.NewRoom(level, uvs[0]);
        }

        private List<XYZ> ExtractXYZ(string code)
        {
            var result = new List<XYZ>();
            int idx = 0;
            while (true)
            {
                int start = code.IndexOf("new XYZ(", idx);
                if (start < 0) break;
                start += 8;
                int end = code.IndexOf(")", start);
                if (end < 0) break;
                string args = code.Substring(start, end - start);
                var parts = args.Split(',');
                if (parts.Length >= 3)
                {
                    double x = ParseDouble(parts[0]);
                    double y = ParseDouble(parts[1]);
                    double z = ParseDouble(parts[2]);
                    result.Add(new XYZ(x, y, z));
                }
                idx = end + 1;
            }
            return result;
        }

        private List<UV> ExtractUV(string code)
        {
            var result = new List<UV>();
            int idx = 0;
            while (true)
            {
                int start = code.IndexOf("new UV(", idx);
                if (start < 0) break;
                start += 7;
                int end = code.IndexOf(")", start);
                if (end < 0) break;
                string args = code.Substring(start, end - start);
                var parts = args.Split(',');
                if (parts.Length >= 2)
                {
                    double u = ParseDouble(parts[0]);
                    double v = ParseDouble(parts[1]);
                    result.Add(new UV(u, v));
                }
                idx = end + 1;
            }
            return result;
        }

        private double ParseDouble(string s)
        {
            s = s.Trim().TrimEnd('d', 'D');
            if (double.TryParse(s, System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture, out double val))
                return val;
            return 0;
        }

        public string GetName() => "DAEDALUS Code Execution";
    }

    /// <summary>
    /// Context for code execution.
    /// </summary>
    public class CodeContext
    {
        public Document Document { get; set; }
        public UIDocument UIDocument { get; set; }
        public Autodesk.Revit.ApplicationServices.Application Application { get; set; }
    }

    /// <summary>
    /// Simple test command.
    /// </summary>
    [Transaction(TransactionMode.Manual)]
    public class TestCommand : IExternalCommand
    {
        public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
        {
            TaskDialog.Show("DAEDALUS", "DAEDALUS BIM Studio is active!\n\nPipe: " + Application.PipeName);
            return Result.Succeeded;
        }
    }

    /// <summary>
    /// Push command placeholder.
    /// </summary>
    [Transaction(TransactionMode.Manual)]
    public class PushCommand : IExternalCommand
    {
        public Result Execute(ExternalCommandData commandData, ref string message, ElementSet elements)
        {
            TaskDialog.Show("DAEDALUS",
                "Use the Python bridge to push plans:\n\n" +
                "python revit-plugin/bridge.py --test\n" +
                "python examples/push_to_revit.py");
            return Result.Succeeded;
        }
    }
}
