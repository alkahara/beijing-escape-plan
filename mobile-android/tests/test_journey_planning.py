import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
from journey_planning import recommend

class Tools:
    STATIC_DISCLAIMER='historical'
    @staticmethod
    def query_trains(city):
        return {'plans':[{'available':True,'leg':'去程','price_cny':80 if city=='甲城' else 140},{'available':True,'leg':'返程','price_cny':80 if city=='甲城' else 140}]}

class Planning(unittest.TestCase):
    def setUp(self):
        self.catalog={'entries':[{'name':'甲城','tags':['古建']},{'name':'乙城','tags':['海边']}]}
        self.request={'startDate':'2027-01-02','endDate':'2027-01-03','budget':200}
    def test_unknowns_are_not_zero_cost_or_verified(self):
        result=recommend(self.request,self.catalog,Tools)
        self.assertEqual([r['city'] for r in result['items']],['甲城'])
        self.assertIn('food',result['items'][0]['unknownCosts']);self.assertFalse(result['items'][0]['timeVerified'])
        self.assertEqual(result['nearest'][0]['city'],'乙城')
    def test_explicit_relaxation_stays_after_original_budget(self):
        result=recommend({**self.request,'allowBudgetIncrease':True,'budgetMaximum':300,'tags':['海边']},self.catalog,Tools)
        self.assertEqual([r['city'] for r in result['items']],['甲城','乙城'])
        self.assertTrue(result['items'][1]['requiresRelaxation']);self.assertEqual(result['items'][1]['overBudget'],80)
    def test_bad_boundaries(self):
        for patch in [{'endDate':'2026-01-01'},{'budget':float('nan')},{'allowBudgetIncrease':True}]:
            with self.assertRaises(ValueError):recommend({**self.request,**patch},self.catalog,Tools)

if __name__=='__main__':unittest.main()
