import * as THREE from 'three';
import { AERIAL_PERSPECTIVE, CLEAR_AIR_DENSITY } from './atmosphere.js';

// A few large, asymmetric rock masses instead of repeated staircase peaks.
// Near forests retain the voxel style; the distant mountains use facets.
export const RIDGES = [
  {name:'Glacial divide',cell:2.97,front:119,back:80,snowline:67,base:'#384951',rock:'#677984',light:'#98a9b4',
   spurs:[[-358,-21,16],[-298,27,18],[-233,-48,16],[-208,-41,17],[-207,28,16],[-170,-21,18],[-170,42,14],[-68,-34,20],[-34,-51,21],[-32,24,17],[-6,43,19],[105,-31,21],[148,32,16],[208,27,21]],
   profile:[[-510,-140,0],[-440,-185,34],[-374,-217,71],[-352,-240,96],[-335,-245,81],[-315,-254,67],[-286,-270,56],[-250,-294,78],[-234,-301,96],[-226,-308,112],[-203,-317,134],[-196,-315,122],[-192,-313,117],[-181,-311,103],[-165,-305,113],[-153,-299,99],[-139,-294,84],[-128,-295,68],[-113,-301,69],[-103,-300,60],[-90,-304,54],[-78,-310,72],[-66,-311,80],[-34,-321,108],[-25,-320,102],[-16,-318,104],[-7,-317,94],[25,-305,68],[66,-291,52],[106,-286,88],[151,-271,69],[201,-247,47],[280,-204,42],[367,-173,26],[455,-125,0]]},
  {name:'Slate escarpment',cell:3.9,front:74,back:60,snowline:53,base:'#343f42',rock:'#657173',light:'#8b9897',
   spurs:[[-280,-33,16],[-235,25,19],[-187,-18,14],[-147,-32,19],[-116,24,20],[-91,28,18],[-9,-20,16],[34,-19,19],[36,34,17],[72,24,14],[155,32,21]],
   profile:[[-386,-88,0],[-336,-116,24],[-282,-145,37],[-235,-179,68],[-210,-203,76],[-187,-211,62],[-161,-226,66],[-144,-223,69],[-116,-225,52],[-104,-221,58],[-90,-218,43],[-72,-212,29],[-48,-206,39],[-9,-214,40],[34,-212,64],[71,-206,53],[105,-190,36],[155,-178,47],[211,-151,30],[286,-112,24],[348,-74,0]]},
  {name:'Wooded foothills',cell:5,front:55,back:48,snowline:99,base:'#38453e',rock:'#4b5950',light:'#657268',
   profile:[[-262,-38,0],[-226,-72,16],[-192,-96,22],[-170,-124,31],[-147,-130,38],[-132,-140,35],[-116,-151,40],[-107,-150,44],[-99,-148,41],[-78,-143,30],[-68,-145,25],[-55,-146,20],[-38,-151,30],[-14,-144,18],[19,-147,23],[48,-151,29],[78,-144,20],[111,-130,24],[145,-112,26],[181,-88,16],[218,-58,9],[252,-35,0]]}
];

// Horizontal world-space distance from the main camera. Only crowns already
// classified as distant by placement are eligible; the shore never changes.
export const FOLIAGE_LOD_DISTANCE=Object.freeze({high:120,balanced:100,low:80});
export function selectFoliageLOD(distance,quality='high',distant=true){
  if(!distant)return 'near';
  const cutoff=Object.hasOwn(FOLIAGE_LOD_DISTANCE,quality)?
    FOLIAGE_LOD_DISTANCE[quality]:FOLIAGE_LOD_DISTANCE.high;
  return distance>=cutoff?'coarse':'far';
}

