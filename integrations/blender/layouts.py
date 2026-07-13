"""Declarative architectural layout composers → Blender action parameter lists.

Composes adapter ops into readable building layouts. Exterior perimeter defaults
to ``create_rect_wall_shell`` (EP-001 continuous shell) rather than four
edge-butt ``create_cube`` walls. Interior walls use ``create_wall_partition``
with end overlap. Does **not** use ``create_housing_complex`` (unit cube spam).

Blender default cube is size 2 (half-extent 1). ``scale`` on ``create_cube`` is
therefore half-size in world units; full size = 2 × scale. Shell/partition ops
use full meters (x0..x1 / y0..y1 / z0..z1).
"""

from __future__ import annotations

from typing import Any

ActionStep = tuple[str, dict[str, Any]]


def _cube(name: str, location: list[float], scale: list[float]) -> ActionStep:
    return ("create_cube", {"name": name, "location": location, "scale": scale})


def _shell(
    name: str,
    *,
    x0: float,
    x1: float,
    y0: float,
    y1: float,
    z0: float,
    z1: float,
    thickness: float,
) -> ActionStep:
    return (
        "create_rect_wall_shell",
        {
            "name": name,
            "x0": x0,
            "x1": x1,
            "y0": y0,
            "y1": y1,
            "z0": z0,
            "z1": z1,
            "thickness": thickness,
        },
    )


def _partition(
    name: str,
    *,
    x0: float,
    y0: float,
    x1: float,
    y1: float,
    thickness: float,
    z0: float,
    z1: float,
    end_overlap: float = 0.05,
) -> ActionStep:
    return (
        "create_wall_partition",
        {
            "name": name,
            "x0": x0,
            "y0": y0,
            "x1": x1,
            "y1": y1,
            "thickness": thickness,
            "z0": z0,
            "z1": z1,
            "end_overlap": end_overlap,
        },
    )


def _carve(target: str, opening_id: str, location: list[float], scale: list[float]) -> ActionStep:
    return (
        "carve_opening",
        {
            "target": target,
            "opening_id": opening_id,
            "location": location,
            "scale": scale,
        },
    )


def _mat(target: str, material: str, color: list[float]) -> ActionStep:
    return (
        "assign_material",
        {"target": target, "material": material, "color": color},
    )


# Shared simple palette (linear RGB for Principled Base Color).
MAT_FLOOR = ("MatFloor", [0.55, 0.50, 0.42])
MAT_ROOM = ("MatRoomFloor", [0.72, 0.68, 0.58])
MAT_WALL = ("MatWall", [0.88, 0.86, 0.82])
MAT_ROOF = ("MatRoof", [0.35, 0.22, 0.18])
MAT_DOOR = ("MatDoor", [0.40, 0.25, 0.15])
MAT_WINDOW = ("MatWindow", [0.55, 0.75, 0.90])
MAT_CIRC = ("MatCirculation", [0.60, 0.60, 0.62])


