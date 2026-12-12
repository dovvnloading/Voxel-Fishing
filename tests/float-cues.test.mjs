import test from 'node:test';
import assert from 'node:assert/strict';
import { Scene, Vector3 } from 'three';
import { floatCueMotion, floatMotion, floatCueRings, rippleEnvelope } from '../src/tackle-motion.js';
import { lightingAt } from '../src/atmosphere.js';
import { createLake } from '../src/lake.js';

const nibble={phase:'waiting',nibbleCount:2,nibbleAge:.31};
const bite={phase:'bite',phaseTime:.25};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b);

for(const reduced of [false,true]){
  test('nibble is a shallow twitch and bite is a sustained pull (reduced='+reduced+')',()=>{
    for(const activeRig of ['float','spinner','bottom']){
      const n={...nibble,activeRig},b={...bite,activeRig};
      const nc=floatCueMotion(n,reduced),bc=floatCueMotion(b,reduced);
      assert.ok(nc.depth>0&&nc.depth<=.15);
      assert.ok(bc.depth>4*nc.depth,'bite depth exceeds the strongest nibble');
      assert.ok(bc.tilt>nc.tilt,'bite has a larger angular excursion');
      const calm={phase:'waiting',activeRig,nibbleCount:0};
      for(const t of [0,.7,9]){
        near(floatMotion(calm,t,reduced).y-floatMotion(n,t,reduced).y,nc.depth);
        near(floatMotion(calm,t,reduced).y-floatMotion(b,t,reduced).y,bc.depth);
        assert.ok(floatMotion(n,t,reduced).y>-.18);
        assert.ok(floatMotion(b,t,reduced).y<(reduced?-.49:-.90));
      }
      const expired=floatCueMotion({...n,nibbleAge:.62},reduced);
      assert.equal(expired.depth,0);
      assert.equal(floatCueMotion({...b,phaseTime:0},reduced).depth,0);
      const held=floatCueMotion({...b,phaseTime:3},reduced);
      assert.ok(held.depth>=.48&&held.depth<bc.depth);
      assert.deepEqual(floatCueMotion({phase:'reeling',nibbleCount:2,nibbleAge:.31},reduced),
        {depth:0,tilt:0,along:0});
    }
  });

  test('nibble and bite ring size, strength and shape differ (reduced='+reduced+')',()=>{
    const n=floatCueRings('nibble',reduced),b=floatCueRings('bite',reduced);
    assert.equal(n.length,1);assert.equal(b.length,2);
    for(const p of [.15,.35,.6,.85]){
      const [small,outer,inner]=[n[0],...b].map(r=>rippleEnvelope(r,p*r.life,1,reduced));
      assert.ok(outer.radius>2*small.radius);
      assert.ok(outer.opacity>2*small.opacity&&inner.opacity>small.opacity);
      assert.ok(outer.waveStrength>2*small.waveStrength);
      assert.ok(inner.radius<outer.radius*.72,'two visibly separated feathered crests');
    }
    for(const r of [...n,...b]){
      assert.equal(rippleEnvelope(r,r.life,1,reduced).opacity,0);
      const clipped=rippleEnvelope(r,r.life*.35,1,reduced,.2);
      assert.ok(clipped.radius<=.2);
      assert.ok(clipped.opacity<=rippleEnvelope(r,r.life*.35,1,reduced).opacity);
    }
  });

  test('lake renders simulation cues at the float without duplicate rings (reduced='+reduced+')',()=>{
    const scene=new Scene(),terrain=()=>-4,lake=createLake(scene,false,terrain),light=lightingAt(12);
    const rodTip=new Vector3(1,3,2),line=scene.getObjectByName('Fishing line');
    lake.setTarget(-4,-5);
    const rings=()=>scene.children.filter(m=>m.visible&&m.geometry?.type==='RingGeometry');
    const frame=(state,dt=.05,paused=false)=>{
      rodTip.x+=.03;
      lake.update(0,dt,light,{activeRig:'float',tension:0,...state},rodTip,terrain,reduced,paused);
      scene.updateMatrixWorld(true);
      const p=line.geometry.attributes.position;
      assert.ok(line.localToWorld(new Vector3().fromBufferAttribute(p,0)).distanceTo(rodTip)<1e-6);
      assert.ok(line.localToWorld(new Vector3().fromBufferAttribute(p,p.count-1))
        .distanceTo(lake.bobber.localToWorld(new Vector3(0,.31,.105)))<1e-5);
    };
    const atFloat=ring=>{
      near(ring.position.x,lake.bobber.position.x);near(ring.position.z,lake.bobber.position.z);
    };
    frame({phase:'casting',phaseTime:.4});
    frame({phase:'waiting',phaseTime:0,nibbleCount:0});
    const landing=rings();
    assert.equal(landing.length,2);
    landing.forEach(atFloat);
    frame({...nibble,phaseTime:1,nibbleAge:0});
    const nr=rings().filter(m=>!landing.includes(m));
    assert.equal(nr.length,1);atFloat(nr[0]);
    frame({...nibble,phaseTime:1.05,nibbleAge:.05});
    const np=rippleEnvelope(floatCueRings('nibble',reduced)[0],.05,light.daylight,reduced);
    near(nr[0].scale.x,np.radius);near(nr[0].material.opacity,np.opacity);
    const before=rings();
    frame({phase:'bite',phaseTime:0});
    const br=rings().filter(m=>!before.includes(m));
    assert.equal(br.length,2);br.forEach(atFloat);
    frame({phase:'bite',phaseTime:.05});
    const bp=floatCueRings('bite',reduced).map(r=>rippleEnvelope(r,.05,light.daylight,reduced));
    br.forEach((m,i)=>{near(m.scale.x,bp[i].radius);near(m.material.opacity,bp[i].opacity);});
    assert.ok(br[0].scale.x>br[1].scale.x);
    frame(bite,.20);
    // Normal motion hides even the antenna at peak; reduced motion hides
    // the body while leaving a steadier tip visible.
    assert.ok(lake.bobber.localToWorld(new Vector3(0,.29,0)).y<0);
    const tipY=lake.bobber.localToWorld(new Vector3(0,.6325,0)).y;
    assert.ok(reduced?tipY>0:tipY<0);
    const frozen=rings().map(m=>[m,m.scale.x,m.material.opacity]);
    const y=lake.bobber.position.y;
    frame(bite,.1,true);
    near(lake.bobber.position.y,y);
    assert.deepEqual(rings().map(m=>[m,m.scale.x,m.material.opacity]),frozen);
  });
}