// main.js already publishes the three quality levels to the atmosphere's
// sky uniform (1, .5, 0). Read that existing setting before scene traversal,
// not from devicePixelRatio (which cannot distinguish all three tiers).
// Water renders this same scene recursively: keep the outer camera's
// instance lists intact until its reflection and main pass have finished.
export function installFoliageView(group,setView){
  const scene=group.parent;
  if(!scene?.isScene)return;
  const before=scene.onBeforeRender,after=scene.onAfterRender;
  const cameraPosition=new THREE.Vector3();
  let depth=0;
  scene.onBeforeRender=function(renderer,renderScene,camera,...rest){
    before.call(this,renderer,renderScene,camera,...rest);
    if(depth++!==0)return;
    const sky=scene.children.find(child=>child.renderOrder===-20 &&
      child.material?.uniforms?.uQuality);
    const value=sky?.material.uniforms.uQuality.value;
    const quality=value===0?'low':value===.5?'balanced':'high';
    camera.getWorldPosition(cameraPosition);
    setView(cameraPosition,quality);
  };
  scene.onAfterRender=function(...args){
    depth=Math.max(0,depth-1);
    after.apply(this,args);
  };
}

const clamp = (x, a=0, b=1) => Math.max(a, Math.min(b,x));
const mix = (a,b,t) => a+(b-a)*t;
const smooth = x => { x=clamp(x); return x*x*(3-2*x); };
const hash = (x,z,s=0) => {
  const n=Math.sin(x*127.1+z*311.7+s*74.7)*43758.5453123;
  return n-Math.floor(n);
};
function noise(x,z,s=0) {
  const i=Math.floor(x),j=Math.floor(z),u=smooth(x-i),v=smooth(z-j);
  return mix(mix(hash(i,j,s),hash(i+1,j,s),u),mix(hash(i,j+1,s),hash(i+1,j+1,s),u),v);
}

function crestAt(ridge,x){
  const p=ridge.profile;
  let i=0;while(i<p.length-2 && x>p[i+1][0])i++;
  const a=p[i],b=p[i+1],t=clamp((x-a[0])/(b[0]-a[0]));
  const center=mix(a[1],b[1],t)+(noise(x*.021,4,17)-.5)*17;
  return [center,mix(a[2],b[2],t)];
}

export function ridgeHeight(ridge,x,z){
  if(x<=ridge.profile[0][0]||x>=ridge.profile.at(-1)[0])return 0;
  const [center,height]=crestAt(ridge,x);
  const d=Math.abs(z-center)/(z>center?ridge.front:ridge.back);
  if(d>=1)return 0;
  const cross=Math.pow(1-d,.88);
  const stone=(noise(x*.055,z*.038,8)-.5)*3.5;
  if(!ridge.spurs){
    const gully=Math.pow(1-Math.abs(noise(x*.037+(z-center)*.019,z*.009,21)*2-1),5);
    return Math.max(0,((height+stone)*cross-gully*height*.33*Math.sin(d*Math.PI))*smooth(Math.max(Math.abs(x)-116,-z-103)/16));
  }
  // Pairs of arêtes fan away from the principal summits. Broad lee faces
  // and short, steep windward walls meet in a sharp rib above the scree.
  let rib=0;
  for(const [start,sweep,width] of ridge.spurs){
    const offset=x-start-sweep*d;
    const span=width*(.61+.88*d)*(offset<0?.76:1.48);
    rib=Math.max(rib,1-Math.abs(offset)/span);
  }
  const tilt=x*.105+(z-center)*.077+noise(x*.016,z*.018,3)*3.4;
  const bed=tilt-Math.floor(tilt);
  const bedRelief=Math.min(bed/.83,(1-bed)/.17)-.5;
  const relief=Math.sin(d*Math.PI);
  // Chutes split the windward walls. Keep the teeth small in the pass.
  const alpine=smooth((height-42)/58);
  const chute=1-Math.abs(noise((x+(z-center)*.43)*.098,z*.022,91)*2-1);
  const crestChips=(noise(x*.19,0,83)-.5)*(2.5+6*alpine);
  const split=chute**4*alpine*height*.07;
  return Math.max(0,(height+stone+crestChips)*cross+
    relief*(height*((rib-.42)*.284+bedRelief*.062)-split));
}

