import * as THREE from 'three';
import { voxelParts } from './voxel-parts.js';

const leather='#623921',boots='#482718',brass='#efa849',linen='#fff1d4',scarf='#c12114',hair='#3d231a';

// Separate the casting weight shift from the stance. All offsets above
// the waist, including the reel and rod, live in the same local space.
export function dressAngler(player){
  const feet=voxelParts('Stance',box=>{
    for(const s of [-1,1]){
      const x=.208*s,z=-.126*s;
      box('#263647',x,.551,z*.6,.322,.61,.328,-s*.173);
      box('#4d6370',x,.347,z,.348,.088,.352);
      box(boots,x,.178,z,.343,.291,.44);
      box(leather,x,.144,z-.173,.337,.187,.267);
      box('#281713',x,.041,z-.038,.359,.1,.584);
      box('#70402a',x,.245,z,.354,.067,.467);
      box(brass,x+.177,.24,z-.084,.022,.061,.085);
    }
    box('#343e40',0,.759,0,.733,.241,.459);
  });
  player.add(feet);
  const hips=new THREE.Group(),body=new THREE.Group();
  hips.name='Weight shift';
  hips.position.y=.78;body.position.y=-.78;
  player.add(hips);hips.add(body);
  body.add(voxelParts('Wading vest and day pack',box=>{
    box('#a5683a',0,1.057,0,.777,.717,.492);
    box('#615232',0,1.11,-.117,.815,.606,.361);
    box(leather,0,.789,0,.816,.103,.533);
    box(brass,0,.797,-.273,.124,.102,.052);
    box('#546636',0,1.088,.419,.729,.672,.361);
    box('#829449',0,1.312,.464,.757,.193,.34);
    box('#333e25',0,1.2,.626,.717,.036,.036);
    box('#915333',0,.945,.618,.304,.228,.104);
    box(leather,0,1.01,.681,.325,.091,.03);
    box(brass,0,.984,.706,.045,.056,.031);
    for(const s of [-1,1]){
      box(leather,s*.266,1.062,.642,.065,.661,.044);
      box(brass,s*.266,1.14,.683,.107,.108,.037);
      box(boots,s*.266,1.14,.705,.057,.049,.014);
      box(leather,s*.31,1.392,.035,.094,.083,.608);
      box('#596b36',s*.368,.944,.413,.149,.319,.279);
      box('#889255',s*.368,1.026,.413,.185,.104,.301);
      box(brass,s*.466,.986,.413,.035,.053,.048);
    }
    box(scarf,0,1.513,.023,.761,.177,.669);
    box('#9b170f',0,1.454,.023,.78,.071,.671);
    box('#df3620',-.23,1.513,.389,.249,.191,.232);
  }));
  const head=voxelParts('Straw hat',box=>{
    box('#ca8e62',0,.211,-.022,.57,.553,.537);
    box(hair,0,.392,.058,.618,.238,.568);
    box(hair,0,.248,.223,.577,.24,.138);
    for(const s of [-1,1]){
      box(hair,s*.287,.273,.077,.079,.212,.351);
      box('#dca27c',s*.303,.2,-.014,.103,.126,.119);
      box(hair,s*.153,.231,-.294,.051,.077,.031);
      box('#6e4328',s*.148,.313,-.301,.089,.021,.029);
    }
    for(let i=0;i<8;i++)box(i%2?hair:'#533323',.071*(i-3.5),.196,.294,.068,.109+.028*(i%3),.049);
    // A stepped brim, bound edge, woven crown and the fly in its band.
    for(const [dy,width,depth,color] of [[.493,1.08,.887,'#955521'],[.528,1.082,.89,'#ffc068'],[.562,1.046,.841,'#d6913d']]){
      box(color,0,dy,0,width,.04,depth);
      box(color,0,dy,0,width+.129,.04,depth-.274);
      box(color,0,dy,0,width-.259,.04,depth+.163);
    }
    for(let i=0;i<6;i++){
      const w=.711-i*.021;
      box(i%2?'#dc913e':'#f4af4d',0,.609+i*.051,0,w,.054,w*.95);
    }
    box('#39432b',0,.637,0,.719,.119,.684);
    box('#241d15',0,.597,0,.725,.036,.69);
    box(brass,.363,.658,-.123,.045,.079,.1);
    box('#c24622',.36,.751,-.041,.033,.214,.059,-.67);
    box(linen,.36,.843,.033,.03,.071,.062,-.67);
  });
  head.position.y=1.555;body.add(head);
  const tail=voxelParts('Knotted scarf',box=>{
    box(scarf,-.134,0,.243,.178,.148,.589,0,-.47);
    box('#bd241b',-.309,-.062,.637,.15,.132,.416,.33,-.19);
    box('#ef5731',-.345,-.111,.772,.158,.133,.027,.33,-.19);
  });
  tail.position.set(-.234,1.53,.392);body.add(tail);
  function pose(angle,bend,pressure,phase,time,reduced){
    const pull=phase==='reeling'?bend:0;
    const cast=phase==='casting'?angle:0;
    const watch=phase==='bite'?1:phase==='waiting'?.35:0;
    hips.rotation.x=-.046+cast*.19+pull*.191;
    hips.rotation.z=pressure*.109;
    hips.rotation.y=cast*.157-pressure*.17;
    hips.position.y=.78-.055*pull;
    head.rotation.x=-.055-watch*.064-hips.rotation.x*.5;
    head.rotation.y=.097+pressure*.36;
    head.rotation.z=-.061-hips.rotation.z*.68;
    tail.rotation.x=.047-.28*cast+(reduced?0:Math.sin(time*2.1)*.123);
    tail.rotation.y=-.13+.21*pressure+(reduced?0:.127*Math.sin(time*1.74));
  }
  return {body,pose};
}
