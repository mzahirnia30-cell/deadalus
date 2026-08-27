"""DAEDALUS BIM Studio - Self-Heal Module Tests (pytest)."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'src'))
from daedalus_bim.models import *
from daedalus_bim.self_heal import SelfHealer, HealReport, HealAttempt
import pytest


def site10():
    return SiteBoundary([Point(0,10), Point(10,10), Point(10,0), Point(0,0)])

def sb():
    return {'n':1,'s':1,'w':1,'e':1}

@pytest.fixture
def healer():
    return SelfHealer()

def test_normal_solve(healer):
    report = healer.heal(site10(), sb(), [Level('G',0,1)],
        [RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, [])])
    assert report.healed
    assert report.total_attempts == 1
    assert report.successful_attempt.strategy == 'original'

def test_report_structure(healer):
    report = healer.heal(site10(), sb(), [Level('G',0,1)],
        [RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, [])])
    assert isinstance(report, HealReport)
    d = report.to_dict()
    assert isinstance(d, dict)
    assert 'healed' in d and 'total_attempts' in d

def test_log_report_format(healer):
    report = healer.heal(site10(), sb(), [Level('G',0,1)],
        [RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, [])])
    log = healer.log_report(report)
    assert 'SELF-HEAL REPORT' in log
    assert 'original' in log

def test_oversized_rooms_trigger_healing(healer):
    rooms = [RoomRequirement(f'R{i}', ZoneType.LIVING, 50, 60, 8, 8, PrivacyLevel.PUBLIC, [], True, []) for i in range(5)]
    report = healer.heal(site10(), sb(), [Level('G',0,1)], rooms)
    assert report.healed
    assert report.total_attempts >= 1

def test_heal_attempt_dataclass():
    att = HealAttempt(strategy='test', rooms_removed=['X'], success=True)
    assert att.strategy == 'test'
    assert att.rooms_removed == ['X']
    assert att.success

def test_custom_max_attempts():
    h2 = SelfHealer(max_attempts=2)
    assert h2.max_attempts == 2

def test_adjacencies_in_heal(healer):
    report = healer.heal(site10(), sb(), [Level('G',0,1)],
        [RoomRequirement('A', ZoneType.LIVING, 8, 12, 3, 3, PrivacyLevel.PUBLIC, [], True, []),
         RoomRequirement('B', ZoneType.DINING, 6, 8, 3, 3, PrivacyLevel.PUBLIC, [], True, [])],
        adjacencies=[('A','B','strong')])
    assert report.healed
    if report.final_plan:
        assert len(report.final_plan.rooms) == 2

def test_empty_rooms_list(healer):
    report = healer.heal(site10(), sb(), [Level('G',0,1)], [])
    assert report.healed
    assert len(report.final_plan.rooms) == 0 if report.final_plan else False

def test_heal_report_empty_state():
    r = HealReport(original_error='test err', total_attempts=0, successful_attempt=None)
    assert not r.healed
    d = r.to_dict()
    assert d['healed'] == False

def test_log_without_success(healer):
    r = HealReport(original_error='test err', total_attempts=0, successful_attempt=None)
    log = healer.log_report(r)
    assert 'Error: test err' in log
