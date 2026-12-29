import random
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
from photo_cards import choose

class Cards(unittest.TestCase):
    def cards(self,cities=15,photos=5):
        return [{'id':f'{city}-{photo}','city':str(city)} for city in range(cities) for photo in range(photos)]
    def test_more_than_ten_cities_produces_ten_different_cities(self):
        result=choose(self.cards(),[str(i) for i in range(15)],random.Random(7))
        self.assertEqual(len(result),10);self.assertEqual(len({c['city'] for c in result}),10)
    def test_small_city_pool_is_balanced_and_not_duplicated(self):
        result=choose(self.cards(3,10),['0','1','2'],random.Random(7))
        counts=[sum(c['city']==str(i) for c in result) for i in range(3)]
        self.assertLessEqual(max(counts)-min(counts),1);self.assertEqual(len({c['id'] for c in result}),10)
    def test_daily_has_no_ten_card_limit(self):
        self.assertEqual(len(choose(self.cards())),75)
    def test_unselected_cities_never_enter_pretrip_pool(self):
        result=choose(self.cards(),['1','2'],random.Random(7))
        self.assertEqual({c['city'] for c in result},{'1','2'})
        self.assertEqual(choose(self.cards(),[]),[])