const linear = n => n<=.04045 ? n/12.92 : ((n+.055)/1.055)**2.4;
function rgb(hex) {
  const n=parseInt(hex.slice(1),16);
  return [linear((n>>16&255)/255),linear((n>>8&255)/255),linear((n&255)/255)];
}
const blend = (a,b,f) => a.map((v,i)=>mix(v,b[i],f));

// Adjacent triangles use identical sampled vertices: no stacked blocks or
// internal faces. Vary grid diagonals so the silhouette does not look tiled.
export function buildRidgeData(ridge){
  const s=ridge.cell,p=ridge.profile;
  const minX=Math.floor(p[0][0]/s)*s,maxX=Math.ceil(p.at(-1)[0]/s)*s;
  const nx=Math.round((maxX-minX)/s),backRows=Math.ceil(ridge.back/s),nz=backRows+Math.ceil(ridge.front/s);
  const vertices=[];
  for(let i=0;i<=nx;i++)for(let j=0;j<=nz;j++){
    const x=minX+i*s+(hash(i,j,12)-.5)*s*.46;
    // Keep a row on the actual crest. An unaligned grid cuts off the
    // highest point and interpolates the two opposite pitches together.
    const offset=j===backRows?0:(j-backRows+(hash(i,j,13)-.5)*.46)*s;
    const z=crestAt(ridge,x)[0]+offset;
    vertices.push([x,ridgeHeight(ridge,x,z)-.7,z]);
  }
  const get=(i,j)=>vertices[i*(nz+1)+j];
  const positions=[],normals=[],colors=[],snow=[],indices=[];
  const base=rgb(ridge.base),rock=rgb(ridge.rock),light=rgb(ridge.light);
  const finish=new Map();
  function vertex(point,normal,tint,snowpack){
    const index=positions.length/3;
    positions.push(...point);normals.push(normal.x,normal.y,normal.z);
    colors.push(...tint);snow.push(...snowpack);
    return index;
  }
  function surface(p){
    if(finish.has(p))return finish.get(p);
    const [x,y,z]=p, span=ridge.cell*.55;
    const dx=ridgeHeight(ridge,x-span,z)-ridgeHeight(ridge,x+span,z);
    const dz=ridgeHeight(ridge,x,z-span)-ridgeHeight(ridge,x,z+span);
    const length=Math.hypot(dx,2*span,dz);
    const n=[dx/length,2*span/length,dz/length];
    const stratum=noise(x*.026+y*.017,z*.023,19);
    const tint=blend(blend(base,rock,smooth((y-9)/52)*(.48+.52*stratum)),light,(1-n[1])*.12);
    const drift=(noise(x*.042,z*.036,24)-.5)*24+n[2]*3.6;
    const adhesion=.48+.52*smooth((n[1]-.44)/.38);
    const snowpack=[smooth((y-ridge.snowline+drift)/17)*adhesion,
      smooth((y-8+drift*.52)/27)*adhesion];
    const normal=new THREE.Vector3(...n);
    const value={normal,tint,snowpack,index:vertex(p,normal,tint,snowpack)};
    finish.set(p,value);
    return value;
  }
  let cells=0;
  const origin=new THREE.Vector3(),edge=new THREE.Vector3(),face=new THREE.Vector3();
  const corrected=new THREE.Vector3();
  function tri(a,b,c){
    origin.fromArray(a);
    edge.fromArray(b).sub(origin);
    face.fromArray(c).sub(origin);
    face.crossVectors(edge,face).normalize();
    for(const point of [a,b,c]){
      const v=surface(point);
      // Only split the vertex when the sampled slope crosses the summit
      // onto the opposite face. The rest can share material and lighting.
      const agreement=v.normal.dot(face);
      if(agreement<=.08){
        corrected.copy(v.normal).addScaledVector(face,.15-agreement).normalize();
        indices.push(vertex(point,corrected,v.tint,v.snowpack));
      }else indices.push(v.index);
    }
  }
  for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
    const a=get(i,j),b=get(i,j+1),c=get(i+1,j+1),d=get(i+1,j);
    if(Math.max(a[1],b[1],c[1],d[1])<=-.69)continue;
    cells++;
    if(hash(i,j,31)>.5){tri(a,b,c);tri(a,c,d);}else{tri(a,b,d);tri(b,c,d);}
  }
  return {positions,normals,colors,snow,indices,cells};
}

