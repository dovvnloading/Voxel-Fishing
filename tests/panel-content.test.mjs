import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { journalContent } from '../src/ui/journal.js';
import { gearContent } from '../src/ui/gear.js';
import { placesContent } from '../src/ui/places.js';
import { fieldworkContent } from '../src/ui/fieldwork.js';
import { settingsContent } from '../src/ui/settings.js';
import { environmentContent } from '../src/ui/environment.js';
import { helpContent } from '../src/ui/help.js';
import { receiptContent } from '../src/ui/receipt.js';

// Exact strings captured from createUI before each extraction: 9ed7386 (WP-1.1)
// and dc80c48 (WP-1.2), using the relative Vite base configured in vite.config.js.
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/panel-content.json',import.meta.url),'utf8'));

for(const {name,state,environment,selectedFish,catchResult,expected} of fixtures){
  test('journal panel matches the pre-refactor output: '+name,()=>{
    assert.equal(journalContent(state,environment,selectedFish),expected.journal);
  });
  test('gear panel matches the pre-refactor output: '+name,()=>{
    assert.equal(gearContent(state),expected.gear);
  });
  test('places panel matches the pre-refactor output: '+name,()=>{
    assert.equal(placesContent(state),expected.places);
  });
  test('fieldwork panel matches the pre-refactor output: '+name,()=>{
    assert.equal(fieldworkContent(state,environment),expected.fieldwork);
  });
  test('settings panel matches the pre-refactor output: '+name,()=>{
    assert.equal(settingsContent(state,environment),expected.settings);
  });
  test('environment panel matches the pre-refactor output: '+name,()=>{
    assert.equal(environmentContent(environment),expected.environment);
    if(environment.period==='golden'){
      assert.equal(environmentContent({...environment,period:'dusk'}),expected.environment);
    }
  });
  test('help panel matches the pre-refactor output: '+name,()=>{
    assert.equal(helpContent(),expected.help);
  });
  test('catch receipt matches the pre-refactor output: '+name,()=>{
    assert.equal(receiptContent(catchResult),expected.receipt);
  });
}
