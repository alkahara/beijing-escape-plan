import hashlib
import json
import sqlite3
import sys
import unittest
from pathlib import Path

ROOT=Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy'
sys.path.insert(0,str(ROOT/'backend'))
import knowledge
import photo_cards

class Photographs(unittest.TestCase):
    def test_assets_and_exact_place_binding(self):
        manifest=json.loads((ROOT/'data/curated-photos.json').read_text(encoding='utf-8'))
        self.assertEqual(len(manifest),7)
        self.assertEqual(len({p['city'] for p in manifest}),7)
        seeds=knowledge.seeds()
        for photo in manifest:
            body=(ROOT/photo['url'].lstrip('/')).read_bytes()
            self.assertTrue(body.startswith(b'\xff\xd8\xff'))
            self.assertEqual(hashlib.sha256(body).hexdigest(),photo['sha256'])
            matches=[i for i in seeds if i['city']==photo['city'] and i['name']==photo['name']]
            self.assertTrue(matches,photo['name'])
            for item in matches:
                self.assertEqual(item['photos'][0]['author'],photo['author'])
                self.assertEqual(item['verification'],'historical')
                self.assertEqual(item['checkedAt'],'')
                self.assertEqual(knowledge.validate(item)['photos'],item['photos'])

    def test_cards_expose_credits_and_only_selected_city(self):
        class Handler:
            def respond(self,body,status=200):return body
        con=sqlite3.connect(':memory:');con.row_factory=sqlite3.Row
        try:
            cards=photo_cards.handle(Handler(),con,'POST',{'cities':['济南']})['items']
            self.assertGreaterEqual(len(cards),1);cards=[c for c in cards if c['name']=='趵突泉景区'];self.assertEqual(cards[0]['image'],'')
            self.assertEqual(cards[0]['name'],'趵突泉景区')
            self.assertEqual(cards[0]['author'],'George Wenn')
            self.assertTrue(cards[0]['source'].startswith('https://commons.wikimedia.org/'))
            self.assertTrue(cards[0]['licenseUrl'].startswith('https://creativecommons.org/'))
        finally:con.close()
