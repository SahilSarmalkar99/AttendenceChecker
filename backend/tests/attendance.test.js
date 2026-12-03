import test from 'node:test';
import assert from 'node:assert/strict';
import {distanceMeters,csvCell,minutesBetween} from '../src/utils/attendance.js';
test('Haversine distance is zero for the same point',()=>assert.equal(distanceMeters(19.076,72.8777,19.076,72.8777),0));
test('Haversine distance returns a plausible distance',()=>{const d=distanceMeters(19.076,72.8777,19.077,72.8777);assert.ok(d>100&&d<120)});
test('CSV cells quote delimiters and neutralise formula injection',()=>{assert.equal(csvCell('=1+1'),"\"'=1+1\"");assert.equal(csvCell('a,b'),'"a,b"')});
test('working duration is clamped to zero',()=>assert.equal(minutesBetween('2026-01-02T10:00:00Z','2026-01-02T09:00:00Z'),0));