def precise_villa_steps(
    *,
    blend_path: str,
    use_wall_shell: bool = True,
) -> tuple[list[ActionStep], list[str]]:
    """Single-family villa: one slab, continuous exterior shell, openings, roof.

    Hygiene (2026-07-13): do **not** stack thin ``FloorLiving``/room plates on the
    structural slab (z-fighting / "extra volumes"). Rooms are defined by partitions;
    named room Empties belong in plan-driven experiments, not duplicate meshes.

    Plan (meters, X right / Y north)::

        X: -6 .. 6    Y: -5 .. 5    exterior thickness 0.2 m

        +------------------+------------------+
        | Bedroom          | Bath             |  Y 1..5
        +------------------+------------------+  interior EW at Y=1
        | Living           | Kitchen          |  Y -5..1
        +------------------+------------------+
          X -6..1            X 1..6
          interior NS at X=1

    Set ``use_wall_shell=False`` only for legacy cube-perimeter unit fixtures.
    """
    steps: list[ActionStep] = [("reset_scene", {})]
    z0, z1 = 0.2, 3.0
    t_ext, t_int = 0.2, 0.2

    # One structural slab only (no room-floor overlays).
    steps.append(_cube("SlabFloor", [0.0, 0.0, 0.1], [6.0, 5.0, 0.1]))

    if use_wall_shell:
        steps.append(
            _shell(
                "WallShell",
                x0=-6.0,
                x1=6.0,
                y0=-5.0,
                y1=5.0,
                z0=z0,
                z1=z1,
                thickness=t_ext,
            )
        )
        steps.append(
            _partition(
                "WallIntNS",
                x0=1.0,
                y0=-5.0,
                x1=1.0,
                y1=5.0,
                thickness=t_int,
                z0=z0,
                z1=z1,
                end_overlap=0.05,
            )
        )
        steps.append(
            _partition(
                "WallIntEW",
                x0=-6.0,
                y0=1.0,
                x1=6.0,
                y1=1.0,
                thickness=t_int,
                z0=z0,
                z1=z1,
                end_overlap=0.05,
            )
        )
        exterior_target = "WallShell"
        wall_mat_targets = ("WallShell", "WallIntNS", "WallIntEW")
    else:
        # Legacy edge-butt cubes (tests / rollback only).
        steps.append(_cube("WallSouth", [0.0, -5.0, 1.5], [6.0, 0.1, 1.5]))
        steps.append(_cube("WallNorth", [0.0, 5.0, 1.5], [6.0, 0.1, 1.5]))
        steps.append(_cube("WallWest", [-6.0, 0.0, 1.5], [0.1, 5.0, 1.5]))
        steps.append(_cube("WallEast", [6.0, 0.0, 1.5], [0.1, 5.0, 1.5]))
        steps.append(_cube("WallIntNS", [1.0, 0.0, 1.5], [0.1, 5.0, 1.5]))
        steps.append(_cube("WallIntEW", [0.0, 1.0, 1.5], [6.0, 0.1, 1.5]))
        exterior_target = "WallSouth"
        wall_mat_targets = (
            "WallSouth",
            "WallNorth",
            "WallWest",
            "WallEast",
            "WallIntNS",
            "WallIntEW",
        )

    steps.append(_cube("Roof", [0.0, 0.0, 3.2], [6.2, 5.2, 0.15]))

    # Door leaf meshes (in openings).
    steps.append(_cube("DoorEntry", [0.0, -5.05, 1.05], [0.45, 0.05, 1.0]))
    steps.append(_cube("DoorLivingKitchen", [1.05, -2.0, 1.05], [0.05, 0.4, 1.0]))
    steps.append(_cube("DoorLivingBedroom", [-2.5, 1.05, 1.05], [0.4, 0.05, 1.0]))
    steps.append(_cube("DoorBedroomBath", [1.05, 3.0, 1.05], [0.05, 0.35, 1.0]))

    # Window glazing panels.
    steps.append(_cube("WindowLivingSouth", [-3.0, -5.05, 1.6], [0.7, 0.04, 0.55]))
    steps.append(_cube("WindowKitchenEast", [6.05, -2.0, 1.6], [0.04, 0.6, 0.55]))
    steps.append(_cube("WindowBedroomNorth", [-2.5, 5.05, 1.6], [0.7, 0.04, 0.55]))
    steps.append(_cube("WindowBathEast", [6.05, 3.0, 1.5], [0.04, 0.45, 0.45]))

    # Boolean openings — exterior carves hit shell (or legacy WallSouth/East/North).
    if use_wall_shell:
        steps.append(_carve("WallShell", "OpeningEntry", [0.0, -5.0, 1.05], [0.5, 0.25, 1.05]))
        steps.append(
            _carve("WallShell", "OpeningLivingWindow", [-3.0, -5.0, 1.6], [0.75, 0.25, 0.6])
        )
        steps.append(
            _carve("WallShell", "OpeningKitchenWindow", [6.0, -2.0, 1.6], [0.25, 0.65, 0.6])
        )
        steps.append(
            _carve("WallShell", "OpeningBedroomWindow", [-2.5, 5.0, 1.6], [0.75, 0.25, 0.6])
        )
        steps.append(_carve("WallShell", "OpeningBathWindow", [6.0, 3.0, 1.5], [0.25, 0.5, 0.5]))
    else:
        steps.append(_carve("WallSouth", "OpeningEntry", [0.0, -5.0, 1.05], [0.5, 0.25, 1.05]))
        steps.append(
            _carve("WallSouth", "OpeningLivingWindow", [-3.0, -5.0, 1.6], [0.75, 0.25, 0.6])
        )
        steps.append(
            _carve("WallEast", "OpeningKitchenWindow", [6.0, -2.0, 1.6], [0.25, 0.65, 0.6])
        )
        steps.append(
            _carve("WallNorth", "OpeningBedroomWindow", [-2.5, 5.0, 1.6], [0.75, 0.25, 0.6])
        )
        steps.append(_carve("WallEast", "OpeningBathWindow", [6.0, 3.0, 1.5], [0.25, 0.5, 0.5]))
    _ = exterior_target  # documented for callers reading this composer
    steps.append(_carve("WallIntNS", "OpeningLivingKitchen", [1.0, -2.0, 1.05], [0.25, 0.45, 1.05]))
    steps.append(_carve("WallIntEW", "OpeningLivingBedroom", [-2.5, 1.0, 1.05], [0.45, 0.25, 1.05]))
    steps.append(_carve("WallIntNS", "OpeningBedroomBath", [1.0, 3.0, 1.05], [0.25, 0.4, 1.05]))

    # Materials.
    steps.append(_mat("SlabFloor", *MAT_FLOOR))
    for name in wall_mat_targets:
        steps.append(_mat(name, *MAT_WALL))
    steps.append(_mat("Roof", *MAT_ROOF))
    for name in (
        "DoorEntry",
        "DoorLivingKitchen",
        "DoorLivingBedroom",
        "DoorBedroomBath",
    ):
        steps.append(_mat(name, *MAT_DOOR))
    for name in (
        "WindowLivingSouth",
        "WindowKitchenEast",
        "WindowBedroomNorth",
        "WindowBathEast",
    ):
        steps.append(_mat(name, *MAT_WINDOW))

    steps.append(("save", {"path": blend_path}))

    if use_wall_shell:
        required = [
            "SlabFloor",
            "WallShell",
            "WallIntNS",
            "WallIntEW",
            "Roof",
            "DoorEntry",
            "DoorLivingKitchen",
            "DoorLivingBedroom",
            "DoorBedroomBath",
            "WindowLivingSouth",
            "WindowKitchenEast",
            "WindowBedroomNorth",
            "WindowBathEast",
            "OpeningEntry",
            "OpeningLivingWindow",
            "OpeningKitchenWindow",
            "OpeningBedroomWindow",
            "OpeningBathWindow",
            "OpeningLivingKitchen",
            "OpeningLivingBedroom",
            "OpeningBedroomBath",
        ]
    else:
        required = [
            "SlabFloor",
            "WallSouth",
            "WallNorth",
            "WallWest",
            "WallEast",
            "WallIntNS",
            "WallIntEW",
            "Roof",
            "DoorEntry",
            "DoorLivingKitchen",
            "DoorLivingBedroom",
            "DoorBedroomBath",
            "WindowLivingSouth",
            "WindowKitchenEast",
            "WindowBedroomNorth",
            "WindowBathEast",
            "OpeningEntry",
            "OpeningLivingWindow",
            "OpeningKitchenWindow",
            "OpeningBedroomWindow",
            "OpeningBathWindow",
            "OpeningLivingKitchen",
            "OpeningLivingBedroom",
            "OpeningBedroomBath",
        ]
    return steps, required