// Place the high forest on the triangles the camera sees, including the
// irregular diagonals at a crest. The feet of each crown disappear into
// its own slope. No alpha cards or extra shadow/reflection passes.
export function buildTimberline({positions:p,indices},high) {
  const positions=[],colors=[],faces=[];
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i]*3,b=indices[i+1]*3,c=indices[i+2]*3;
    const step=high?4:7;
    for(let sample=0;sample<step;sample++){
      const u=Math.sqrt(hash(i,sample,29)),v=hash(i,sample,51);
      const point=k=>(1-u)*p[a+k]+u*((1-v)*p[b+k]+v*p[c+k]);
      const x=point(0),y=point(1),z=point(2);
      if(z>-69||Math.abs(x)>330||y<(high?29:16)||y>(high?82:49))continue;
      const stand=noise(x*.088,z*.114,41);
      if(stand*.61+hash(i,sample,77)*.51<(high?.51:.41))continue;
      const h=(1.35+hash(i,sample,14)*2.18)*(.81+stand*.41);
      const r=h*(.219+.136*hash(i,sample,18));
      const age=hash(i,sample,34),index=positions.length/3;
      for(let k=0;k<3;k++){
        const angle=k*2.094395+age*5.;
        positions.push(x+Math.sin(angle)*r,y-.79,z+Math.cos(angle)*r);
        colors.push(0,age,stand);
        faces.push(index+k,index+(k+1)%3,index+3);
      }
      positions.push(x+(age-.5)*.37,y+h,z);
      colors.push(1,age,stand);
    }
  }
  return {positions,colors,indices:faces};
}

