import * as THREE from 'three';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const color = (s) => new THREE.Color(s);
const palette = {
  dawn: { zenith: '#779eb2', horizon: '#edc9ab', fog: '#aabfc0', sun: '#ffb573', water: '#1c6868' },
  day: { zenith: '#4a9bbb', horizon: '#d6e4cb', fog: '#adc8bf', sun: '#fff1ce', water: '#14877c' },
  golden: { zenith: '#5c9daa', horizon: '#f3d1a5', fog: '#b6c0ad', sun: '#ffb86f', water: '#1d7770' },
  night: { zenith: '#071326', horizon: '#24465b', fog: '#233e4e', sun: '#a9c7ff', water: '#0d3446' },
};

export function getPeriod(hour) {
  return hour >= 5 && hour < 8 ? 'dawn' : hour >= 8 && hour < 16 ? 'day' : hour >= 16 && hour < 19.5 ? 'golden' : 'night';
}

export function lightingAt(hour, season = 'summer') {
  const daylight = smooth(4.7, 7.5, hour) * (1 - smooth(17.8, 20.3, hour));
  const night = 1 - daylight;
  const anchors = [[0,'night'],[4.2,'night'],[6.5,'dawn'],[9,'day'],[14,'day'],[17,'golden'],[20.5,'night'],[24,'night']];
  const index = Math.max(0, anchors.findIndex((entry, i) => i < anchors.length - 1 && hour >= entry[0] && hour <= anchors[i + 1][0]));
  const [start, a] = anchors[index], [end, b] = anchors[index + 1];
  const f = smooth(start, end, hour);
  const p = {};
  for (const key of Object.keys(palette.day)) p[key] = color(palette[a][key]).lerp(color(palette[b][key]), f);
  const angle = ((hour - 6) / 12) * Math.PI;
  const sunDirection = new THREE.Vector3(-Math.cos(angle) * 0.6 - 0.8, Math.max(0.12, Math.sin(angle)), -0.7).normalize();
  sunDirection.lerp(new THREE.Vector3(-0.35, 0.55, -0.65).normalize(), smooth(.15, .88, night)).normalize();
  if (season === 'winter') { p.fog.lerp(color('#c4dce3'), daylight * 0.14); p.water.lerp(color('#3d7180'), 0.25); }
  return { ...p, daylight, night, sunDirection, period: getPeriod(hour), season, hour, wind: 0.35 };
}

