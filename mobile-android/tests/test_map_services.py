import os
import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'app/src/main/assets/legacy/backend'))
import map_services as maps

class Maps(unittest.TestCase):
    def test_coordinate_validation(self):
        for invalid in [[181,39],[True,39],[float('nan'),39],[],None]:
            with self.assertRaises((ValueError,TypeError)):maps.point(invalid)
    def test_no_key_leaves_unknown_values(self):
        with patch.dict(os.environ,{},clear=True):
            result=maps.route({'origin':[117,39],'destination':[117.1,39.1]})
            self.assertEqual(result['status'],'unavailable');self.assertIsNone(result['distanceMeters']);self.assertIsNone(result['durationSeconds'])
    def test_parses_provider_result_without_estimating(self):
        with patch.object(maps,'request',return_value={'route':{'paths':[{'distance':'1234','duration':'987','steps':[]}]}}) as request:
            result=maps.route({'origin':[117,39],'destination':[117.1,39.1],'originSystem':'gcj02','destinationSystem':'gcj02'})
            self.assertEqual(result['distanceMeters'],1234);self.assertEqual(result['durationSeconds'],987);self.assertEqual(request.call_args.args[0],'/v3/direction/walking')
    def test_coordinate_system_is_explicit(self):
        with self.assertRaises(ValueError):maps.convert([117,39],'unknown')
    def test_missing_route_and_malformed_provider_are_unknown(self):
        for body in [{'route':{'paths':[]}},{'route':{'paths':[{'distance':'nan','duration':'987'}]}}]:
            with patch.object(maps,'request',return_value=body):
                result=maps.route({'origin':[117,39],'destination':[117.1,39.1],'originSystem':'gcj02','destinationSystem':'gcj02'})
                self.assertIsNone(result['durationSeconds'])

if __name__=='__main__':unittest.main()