function plantTimberline(group,data,high,uniforms){
  const crowns=buildTimberline(data,high);
  if(!crowns.indices.length)return;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(crowns.positions,3));
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(crowns.colors,3));
  geometry.setIndex(crowns.indices);
  const material=new THREE.ShaderMaterial({
    vertexColors:true,uniforms,defines:high?{SLATE:1}:{},
    vertexShader:`
      varying vec3 vP,vC;
      void main(){
        vP=position;vC=color;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float uDaylight,uWinter,uLowSun;
      uniform vec3 uSunDirection,uAirColor;
      varying vec3 vP,vC;
      void main(){
        vec3 n=normalize(cross(dFdx(vP),dFdy(vP)));
        vec3 ray=normalize(vP-cameraPosition);
        float low=pow(max(0.,dot(ray,uSunDirection)),18.)*uLowSun;
        float lit=smoothstep(.32,.96,n.x)*smoothstep(.45,1.,vC.r);
        float distanceFog=smoothstep(126.,304.,length(vP-cameraPosition));
        float frost=uWinter*smoothstep(.39,.93,vC.r);
        vec3 pine=mix(vec3(.014,.052,.063),vec3(.48,.61,.76),frost);
        pine*=.14+uDaylight*(.65+.64*vC.g+.28*vC.r);
        pine+=vec3(.298,.117,.021)*lit*uLowSun*(.25+vC.b);
        vec3 air=mix(uAirColor,vec3(.169,.129,.237),uLowSun);
        float veil=.102+distanceFog*.46;
        // A streak of vapour between the nearer and farther tree lines.
        float billow=4.*sin(vP.x*.088)+2.*cos(vP.z*.19)+sin(vP.x*.28);
        #ifdef SLATE
          float bank=exp(-abs(vP.y-51.-billow*.71)*.205);
        #else
          float bank=exp(-abs(vP.y-29.-billow*.67)*.227);
        #endif
        vec3 color=mix(pine,air,veil)+vec3(.064,.017,.014)*low;
        color=mix(color,mix(uAirColor*1.12,vec3(.934,.407,.277),uLowSun),bank*.57);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const trees=new THREE.Mesh(geometry,material);
  trees.name='Treeline / '+(high?'Slate':'Foothills');
  group.add(trees);
}

export function createMountainBackdrop(group,surfaces={},ridgeData=RIDGES.map(buildRidgeData)) {
  const layers=RIDGES.map((ridge,index)=>{
    const data=ridgeData[index];
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(data.positions,3));
    geometry.setAttribute('normal',new THREE.Float32BufferAttribute(data.normals,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(data.colors,3));
    geometry.setAttribute('aSnow',new THREE.Float32BufferAttribute(data.snow,2));
    geometry.setIndex(data.indices);geometry.computeBoundingSphere();
    const uniforms={
      uSurface:{value:ridge.spurs?surfaces.schist:surfaces.spruce},
      uAirColor:{value:new THREE.Color('#90a8bd')},uAirDensity:{value:CLEAR_AIR_DENSITY},
      uSun:{value:new THREE.Color('#ffb86f')},
      uSunDirection:{value:new THREE.Vector3(-.4,.5,-.7).normalize()},
      uLowSun:{value:0},uDaylight:{value:1},uWinter:{value:0},
    };
    const material=new THREE.ShaderMaterial({vertexColors:true,uniforms,fog:false,
      defines:{...(uniforms.uSurface.value?{RIDGE_TEXTURE:1}:{}),...(index===0?{ALPINE_ROCK:1}:index===1?{SLATE:1}:{})},
      vertexShader:`
        attribute vec2 aSnow;
        varying vec3 vTint,vNormal,vWorld;
        varying float vAirDepth;
        varying vec2 vSnow;
        void main(){
          vTint=color;vSnow=aSnow;
          vNormal=normalize(mat3(modelMatrix)*normal);
          vec4 world=modelMatrix*vec4(position,1.);
          vWorld=world.xyz;
          gl_Position=projectionMatrix*viewMatrix*world;
          vAirDepth=gl_Position.w;
        }`,
      fragmentShader:`
        uniform sampler2D uSurface;
        uniform vec3 uSun,uSunDirection;
        uniform float uDaylight,uWinter,uLowSun;
        ${AERIAL_PERSPECTIVE}
        varying float vAirDepth;
        varying vec3 vTint,vNormal,vWorld;
        varying vec2 vSnow;
        void main(){
          vec3 n=normalize(vNormal);
          #ifdef ALPINE_ROCK
            vec3 plane=normalize(cross(dFdx(vWorld),dFdy(vWorld)));
            float crease=.14+.5*(1.-smoothstep(.68,.98,dot(plane,n)));
            n=normalize(n+(.95+crease*1.46)*plane);
          #endif
          float groundPack=smoothstep(.42,.86,n.y)*.89;
          float snow=max(vSnow.x,max(vSnow.y,groundPack)*uWinter);
          vec3 snowColor=vec3(.73,.78,.83);
          // Faint, anti-aliased mineral seams on exposed rock walls.
          float layer=vWorld.y*.48+vWorld.x*.09-vWorld.z*.034;
          float seam=sin(layer)*.7+sin(layer*2.13+.8)*.3;
          float detail=(1.-smoothstep(.17,.70,fwidth(layer)))*(1.-abs(n.y));
          vec3 rock=vTint*(1.+seam*.025*detail);
          #ifdef RIDGE_TEXTURE
            vec2 slopeUV=vec2(vWorld.x+.38*vWorld.z,vWorld.y+.27*vWorld.z);
            float grain=dot(texture2D(uSurface,slopeUV*.035).rgb,vec3(.2126,.7152,.0722));
            float ledges=dot(texture2D(uSurface,slopeUV*vec2(.009,.021)).rgb,vec3(.2126,.7152,.0722));
            rock*=clamp(.56+grain*1.6+ledges*.72,.5,1.7);
            float strata=texture2D(uSurface,vec2(vWorld.x*.027+vWorld.y*.017,vWorld.y*.065+vWorld.z*.012)).g;
            float gully=sin(vWorld.x*.43-vWorld.z*.24+vWorld.y*.16+ledges*11.);
            float scour=(1.-smoothstep(.35,.92,n.y))*(.22*strata+.10*gully);
            snow=smoothstep(.13,.98,snow+(grain-.18)*.81+(ledges-.18)*.68-scour);
            snowColor*=.76+.23*smoothstep(.025,.38,grain)+.055*gully*(1.-n.y);
          #endif
          #ifdef ALPINE_ROCK
            // The bedding breaks through the steep headwall, then passes
            // under an unbroken snowfield as the pitch levels out.
            float bedding=vWorld.y*.17+vWorld.x*.059-vWorld.z*.097;
            float fault=sin(vWorld.x*.048+vWorld.z*.061)*.54;
            float shelf=.5+.5*sin(bedding+fault+sin(bedding*.43)*.72);
            float lee=dot(n.xz,vec2(.84,.54));
            float retention=smoothstep(.48,.79,n.y+lee*.075+(shelf-.5)*.15);
            float scree=smoothstep(4.,29.,vWorld.y);
            snow*=mix(1.,retention,scree);
            rock*=.83+.22*shelf;
          #endif
          // Broken light above the tree line. Lower shelves gather mist,
          // while facets facing the saddle catch the last warm sunlight.
          vec3 ray=normalize(vWorld-cameraPosition);
          float along=max(0.,dot(ray,uSunDirection));
          float haze=pow(along,18.)*uLowSun;
          float h=vWorld.y;
          vec3 key=normalize(mix(uSunDirection,vec3(.94,.32,-.34),uLowSun));
          float direct=smoothstep(.31,.76,dot(n,key));
          float headwall=smoothstep(28.,86.,h);
          #ifdef ALPINE_ROCK
            // Wind scours the rock buttresses into dark, steep ribs. Break up
            // the snowline at two scales, with snow collecting in the chutes.
            vec2 face=vec2(vWorld.x*.82-vWorld.z*.51,h);
            float joint=face.x*.72-face.y*.21+1.3*sin(face.y*.16+face.x*.04);
            float faultLine=sin(joint)+.63*sin(joint*2.3+.38*face.y);
            float ice=smoothstep(.29,.84,headwall+.55*(n.y-.63)-.22*n.x+faultLine*.123);
            float cracks=smoothstep(.75,1.46,faultLine)*(1.-smoothstep(.37,.93,n.y));
            snow=max(snow*.72,ice)*smoothstep(.23,.72,n.y+.11*faultLine)*(1.-cracks);
            rock*=vec3(.72,.71,.96)*(.87+.13*sin(joint*3.));
            direct*=.56+.44*smoothstep(-.92,.61,faultLine);
            // Keep a broad violet lee side under the summit, and let the
            // high snow on the east shoulders take the last direct light.
            float shoulder=sin(vWorld.x*.101-vWorld.z*.052+.41);
            direct*=smoothstep(69.,116.,h+12.*n.x)*(.7+.3*shoulder);
            snow*=.55+.45*smoothstep(65.,118.,h);
          #else
            direct*=.086;
            rock*=vec3(.29,.53,.69);
          #endif
          vec3 base=mix(rock,snowColor,snow);
          vec3 ambient=mix(vec3(.052,.093,.21),vec3(.55,.73,.96),uDaylight);
          ambient*=mix(vec3(1.),vec3(.38,.53,1.28),uLowSun);
          vec3 c=base*ambient*(.39+.61*max(n.y,0.));
          c+=base*mix(uSun,vec3(1.86,.641,.175),uLowSun)*direct*(.29+uDaylight*2.6)*(.29+.71*headwall);
          float summit=smoothstep(67.,106.,h);
          c=throughLakeAir(c,vAirDepth*(.83-.51*summit),h);
          float billow=4.*sin(vWorld.x*.088)+2.*cos(vWorld.z*.19)+sin(vWorld.x*.28);
          #ifdef ALPINE_ROCK
            float mistLevel=clamp(vAirDepth*.203,32.,86.);
            float vapor=exp(-abs(h-mistLevel-billow)*.118);
            float density=(.04+.352*vapor)*(1.-summit);
          #elif defined(SLATE)
            float vapor=exp(-abs(h-51.-billow*.71)*.205);
            float density=.036+.56*vapor;
            c=mix(c,vec3(.068,.064,.112),uLowSun*.83);
          #else
            float vapor=exp(-abs(h-29.-billow*.67)*.227);
            float density=.026+.63*vapor;
          #endif
          vec3 mist=mix(uAirColor*1.32,vec3(.934,.407,.277),uLowSun);
          c=mix(c,mist,density);
          c+=vec3(.125,.044,.021)*haze*(.086+vapor)+vec3(1.,.215,.022)*pow(along,296.)*uLowSun*.62;
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const mesh=new THREE.Mesh(geometry,material);
    mesh.name='Horizon / '+ridge.name;
    group.add(mesh);
    if(index>0)plantTimberline(group,data,index===1,uniforms);
    return uniforms;
  });
  return {
    update(env){
      for(const u of layers){
        u.uAirColor.value.copy(env.fog);
        u.uAirDensity.value=env.airDensity;
        if(env.sun)u.uSun.value.copy(env.sun);
        if(env.sunDirection)u.uSunDirection.value.copy(env.sunDirection);
        u.uDaylight.value=env.daylight??1;
        u.uLowSun.value=(env.twilight??0)*u.uDaylight.value;
        u.uWinter.value=env.season==='winter'?1:0;
      }
    },
  };
}

