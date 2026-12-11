import assert from 'node:assert/strict';
import { test } from 'node:test';
import { caseName, selectCases } from '../scripts/review/cases.mjs';

const expected=[
  'willow-summer-17.5-high-1501x505',
  'willow-spring-6.5-high-1440x810',
  'willow-summer-12-balanced-1440x810',
  'willow-summer-17.5-high-1920x855',
  'willow-winter-23-high-1440x810',
  'pines-autumn-6.5-balanced-1440x810',
  'pines-summer-17.5-low-1440x810',
  'pines-winter-12-high-1440x810',
  'pines-autumn-23-balanced-1440x810',
  'moonfall-summer-6.5-low-1440x810',
  'moonfall-autumn-12-balanced-1440x810',
  'moonfall-winter-17.5-high-1440x810',
  'moonfall-spring-23-high-1440x810',
  'willow-summer-17.5-balanced-390x844',
  'pines-winter-12-low-390x844',
  'moonfall-autumn-23-balanced-390x844',
  'willow-autumn-17.5-high-1920x720',
];
const quickIndices=new Set([0,2,3,13]);
const quick=expected.filter((_,index)=>quickIndices.has(index));
const remaining=expected.filter((_,index)=>!quickIndices.has(index));
const names=env=>selectCases(env).map(caseName);

test('default review retains every original case in order',()=>{
  assert.deepEqual(names({}),expected);
  assert.deepEqual(names({STILLWATER_QUICK_REVIEW:'0',STILLWATER_REMAINING_SCENES:'0'}),expected);
});

test('legacy review partitions and quick-review precedence are unchanged',()=>{
  assert.deepEqual(names({STILLWATER_QUICK_REVIEW:'1'}),quick);
  assert.deepEqual(names({STILLWATER_REMAINING_SCENES:'1'}),remaining);
  assert.deepEqual(names({STILLWATER_QUICK_REVIEW:'1',STILLWATER_REMAINING_SCENES:'1'}),quick);
});

test('local case filter uses exact artifact stems in original order',()=>{
  assert.deepEqual(names({STILLWATER_CASES:' '+expected[16]+', '+expected[0]+', '+expected[16]+', '}),[expected[0],expected[16]]);
  assert.deepEqual(names({STILLWATER_CASES:expected[7]}),[expected[7]]);
});

test('local case filter narrows the active legacy review partition',()=>{
  const requested=expected[1]+','+expected[0]+','+expected[13];
  assert.deepEqual(names({STILLWATER_CASES:requested,STILLWATER_QUICK_REVIEW:'1'}),[expected[0],expected[13]]);
  assert.deepEqual(names({STILLWATER_CASES:requested,STILLWATER_REMAINING_SCENES:'1'}),[expected[1]]);
});

test('empty local filter keeps the selected review set',()=>{
  assert.deepEqual(names({STILLWATER_CASES:''}),expected);
  assert.deepEqual(names({STILLWATER_CASES:' , ',STILLWATER_QUICK_REVIEW:'1'}),quick);
});

test('unknown names and empty intersections fail instead of passing zero cases',()=>{
  assert.throws(()=>names({STILLWATER_CASES:'not-a-case'}),/Unknown STILLWATER_CASES/);
  assert.throws(()=>names({STILLWATER_CASES:expected[0]+',not-a-case'}),/Unknown STILLWATER_CASES/);
  assert.throws(()=>names({STILLWATER_CASES:expected[1],STILLWATER_QUICK_REVIEW:'1'}),/selects no cases/);
});
