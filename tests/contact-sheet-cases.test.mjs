import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contactSheetCases } from '../scripts/review/cases.mjs';

test('manual contact sheet lists exactly 48 unique named scenes in grid order',()=>{
  const cases=contactSheetCases();
  const rows=[
    'willow-spring','willow-summer','willow-autumn','willow-winter',
    'pines-spring','pines-summer','pines-autumn','pines-winter',
    'moonfall-spring','moonfall-summer','moonfall-autumn','moonfall-winter',
  ];
  const expected=rows.flatMap(row=>[
    row+'-dawn.png',row+'-day.png',row+'-golden.png',row+'-night.png',
  ]);
  const names=cases.map(entry=>entry.name+'.png');
  assert.equal(cases.length,48);
  assert.equal(new Set(names).size,48);
  assert.deepEqual(names,expected);

  for(const entry of cases){
    const [spot,season,preset]=entry.name.split('-');
    assert.deepEqual(entry,{
      name:entry.name,spot,season,preset,
      hour:{dawn:6.5,day:12,golden:17.5,night:23}[preset],
      quality:'balanced',width:1440,height:810,
    });
  }
});
