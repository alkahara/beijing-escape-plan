import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'app/src/main/assets/legacy/backend'))
from creative import caption


class CaptionBoundary(unittest.TestCase):
    def setUp(self):
        self.plan = {'city': '天津', 'date': '2027-01-02',
                     'stops': [{'id': 'river', 'name': '海河'}],
                     'notes': [{'id': 'public', 'stopId': 'river', 'text': '河边走走'},
                               {'id': 'private', 'text': '私人内容不应传出'}]}

    def test_each_request_needs_explicit_consent(self):
        with self.assertRaises(ValueError):
            caption(self.plan, {'noteIds': ['public']}, None)

    def test_only_selected_text_is_used(self):
        with patch.dict(os.environ, {'BIRD_MODEL_KEY': ''}):
            result = caption(self.plan, {'consent': True, 'noteIds': ['public']}, None)
        self.assertIn('河边走走', result['text'])
        self.assertNotIn('私人内容', result['text'])

    def test_foreign_note_and_invalid_photo_rejected(self):
        for data in ({'noteIds': ['other']}, {'image': 'https://unselected.example/photo'}):
            with self.assertRaises(ValueError):
                caption(self.plan, {'consent': True, **data}, None)

    def test_model_receives_no_unselected_notes(self):
        with patch.dict(os.environ, {'BIRD_MODEL_KEY': 'test'}), patch('agent_runtime.complete', return_value={'answer': '河边走走'}) as model:
            caption(self.plan, {'consent': True, 'noteIds': ['public']}, None)
        self.assertNotIn('私人内容', model.call_args.args[0])
        self.assertIn('河边走走', model.call_args.args[0])