export function createAtmosphere(scene) {
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 }, uDaylight: { value: 1 },
    uZenith: { value: color('#82adb4') }, uHorizon: { value: color('#f3d1a5') },
    uSun: { value: color('#ffb86f') }, uSunDirection: { value: new THREE.Vector3(-0.5, 0.6, -0.5) },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(750, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: `varying vec3 vDirection; void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec3 vDirection;
      uniform float uTime,uNight,uDaylight;
      uniform vec3 uZenith,uHorizon,uSun,uSunDirection;
      float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
      float fbm(vec2 p){float f=0.;f+=noise(p)*.5;p=p*2.07+11.3;f+=noise(p)*.25;p=p*2.03+9.4;f+=noise(p)*.125;p=p*2.01;f+=noise(p)*.0625;return f;}
      void main(){
        vec3 d=normalize(vDirection);
        float h=max(d.y,0.);
        vec3 col=mix(uHorizon,uZenith,pow(smoothstep(-.025,.29,d.y),.65));
        float s=max(dot(d,uSunDirection),0.);
        col+=uSun*pow(s,14.)*.21*uDaylight;
        col+=uSun*pow(s,360.)*.38*uDaylight;
        col+=uSun*smoothstep(.99935,.99975,s)*2.3*uDaylight;
        vec2 q=d.xz/(max(d.y,.015)+.22)*2.;
        q.x+=uTime*.003;
        float n=fbm(q*1.3);
        float cloud=smoothstep(.49,.68,n)*smoothstep(-.03,.09,d.y)*(1.-smoothstep(.68,1.,d.y));
        vec3 cloudColor=mix(uHorizon,vec3(.99,.95,.84),.63)*(.6+uDaylight*.4);
        col=mix(col,cloudColor,cloud*.64*(1.-uNight*.82));
        vec2 uv=vec2(atan(d.x,d.z)/6.283185+.5,asin(d.y)/3.141592+.5);
        vec2 grid=uv*vec2(840.,420.); vec2 cell=floor(grid), p=fract(grid)-.5;
        float starSeed=hash(cell);
        float star=pow(max(0.,1.-length(p)*3.8),5.)*step(.983,starSeed);
        star*=.6+.4*sin(uTime*.65+starSeed*300.);
        float star2=pow(max(0.,1.-length(fract(uv*vec2(330.,165.))-.5)*4.),6.)*step(.995,hash(floor(uv*vec2(330.,165.))));
        col+=vec3(.69,.83,1.)*(star*2.+star2*3.5)*uNight*smoothstep(.02,.12,d.y);
        float az=atan(d.x,d.z);
        float curtain=.045+sin(az*2.6+uTime*.025)*.025+sin(az*5.9-uTime*.018)*.012;
        float y=d.y-curtain;
        float ribbon=exp(-max(0.,y)*14.)*smoothstep(-.015,.012,y);
        float streak=noise(vec2(az*140.+uTime*.2,0.))*0.55+noise(vec2(az*31.,uTime*.04))*.45;
        float aurora=ribbon*streak*smoothstep(-.04,.055,d.y)*(1.-smoothstep(.52,.67,d.y));
        vec3 auroraColor=mix(vec3(.12,.85,.57),vec3(.33,.21,.7),smoothstep(.035,.23,y));
        col+=auroraColor*aurora*.72*uNight*uNight;
        float moon=dot(d,normalize(vec3(-.28,.14,-.95)));
        col+=vec3(.65,.8,1.)*pow(max(0.,moon),55.)*.06*uNight;
        col+=vec3(.74,.84,1.)*smoothstep(.9995,.9997,moon)*1.5*uNight;
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.renderOrder = -20;
  scene.add(sky);

  const ambient = new THREE.HemisphereLight('#cee9e9', '#405b47', 2.2);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight('#ffdb9a', 3.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -72; sun.shadow.camera.right = 72;
  sun.shadow.camera.top = 72; sun.shadow.camera.bottom = -72;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 260;
  sun.shadow.normalBias = 0.045; sun.shadow.bias = -0.00015;
  sun.shadow.radius = 3;
  sun.target.position.set(0, 0, -20);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#9bd5cf', 0.6);
  fill.position.set(60, 35, 25);
  scene.add(fill);

  const fireflyCount = 90;
  const positions = new Float32Array(fireflyCount * 3);
  const seeds = new Float32Array(fireflyCount * 4);
  let rng = 1844;
  const random = () => { rng = (rng * 1664525 + 1013904223) >>> 0; return rng / 4294967296; };
  for (let i=0;i<fireflyCount;i++){
    seeds.set([(random()-.5)*130,random()*6+.8,(random()-.5)*85,random()*Math.PI*2],i*4);
  }
  const particleGeo = new THREE.BufferGeometry(); particleGeo.setAttribute('position',new THREE.BufferAttribute(positions,3));
  const fireflies = new THREE.Points(particleGeo, new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, blending:THREE.AdditiveBlending,
    uniforms:{uOpacity:{value:0},uScale:{value:1}},
    vertexShader:`uniform float uScale;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(150./-mv.z,1.5,5.)*uScale;gl_Position=projectionMatrix*mv;}`,
    fragmentShader:`uniform float uOpacity;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(1.,.89,.46,pow(max(0.,1.-d),1.5)*uOpacity);}`,
  })); scene.add(fireflies);

  const weatherCount=170;
  const weatherPositions=new Float32Array(weatherCount*3);
  const weatherSeeds=new Float32Array(weatherCount*3);
  for(let i=0;i<weatherCount;i++) weatherSeeds.set([(random()-.5)*140,random()*45,(random()-.5)*100],i*3);
  const weatherGeo=new THREE.BufferGeometry(); weatherGeo.setAttribute('position',new THREE.BufferAttribute(weatherPositions,3));
  const weatherMaterial=new THREE.PointsMaterial({color:'#fff6df',size:.14,transparent:true,opacity:.4,depthWrite:false});
  const weather=new THREE.Points(weatherGeo,weatherMaterial); scene.add(weather);

  return {
    sun, sky,
    update(t,dt,env){
      uniforms.uTime.value=t;
      uniforms.uNight.value=env.night;
      uniforms.uDaylight.value=env.daylight;
      uniforms.uZenith.value.copy(env.zenith); uniforms.uHorizon.value.copy(env.horizon);
      uniforms.uSun.value.copy(env.sun); uniforms.uSunDirection.value.copy(env.sunDirection);
      sun.color.copy(env.sun); sun.intensity=.38+env.daylight*3.4;
      sun.position.copy(env.sunDirection).multiplyScalar(130).add(sun.target.position);
      ambient.color.copy(env.horizon).lerp(color('#b6d9e2'),.35);
      ambient.groundColor.set(env.night>.5?'#263b4a':'#405a41'); ambient.intensity=.6+env.daylight*.95;
      fill.intensity=.24+env.daylight*.35;
      scene.fog.color.copy(env.fog);
      fireflies.material.uniforms.uOpacity.value=env.night*.92;
      for(let i=0;i<fireflyCount;i++){
        const j=i*3,k=i*4;
        positions[j]=seeds[k]+Math.sin(t*.22+seeds[k+3])*2;
        positions[j+1]=seeds[k+1]+Math.sin(t*.7+seeds[k+3])*.55;
        positions[j+2]=seeds[k+2]+Math.cos(t*.18+seeds[k+3])*2;
      }
      particleGeo.attributes.position.needsUpdate=true;
      const snow=env.season==='winter', spring=env.season==='spring', autumn=env.season==='autumn';
      weatherMaterial.color.set(snow?'#e5f5ff':spring?'#ffd0d1':autumn?'#edb467':'#fff1be');
      weatherMaterial.size=snow?.21:spring?.16:autumn?.18:.075;
      weatherMaterial.opacity=(snow?.7:spring?.52:autumn?.52:.35)*(.4+env.daylight*.6);
      for(let i=0;i<weatherCount;i++){
        const j=i*3;
        weatherPositions[j]=weatherSeeds[j]+Math.sin(t*.16+i)*2+t*.06%12;
        weatherPositions[j+1]=((weatherSeeds[j+1]-t*(snow?.6:autumn?.5:spring?.3:.07))%40+40)%40;
        weatherPositions[j+2]=weatherSeeds[j+2]+Math.sin(t*.12+i)*1.7;
      }
      weatherGeo.attributes.position.needsUpdate=true;
    },
  };
}
