from core.observability.history import DecisionRecordLog, ValidationHistory


def test_validation_history_orders_records() -> None:
    history = ValidationHistory()
    history.append(subject="plan-1", stage="structural", ok=True, issue_count=0)
    history.append(subject="plan-1", stage="semantic", ok=False, issue_count=2)
    history.append(subject="plan-2", stage="structural", ok=True, issue_count=0)

    records = history.records()
    assert [r.seq for r in records] == [0, 1, 2]
    assert [r.stage for r in history.for_subject("plan-1")] == ["structural", "semantic"]


def test_validation_record_detail_is_immutable_snapshot() -> None:
    history = ValidationHistory()
    detail = {"codes": ["cycle"]}
    record = history.append(
        subject="plan-1", stage="semantic", ok=False, issue_count=1, detail=detail
    )
    detail["codes"] = ["mutated"]
    assert record.detail["codes"] == ["cycle"]


def test_decision_log_appends_and_snapshots() -> None:
    log = DecisionRecordLog()
    decision = {"decision": "use adapters", "confidence": 80}
    seq = log.append(decision)
    decision["confidence"] = 0
    assert seq == 0
    assert log.decisions()[0]["confidence"] == 80
