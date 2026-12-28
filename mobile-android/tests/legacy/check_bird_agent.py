import io
import json
import os
from pathlib import Path
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'backend'))
from agent_runtime import complete


class FakeTools:
    @staticmethod
    def query_destination(city):
        return {'ok': True, 'city': city, 'sights': '测试景点'}

    @staticmethod
    def query_trains(city):
        return {'ok': True, 'city': city, 'plans': [], 'disclaimer': '静态参考'}


class AgentTests(unittest.TestCase):
    def test_real_tool_protocol(self):
        replies = [
            {'choices': [{'message': {'role': 'assistant', 'content': None, 'tool_calls': [{'id': 'tool1', 'type': 'function', 'function': {'name': 'query_destination', 'arguments': '{"city":"大同"}'}}]}}]},
            {'choices': [{'message': {'role': 'assistant', 'content': '已核对目的地资料。'}}], 'usage': {'prompt_tokens': 20, 'completion_tokens': 10}}
        ]
        requests = []
        def respond(request, timeout):
            requests.append(json.loads(request.data))
            return io.BytesIO(json.dumps(replies.pop(0)).encode())
        with patch.dict(os.environ, {'BIRD_MODEL_KEY': 'unit-test-key', 'BIRD_MODEL': 'deepseek-flash', 'BIRD_MODEL_BASE_URL': 'https://api.deepseek.com'}), patch('agent_runtime.urllib.request.urlopen', side_effect=respond):
            result = complete('看看大同', [], [], FakeTools)
        self.assertEqual(result['trace'][0]['city'], '大同')
        self.assertEqual(requests[1]['messages'][-1]['role'], 'tool')
        self.assertEqual(json.loads(requests[1]['messages'][-1]['content'])['sights'], '测试景点')
        self.assertNotIn('unit-test-key', json.dumps(result))
        self.assertEqual(result['usage']['completion_tokens'], 10)

    def test_vision_has_no_tools(self):
        requests = []
        def respond(request, timeout):
            requests.append(json.loads(request.data))
            return io.BytesIO(b'{"choices":[{"message":{"content":"A red square"}}]}')
        with patch.dict(os.environ, {'BIRD_MODEL_KEY': 'test', 'BIRD_MODEL': 'deepseek-flash'}), patch('agent_runtime.urllib.request.urlopen', side_effect=respond):
            complete('描述图片', [], [], FakeTools, max_rounds=0, image='data:image/png;base64,aGVsbG8=')
        self.assertNotIn('tools', requests[0])
        self.assertEqual(requests[0]['messages'][-1]['content'][1]['type'], 'image_url')


if __name__ == '__main__':
    unittest.main()
