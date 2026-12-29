import copy
from pathlib import Path
import sys
import unittest
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "app/src/main/assets/legacy/backend"))
from journey_rules import evaluate, preview, budget

class Rules(unittest.TestCase):
    def plan(self):
        return {"budget": 600, "startAt": "2027-01-02T09:00", "returnDeadline": "2027-01-02T20:00",
                "returnDeparture": "2027-01-02T15:00", "returnArrival": "2027-01-02T16:00", "returnTravelMinutes": 30, "returnBufferMinutes":15,
                "costs": {"rail": 100, "lodging": 0, "local": 30, "tickets": 50, "food": 100},
                "stops": [{"id": "a", "name": "老街", "minutes": 60, "travelMinutes": 0},
                          {"id": "b", "name": "展览", "minutes": 60, "travelMinutes": 30, "reserved": True, "startAt": "2027-01-02T11:00"}]}
    def test_known_plan(self):
        result = evaluate(self.plan())
        self.assertTrue(result["fullyVerified"])
        self.assertEqual(result["costs"]["known"], 280)
    def test_unknown_transport_never_zero(self):
        p = self.plan(); del p["stops"][0]["travelMinutes"]
        r = evaluate(p)
        self.assertFalse(r["fullyVerified"])
        self.assertIsNone(r["stops"][0]["computedStart"])
    def test_strict_budget(self):
        p = self.plan(); p["costs"]["rail"] = 650
        self.assertFalse(evaluate(p)["canFinalize"])
    def test_relaxed_budget_needs_explicit_ceiling(self):
        p = self.plan(); p["allowBudgetIncrease"] = True
        self.assertRaises(ValueError, evaluate, p)
        p["budgetMaximum"] = 1000; p["costs"]["rail"] = 650
        self.assertTrue(evaluate(p)["canFinalize"])
        self.assertTrue(evaluate(p)["costs"]["requiresRelaxation"])
    def test_return_arrival_is_hard(self):
        p = self.plan(); p["returnArrival"] = "2027-01-02T21:00"
        self.assertFalse(evaluate(p)["canFinalize"])
    def test_preview_does_not_change_plan_or_drop_reserved(self):
        p = self.plan(); original = copy.deepcopy(p)
        result = preview(p, {"id": "a", "minutes": 120})
        self.assertEqual(p, original)
        self.assertIn("b", [s["id"] for s in result["candidate"]["stops"]])
        self.assertFalse(result["after"]["canFinalize"])
    def test_optional_node_can_be_proposed_for_removal(self):
        p = self.plan(); p["stops"][1]["reserved"] = False
        result = preview(p, {"id": "a", "minutes": 120})
        self.assertEqual([s["id"] for s in result["dropped"]], ["b"])
        self.assertTrue(result["after"]["canFinalize"])
    def test_unknown_cost_not_free(self):
        p = self.plan(); del p["costs"]["lodging"]
        self.assertIn("lodging", budget(p)["missing"])
        self.assertFalse(evaluate(p)["fullyVerified"])
    def test_negative_or_nonfinite_amount_rejected(self):
        p = self.plan(); p["costs"]["food"] = float("nan")
        self.assertRaises(ValueError, evaluate, p)
    def test_duplicate_nodes_rejected(self):
        p = self.plan(); p["stops"][1]["id"] = "a"
        self.assertRaises(ValueError, evaluate, p)
    def test_new_day_never_inherits_previous_evening(self):
        p = self.plan(); p['stops'][1].update(day=2, startAt='')
        self.assertIsNone(evaluate(p)['stops'][1]['computedStart'])
        p['dayStarts'] = {'2': '2027-01-03T09:00'}
        self.assertEqual(evaluate(p)['stops'][1]['computedStart'], '2027-01-03T09:30')
    def test_day_order_must_be_chronological(self):
        p = self.plan(); p['stops'][0]['day'] = 2
        self.assertRaises(ValueError, evaluate, p)
    def test_return_transfer_and_wait_are_part_of_departure_check(self):
        p=self.plan();p['returnDeparture']='2027-01-02T12:30'
        self.assertTrue(any(c['kind']=='returnDeparture' for c in evaluate(p)['conflicts']))
    def test_missing_return_transfer_is_never_verified(self):
        p=self.plan();del p['returnTravelMinutes']
        self.assertFalse(evaluate(p)['fullyVerified'])
    def test_cost_range_above_ceiling_requires_attention(self):
        p=self.plan();p['costs']['food']={'min':100,'max':800}
        self.assertTrue(evaluate(p)['costs']['possibleConflict'])
        self.assertFalse(evaluate(p)['fullyVerified'])
if __name__ == "__main__":
    unittest.main()
