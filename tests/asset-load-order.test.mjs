import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import * as THREE from 'three';
import { FISH, SPOTS } from '../src/fishing.js';
import { ART_LOAD_PLAN, isDeferredArt, startupArtPlan, publicAssetUrl } from '../src/asset-url.js';
import { assetOrFallback, deferRemoteArt, loadWorldSurfaces, prefetchRemoteArt } from '../src/surfaces.js';

test('HTML prioritizes desk and Willow/shared surfaces, not remote plates or journal art',()=>{
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  const preloads=[...html.matchAll(/<link\b[^>]*rel="preload"[^>]*href="%BASE_URL%art\/([^/]+)\/([^"]+)\.webp"[^>]*>/g)]
    .map(([,group,name])=>[group,name]);
  assert.deepEqual(preloads,startupArtPlan());
  assert.equal(preloads.length,new Set(preloads.map(pair=>pair.join('/'))).size);
  for(const [group,name] of preloads){
    assert.equal(isDeferredArt(group,name),false);
    assert.ok(existsSync(new URL('../public/art/'+group+'/'+name+'.webp',import.meta.url)),name);
  }
  assert.equal(ART_LOAD_PLAN.willow,SPOTS[0].id);
  assert.deepEqual(ART_LOAD_PLAN.remoteSpots,SPOTS.slice(1).map(spot=>spot.id));
  for(const name of ART_LOAD_PLAN.remoteSpots)assert.ok(isDeferredArt('places',name));
  for(const fish of FISH)assert.ok(isDeferredArt('fish',fish.id));
});

test('remote prefetch runs once, in an idle callback after first input',async()=>{
  const target=new EventTarget(),idle=[];
  let calls=0;
  deferRemoteArt(target,callback=>idle.push(callback),()=>{
    calls++;
    return Promise.reject(new Error('optional download failed'));
  });
  assert.equal(idle.length,0);
  target.dispatchEvent(new Event('pointerdown'));
  target.dispatchEvent(new Event('click'));
  target.dispatchEvent(new Event('keydown'));
  assert.equal(idle.length,1);
  assert.equal(calls,0);
  idle[0]();
  await Promise.resolve();
  assert.equal(calls,1);
});

test('failed remote art resolves to null without discarding another plate',async()=>{
  const urls=[],moonfall={plate:'moonfall'};
  const plates=await prefetchRemoteArt(url=>{
    urls.push(url);
    if(url===publicAssetUrl('webp','art','places','pines'))return Promise.reject(new Error('offline'));
    return Promise.resolve(moonfall);
  });
  assert.deepEqual(urls,ART_LOAD_PLAN.remoteSpots.map(name=>publicAssetUrl('webp','art','places',name)));
  assert.deepEqual(plates,[null,moonfall]);
  assert.equal(await assetOrFallback(()=>{throw new Error('sync failure');}),null);
});

test('world surfaces retain their flat fallback and configure successfully loaded textures',async()=>{
  const urls=[];
  const surfaces=await loadWorldSurfaces({capabilities:{getMaxAnisotropy:()=>8}},{
    loadAsync(url){
      urls.push(url);
      if(url===publicAssetUrl('webp','art','world','cedar'))throw new Error('offline');
      if(url===publicAssetUrl('webp','art','world','spruce'))return Promise.reject(new Error('offline'));
      return Promise.resolve(new THREE.Texture());
    },
  });
  assert.deepEqual(urls,ART_LOAD_PLAN.world.map(name=>publicAssetUrl('webp','art','world',name)));
  assert.equal(surfaces.cedar,null);
  assert.equal(surfaces.spruce,null);
  assert.equal(surfaces.schist.name,'schist');
  assert.equal(surfaces.schist.colorSpace,THREE.SRGBColorSpace);
  assert.equal(surfaces['cedar-normal'].colorSpace,THREE.NoColorSpace);
  assert.equal(surfaces.schist.anisotropy,4);
  assert.equal(surfaces.schist.wrapS,THREE.MirroredRepeatWrapping);
  assert.equal(surfaces.schist.wrapT,THREE.MirroredRepeatWrapping);
});
