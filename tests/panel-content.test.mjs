import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { journalContent } from '../src/ui/journal.js';
import { gearContent } from '../src/ui/gear.js';
import { placesContent } from '../src/ui/places.js';
import { fieldworkContent } from '../src/ui/fieldwork.js';

// Exact strings captured from the original createUI builders at 9ed7386,
// using the relative Vite base configured in vite.config.js.
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/panel-content.json',import.meta.url),'utf8'));

for(const {name,state,environment,selectedFish,expected} of fixtures){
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
}
