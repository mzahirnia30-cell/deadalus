from typing import Any

from core.graph.task_graph import analyze_tasks


def _task(task_id: str, deps: tuple[str, ...] = ()) -> dict[str, Any]:
    return {"id": task_id, "depends_on": list(deps)}


def test_linear_graph_orders_dependencies_first() -> None:
    analysis = analyze_tasks([_task("b", ("a",)), _task("a")])
    assert analysis.ok
    assert analysis.is_dag
    assert analysis.order == ("a", "b")


def test_duplicate_ids_detected() -> None:
    analysis = analyze_tasks([_task("a"), _task("a")])
    assert any(issue.code == "duplicate_task_id" for issue in analysis.issues)


def test_missing_dependency_detected() -> None:
    analysis = analyze_tasks([_task("a", ("ghost",))])
    assert any(issue.code == "missing_dependency" for issue in analysis.issues)


def test_cycle_detected_and_no_order() -> None:
    analysis = analyze_tasks([_task("a", ("b",)), _task("b", ("a",))])
    assert any(issue.code == "cycle" for issue in analysis.issues)
    assert not analysis.is_dag
    assert analysis.order == ()


def test_topological_order_is_deterministic() -> None:
    tasks = [_task("c", ("a",)), _task("b", ("a",)), _task("a"), _task("d", ("b", "c"))]
    first = analyze_tasks(tasks)
    second = analyze_tasks(tasks)
    assert first.order == second.order
    assert first.order[0] == "a"
    assert first.order[-1] == "d"


def test_missing_task_id_reported() -> None:
    analysis = analyze_tasks([{"depends_on": []}])
    assert any(issue.code == "missing_task_id" for issue in analysis.issues)
