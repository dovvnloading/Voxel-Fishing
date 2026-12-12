import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { planCastTargets } from '../src/angling.js';
import { CAST_DURATION } from '../src/fishing.js';
import { lightingAt } from '../src/atmosphere.js';
import { createLake } from '../src/lake.js';

const groundHeight=()=>-4;
const spot={position:{x:3.125,z:1.25},cast:{x:-4.7,z:-15.9}};
const targets=planCastTargets(spot,groundHeight);
// Pointer aiming and the range buttons both pass world x/z to lake.setTarget.
const cases=[
  ['Near',targets.near,'float'],
  ['Middle',targets.mid,'spinner'],
  ['Far',targets.far,'bottom'],
  ['Manual',{x:9.183,z:-8.427},'float'],
];
const light=lightingAt(12);
const timeline=[0,.05,.12,.229,.23,.231,.27,.39,.56,.78,.97,1.009,1.01,1.049];
const xz=p=>[p.x,p.z];

for(const reducedMotion of [false,true])for(const [name,target,rig] of cases){
  test(name+' cast: live rod-tip attachment and shared landing point'+(reducedMotion?' (reduced motion)':''),()=>{
    const scene=new Scene(),lake=createLake(scene,false,groundHeight);
    lake.setTarget(target.x,target.z);
    const expected=xz(target);
    const line=scene.getObjectByName('Fishing line');
    const visibleRings=()=>scene.children.filter(mesh=>mesh.visible&&mesh.geometry?.type==='RingGeometry');
    const rodTip=new Vector3();
    let previous=0;

    function frame(elapsed,phase,phaseTime){
      const dt=elapsed-previous;previous=elapsed;
      // A moving tip throughout windup, forward swing, flight and recovery.
      rodTip.set(spot.position.x+.61+Math.sin(elapsed*5)*1.2,
        3.7+Math.sin(elapsed*9)*.8,spot.position.z-2.4+Math.cos(elapsed*7)*.9);
      lake.update(elapsed*(reducedMotion?.25:1),dt,light,
        {phase,phaseTime,activeRig:rig,tension:0},rodTip,groundHeight,reducedMotion);
      scene.updateMatrixWorld(true);

      assert.ok(line.visible&&lake.bobber.visible);
      const p=line.geometry.attributes.position;
      const start=line.localToWorld(new Vector3().fromBufferAttribute(p,0));
      const end=line.localToWorld(new Vector3().fromBufferAttribute(p,p.count-1));
      assert.deepEqual(start.toArray(),rodTip.toArray(),'line start at '+phase+' '+phaseTime);
      const eye=lake.bobber.localToWorld(new Vector3(0,.31,.105));
      assert.ok(end.distanceTo(eye)<1e-5,'line end follows the float eye');
      assert.deepEqual(xz(lake.target),expected,'aim must not change');
    }

    // Also cover a render that skips the end of the flight entirely.
    const times=name==='Manual'&&reducedMotion?timeline.filter(t=>t<=.97):timeline;
    for(const time of times){
      frame(time,'casting',time);
      assert.equal(visibleRings().length,0,'no landing rings during flight');
      if(time===1.049)assert.deepEqual(xz(lake.bobber.position),expected,'flight endpoint');
    }

    frame(CAST_DURATION,'waiting',0);
    assert.deepEqual(xz(lake.bobber.position),expected,'float lands at the selected point');
    const rings=visibleRings();
    assert.equal(rings.length,2,'one splash creates two landing rings');
    for(const ring of rings)assert.deepEqual(xz(ring.position),xz(lake.bobber.position));
    const waves=lake.water.material.uniforms.waveCenters.value.filter(w=>w.w>0);
    assert.equal(waves.length,2);
    for(const wave of waves)assert.deepEqual([wave.x,wave.y],expected,'water response shares the ring center');

    frame(CAST_DURATION+.05,'waiting',.05);
    assert.notDeepEqual(xz(lake.bobber.position),expected,'ordinary drift resumes after landing');
    assert.deepEqual(visibleRings(),rings,'no duplicate landing splash');
    for(const ring of rings)assert.deepEqual(xz(ring.position),expected,'landing rings stay at impact');
  });
}