export function emitBroadleaf(box,rand,x,y,z,scale=1) {
  const r=s=>rand(x,z,s), h=(4.4+r(94)*1.9)*scale;
  const width=(1.3+r(541)*.65)*scale;
  const tilt=(r(542)-.5)*.14;
  box('bark',x,y+h*.49,z,.24*scale,h,.27*scale,.95,0,tilt);
  const cx=x-Math.sin(tilt)*h*.48;
  for(let i=0;i<5;i++){
    const a=i*2.39996+r(550+i)*.7;
    const reach=width*(.54+r(560+i)*.8);
    const dy=h*(.23+r(570+i)*.24);
    const root=y+h*(.47+.06*i);
    const endX=cx+Math.cos(a)*reach,endZ=z-Math.sin(a)*reach;
    const len=Math.hypot(reach,dy);
    box('bark',(cx+endX)/2,root+dy/2,(z+endZ)/2,.13*scale,len,.13*scale,.92,a,-Math.atan2(reach,dy));
    const size=(1.76+r(612+i)*1.12)*scale;
    const sy=size*(.73+r(583+i)*.45);
    // The spray root is 0.48 units below its origin. Both batches meet
    // the exact tip of the parent bough, including the leafless winter view.
    const spray=[endX,root+dy+sy*.48,endZ,size*1.29,sy,size, .87+r(650+i)*.25,a];
    box('twig',...spray);
    box(i%3?'leaf':'leafLight',...spray);
  }
}
