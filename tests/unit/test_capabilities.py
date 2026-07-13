from planner.capabilities import Capability, CapabilityRegistry


def _cube() -> Capability:
    return Capability(
        "blender.scene",
        frozenset({"create_cube"}),
        version="1.2.0",
        risk_level="medium",
        validation_method="simulation",
    )


def test_phase1_positional_construction_still_works() -> None:
    cap = Capability("blender.scene", frozenset({"create_cube"}))
    assert cap.version == "0.1.0"
    assert cap.risk_level == "low"
    assert cap.validation_method == "schema"
    assert cap.input_contract.endswith("/action/0.1.0")


def test_registry_supports_and_lookup() -> None:
    registry = CapabilityRegistry([_cube()])
    assert registry.supports("blender.scene", "create_cube")
    assert not registry.supports("blender.scene", "explode")
    assert not registry.supports("unknown", "create_cube")
    assert registry.get("blender.scene") is not None


def test_capability_is_replaceable() -> None:
    registry = CapabilityRegistry([_cube()])
    replacement = Capability("blender.scene", frozenset({"create_cube", "create_sphere"}))
    registry.register(replacement)
    assert registry.supports("blender.scene", "create_sphere")
    assert len(registry.ids()) == 1


def test_discovery_by_action_type_is_deterministic() -> None:
    registry = CapabilityRegistry(
        [
            Capability("z.tool", frozenset({"render"})),
            Capability("a.tool", frozenset({"render"})),
        ]
    )
    found = registry.find_by_action("render")
    assert [cap.capability_id for cap in found] == ["a.tool", "z.tool"]
    assert registry.find_by_action("nonexistent") == ()


def test_risk_filtering() -> None:
    registry = CapabilityRegistry(
        [
            Capability("safe.tool", frozenset({"x"}), risk_level="low"),
            Capability("risky.tool", frozenset({"y"}), risk_level="high"),
        ]
    )
    risky = registry.riskier_than("medium")
    assert [cap.capability_id for cap in risky] == ["risky.tool"]