def low_rise_duplex_steps(
    *,
    blend_path: str,
    use_wall_shell: bool = True,
) -> tuple[list[ActionStep], list[str]]:
    """Two stacked units + shared corridor/stair — precise, not housing-complex spam.

    Footprint X -5..5, Y -4..4. Ground: UnitA left, UnitB right, corridor strip
    at Y=0. Stair mass on corridor. Level 2 mirrors UnitA/UnitB.
    """
    steps: list[ActionStep] = [("reset_scene", {})]
    # One slab per level — no Unit*_Floor / CorridorFloor overlays (extra-volume hygiene).
    steps.append(_cube("GroundSlab", [0.0, 0.0, 0.1], [5.5, 4.5, 0.1]))

    if use_wall_shell:
        steps.append(
            _shell(
                "L0_WallShell",
                x0=-5.0,
                x1=5.0,
                y0=-4.0,
                y1=4.0,
                z0=0.2,
                z1=3.0,
                thickness=0.2,
            )
        )
        steps.append(
            _partition(
                "L0_PartyWall",
                x0=0.0,
                y0=-4.0,
                x1=0.0,
                y1=-0.1,
                thickness=0.2,
                z0=0.2,
                z1=3.0,
            )
        )
        steps.append(
            _partition(
                "L0_CorridorSouth",
                x0=-5.0,
                y0=-0.2,
                x1=5.0,
                y1=-0.2,
                thickness=0.2,
                z0=0.2,
                z1=3.0,
            )
        )
    else:
        steps.append(_cube("L0_WallSouth", [0.0, -4.0, 1.5], [5.0, 0.1, 1.5]))
        steps.append(_cube("L0_WallNorth", [0.0, 4.0, 1.5], [5.0, 0.1, 1.5]))
        steps.append(_cube("L0_WallWest", [-5.0, 0.0, 1.5], [0.1, 4.0, 1.5]))
        steps.append(_cube("L0_WallEast", [5.0, 0.0, 1.5], [0.1, 4.0, 1.5]))
        steps.append(_cube("L0_PartyWall", [0.0, -2.0, 1.5], [0.1, 1.9, 1.5]))
        steps.append(_cube("L0_CorridorSouth", [0.0, -0.2, 1.5], [5.0, 0.1, 1.5]))

    # Shared stair (simple flight mass in corridor).
    steps.append(_cube("StairFlight", [0.0, 1.2, 1.5], [0.6, 0.9, 1.5]))

    # L1 plate + walls (no unit floor overlays).
    steps.append(_cube("L1_FloorPlate", [0.0, 0.0, 3.1], [5.2, 4.2, 0.1]))
    if use_wall_shell:
        steps.append(
            _shell(
                "L1_WallShell",
                x0=-5.0,
                x1=5.0,
                y0=-4.0,
                y1=4.0,
                z0=3.2,
                z1=6.0,
                thickness=0.2,
            )
        )
        steps.append(
            _partition(
                "L1_PartyWall",
                x0=0.0,
                y0=-4.0,
                x1=0.0,
                y1=-0.1,
                thickness=0.2,
                z0=3.2,
                z1=6.0,
            )
        )
    else:
        steps.append(_cube("L1_WallSouth", [0.0, -4.0, 4.5], [5.0, 0.1, 1.5]))
        steps.append(_cube("L1_WallNorth", [0.0, 4.0, 4.5], [5.0, 0.1, 1.5]))
        steps.append(_cube("L1_WallWest", [-5.0, 0.0, 4.5], [0.1, 4.0, 1.5]))
        steps.append(_cube("L1_WallEast", [5.0, 0.0, 4.5], [0.1, 4.0, 1.5]))
        steps.append(_cube("L1_PartyWall", [0.0, -2.0, 4.5], [0.1, 1.9, 1.5]))

    steps.append(_cube("Roof", [0.0, 0.0, 6.2], [5.4, 4.4, 0.15]))

    # Doors into units from corridor + entry + windows.
    steps.append(_cube("DoorEntry", [0.0, -4.05, 1.05], [0.45, 0.05, 1.0]))
    steps.append(_cube("DoorUnitA_L0", [-3.0, -0.15, 1.05], [0.4, 0.05, 1.0]))
    steps.append(_cube("DoorUnitB_L0", [3.0, -0.15, 1.05], [0.4, 0.05, 1.0]))
    steps.append(_cube("DoorUnitA_L1", [-3.0, -0.15, 4.05], [0.4, 0.05, 1.0]))
    steps.append(_cube("DoorUnitB_L1", [3.0, -0.15, 4.05], [0.4, 0.05, 1.0]))
    steps.append(_cube("WindowUnitA_L0", [-5.05, -2.0, 1.6], [0.04, 0.55, 0.5]))
    steps.append(_cube("WindowUnitB_L0", [5.05, -2.0, 1.6], [0.04, 0.55, 0.5]))
    steps.append(_cube("WindowUnitA_L1", [-5.05, -2.0, 4.6], [0.04, 0.55, 0.5]))
    steps.append(_cube("WindowUnitB_L1", [5.05, -2.0, 4.6], [0.04, 0.55, 0.5]))

    if use_wall_shell:
        steps.append(_carve("L0_WallShell", "OpeningEntry", [0.0, -4.0, 1.05], [0.5, 0.25, 1.05]))
        steps.append(
            _carve("L0_CorridorSouth", "OpeningUnitA_L0", [-3.0, -0.2, 1.05], [0.45, 0.25, 1.05])
        )
        steps.append(
            _carve("L0_CorridorSouth", "OpeningUnitB_L0", [3.0, -0.2, 1.05], [0.45, 0.25, 1.05])
        )
        steps.append(
            _carve("L0_WallShell", "OpeningWinA_L0", [-5.0, -2.0, 1.6], [0.25, 0.6, 0.55])
        )
        steps.append(
            _carve("L0_WallShell", "OpeningWinB_L0", [5.0, -2.0, 1.6], [0.25, 0.6, 0.55])
        )
        steps.append(
            _carve("L1_WallShell", "OpeningWinA_L1", [-5.0, -2.0, 4.6], [0.25, 0.6, 0.55])
        )
        steps.append(
            _carve("L1_WallShell", "OpeningWinB_L1", [5.0, -2.0, 4.6], [0.25, 0.6, 0.55])
        )
        wall_mat_targets = (
            "L0_WallShell",
            "L0_PartyWall",
            "L0_CorridorSouth",
            "L1_WallShell",
            "L1_PartyWall",
        )
    else:
        steps.append(_carve("L0_WallSouth", "OpeningEntry", [0.0, -4.0, 1.05], [0.5, 0.25, 1.05]))
        steps.append(
            _carve("L0_CorridorSouth", "OpeningUnitA_L0", [-3.0, -0.2, 1.05], [0.45, 0.25, 1.05])
        )
        steps.append(
            _carve("L0_CorridorSouth", "OpeningUnitB_L0", [3.0, -0.2, 1.05], [0.45, 0.25, 1.05])
        )
        steps.append(_carve("L0_WallWest", "OpeningWinA_L0", [-5.0, -2.0, 1.6], [0.25, 0.6, 0.55]))
        steps.append(_carve("L0_WallEast", "OpeningWinB_L0", [5.0, -2.0, 1.6], [0.25, 0.6, 0.55]))
        steps.append(_carve("L1_WallWest", "OpeningWinA_L1", [-5.0, -2.0, 4.6], [0.25, 0.6, 0.55]))
        steps.append(_carve("L1_WallEast", "OpeningWinB_L1", [5.0, -2.0, 4.6], [0.25, 0.6, 0.55]))
        wall_mat_targets = (
            "L0_WallSouth",
            "L0_WallNorth",
            "L0_WallWest",
            "L0_WallEast",
            "L0_PartyWall",
            "L0_CorridorSouth",
            "L1_WallSouth",
            "L1_WallNorth",
            "L1_WallWest",
            "L1_WallEast",
            "L1_PartyWall",
        )

    for name in ("GroundSlab", "L1_FloorPlate"):
        steps.append(_mat(name, *MAT_FLOOR))
    steps.append(_mat("StairFlight", *MAT_CIRC))
    for name in wall_mat_targets:
        steps.append(_mat(name, *MAT_WALL))
    steps.append(_mat("Roof", *MAT_ROOF))
    for name in (
        "DoorEntry",
        "DoorUnitA_L0",
        "DoorUnitB_L0",
        "DoorUnitA_L1",
        "DoorUnitB_L1",
    ):
        steps.append(_mat(name, *MAT_DOOR))
    for name in (
        "WindowUnitA_L0",
        "WindowUnitB_L0",
        "WindowUnitA_L1",
        "WindowUnitB_L1",
    ):
        steps.append(_mat(name, *MAT_WINDOW))

    steps.append(("save", {"path": blend_path}))

    required = [
        "GroundSlab",
        "L1_FloorPlate",
        "StairFlight",
        "Roof",
        "DoorEntry",
        "DoorUnitA_L0",
        "DoorUnitB_L0",
        "OpeningEntry",
        "OpeningUnitA_L0",
        "OpeningUnitB_L0",
        "WindowUnitA_L0",
        "WindowUnitB_L0",
    ]
    if use_wall_shell:
        required.extend(["L0_WallShell", "L1_WallShell"])
    else:
        required.extend(["L0_WallSouth", "L1_WallSouth"])
    return steps, required
