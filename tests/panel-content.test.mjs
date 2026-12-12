import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { journalContent } from '../src/ui/journal.js';
import { FISH, habitatNote } from '../src/fishing.js';
import { gearContent } from '../src/ui/gear.js';
import { placesContent } from '../src/ui/places.js';
import { fieldworkContent } from '../src/ui/fieldwork.js';
import { settingsContent } from '../src/ui/settings.js';
import { environmentContent } from '../src/ui/environment.js';
import { helpContent } from '../src/ui/help.js';
import { receiptContent } from '../src/ui/receipt.js';

// Exact strings captured from createUI before each extraction: 9ed7386 (WP-1.1)
// and dc80c48 (WP-1.2), using the relative Vite base configured in vite.config.js.
// Intentional changes include habitat notes, shore surveys, mastery and drag.
const fixtures=JSON.parse(readFileSync(new URL('./fixtures/panel-content.json',import.meta.url),'utf8'));

for(const {name,state,environment,selectedFish,catchResult,expected} of fixtures){
  test('journal panel matches the expected output: '+name,()=>{
    assert.equal(journalContent(state,environment,selectedFish),expected.journal);
  });
  test('gear panel matches the pre-refactor output: '+name,()=>{
    assert.equal(gearContent(state),expected.gear);
  });
  test('places panel matches the expected output: '+name,()=>{
    assert.equal(placesContent(state,environment),expected.places);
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
  test('help panel matches the expected output: '+name,()=>{
    assert.equal(helpContent(),expected.help);
  });
  test('catch receipt matches the expected output: '+name,()=>{
    assert.equal(receiptContent(catchResult),expected.receipt);
  });
}

test('journal habitat is shown only for a discovered selection', () => {
  const { state, environment, selectedFish } = fixtures.find(fixture => fixture.name === 'returning angler');
  const discovered = journalContent(state, environment, selectedFish);
  assert.ok(discovered.includes(`<p class="habitat">${habitatNote(selectedFish)}</p>`));

  for (const fish of FISH.filter(fish => !state.collection?.[fish.id]?.count)) {
    const hidden = journalContent(state, environment, fish.id);
    assert.ok(!hidden.includes('class="journal-detail"'), fish.id);
    assert.ok(!hidden.includes('class="habitat"'), fish.id);
    assert.ok(!hidden.includes(habitatNote(fish.id)), fish.id);
  }

  const zeroCount = { ...state, collection: { ...state.collection, [selectedFish]: { count: 0 } } };
  const hidden = journalContent(zeroCount, environment, selectedFish);
  assert.ok(!hidden.includes('class="habitat"'));
  assert.ok(!hidden.includes(habitatNote(selectedFish)));
});