test('reduced motion damps the envelopes without collapsing the cue distinction',()=>{
  for(const state of [nibble,bite]){
    const normal=floatCueMotion(state),quiet=floatCueMotion(state,true);
    assert.ok(quiet.depth<normal.depth&&quiet.tilt<normal.tilt);
  }
  for(const kind of ['nibble','bite']){
    const normal=floatCueRings(kind),quiet=floatCueRings(kind,true);
    assert.equal(normal.length,quiet.length);
    normal.forEach((r,i)=>{
      const q=quiet[i];
      assert.equal(q.life,r.life);
      const sample=(spec,p,reduced)=>rippleEnvelope(spec,p*spec.life,1,reduced);
      const growth=(spec,reduced)=>sample(spec,.8,reduced).radius-sample(spec,.2,reduced).radius;
      assert.ok(growth(q,true)<growth(r,false));
      assert.ok(sample(q,.35,true).opacity<sample(r,.35,false).opacity);
    });
  }
});

test('glare suppression follows one live float and clears when the line comes in',()=>{
  const lake=createLake(new Scene(),false,()=>-4);
  const contact=lake.water.material.uniforms.floatContact.value;
  const light=lightingAt(17.5),rod=new Vector3(-6,3.4,6);
  lake.setTarget(-4,-5);
  for(const phase of ['idle','casting','waiting','bite','idle']){
    lake.update(1,.1,light,{phase,phaseTime:.18,activeRig:'float',tension:0,nibbleCount:0},rod);
    assert.equal(contact.z,['waiting','bite'].includes(phase)?1:0);
    if(contact.z){
      near(contact.x,lake.bobber.position.x);
      near(contact.y,lake.bobber.position.z);
    }
  }
});
