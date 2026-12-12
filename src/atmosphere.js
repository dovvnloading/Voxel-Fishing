import * as THREE from 'three';
import { SKY_VERTEX, SKY_FRAGMENT } from './sky.js';

const clamp = THREE.MathUtils.clamp;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const color = (s) => new THREE.Color(s);
// The basin compresses several kilometres of scenery into a few hundred
// scene units. Native scene fog and both landscape shaders use this scale.
export const CLEAR_AIR_DENSITY = .00225;

export const AERIAL_PERSPECTIVE = `
  uniform vec3 uAirColor;
  uniform float uAirDensity;
  vec3 throughLakeAir(vec3 radiance, float viewDepth, float elevation) {
    // The higher crags rise above the denser valley air. The shore, trees
    // and low ridges follow the same exp-squared law as the lake surface.
    float highAir = smoothstep(26., 115., elevation);
    float optical = max(0., viewDepth) * uAirDensity * (1. - .20 * highAir);
    return mix(uAirColor, radiance, exp(-optical * optical));
  }`;
const palette = {
  dawn: { zenith: '#3f679d', horizon: '#f6b49c', fog: '#718da8', sun: '#ffbd89', water: '#215d65' },
  day: { zenith: '#337caf', horizon: '#c1e2e4', fog: '#789eac', sun: '#fff1ce', water: '#176d78' },
  golden: { zenith: '#275796', horizon: '#ff9578', fog: '#797095', sun: '#ffb467', water: '#087e82' },
  night: { zenith: '#09192f', horizon: '#294b69', fog: '#213f59', sun: '#a9c7ff', water: '#102e47' },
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
  // The sun sets over the saddle between Slate and the Glacial Divide.
  const bearing=-.835-.56*Math.cos(angle);
  // Slow the descent over the pass, then continue below the horizon.
  // This lets a whole cast play out before the disc slips behind the ridge.
  const sunset=smooth(15.5,17.45,hour)*(1-smooth(18.35,19.65,hour));
  const elevation=THREE.MathUtils.lerp(Math.max(-.2,.104+.75*Math.sin(angle)),.206+.026*(17.5-hour),sunset);
  const solarDirection=new THREE.Vector3(Math.sin(bearing),elevation,-Math.cos(bearing)).normalize();
  const moonDirection = new THREE.Vector3(-.48, .30, -.94).normalize();
  const sunDirection = solarDirection.clone().lerp(moonDirection, smooth(.15, .88, night)).normalize();
  const twilight = Math.max(
    smooth(4.6, 6.2, hour) * (1 - smooth(7.0, 9.0, hour)),
    smooth(15.2, 17.4, hour) * (1 - smooth(18.6, 20.5, hour))
  );
  if (season === 'winter') { p.fog.lerp(color('#c4dce3'), daylight * 0.14); p.water.lerp(color('#3d7180'), 0.25); }
  // Skylight cools the air between ridges. At low sun the valley picks up
  // a little horizon light, strongest at dawn and dusk.
  p.fog.lerp(p.zenith, .16).lerp(p.horizon, .035 + .05 * twilight);
  const airDensity = CLEAR_AIR_DENSITY * (1 + .12 * twilight + (season === 'winter' ? .14 : 0));
  return { ...p, airDensity, daylight, night, twilight, solarDirection, moonDirection, sunDirection, period: getPeriod(hour), season, hour, wind: 0.35 };
}

// Continuous across period labels and midnight; widths are world-space
// azimuth radians and vertical direction-cosine height, not screen pixels.
export function auroraParameters(night) {
  const visible = smooth(.40, .92, night);
  return {
    halfWidth: .24 + .12 * visible,
    height: .056 + .026 * visible,
    intensity: .078 * visible,
  };
}

export function createAtmosphere(scene) {
  const aurora = auroraParameters(0);
  const uniforms = {
    uTime: { value: 0 }, uNight: { value: 0 }, uDaylight: { value: 1 },
    uTwilight: { value: 0 }, uQuality: { value: 1 },
    uAuroraHalfWidth: { value: aurora.halfWidth }, uAuroraHeight: { value: aurora.height },
    uAuroraIntensity: { value: aurora.intensity },
    uZenith: { value: color('#82adb4') }, uHorizon: { value: color('#f3d1a5') },
    uAirColor: { value: color('#90a8bd') },
    uSun: { value: color('#ffb86f') },
    uSolarDirection: { value: new THREE.Vector3(-.5,.6,-.5).normalize() },
    uMoonDirection: { value: new THREE.Vector3(-.48,.30,-.94).normalize() },
  };
  const sky = new THREE.Mesh(new THREE.SphereGeometry(750, 32, 20), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms,
    vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT,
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
  sun.shadow.normalBias = 0.12; sun.shadow.bias = -0.0003;
  sun.shadow.radius = 3;
  sun.target.position.set(0, 0, -20);
  scene.add(sun, sun.target);
  const fill = new THREE.DirectionalLight('#ffd7a1', 1.0);
  fill.position.set(78, 48, 30);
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
  })); fireflies.frustumCulled=false; scene.add(fireflies);

  const weatherCount=170;
  const weatherPositions=new Float32Array(weatherCount*3);
  const weatherSeeds=new Float32Array(weatherCount*3);
  for(let i=0;i<weatherCount;i++) weatherSeeds.set([(random()-.5)*140,random()*45,(random()-.5)*100],i*3);
  const weatherGeo=new THREE.BufferGeometry(); weatherGeo.setAttribute('position',new THREE.BufferAttribute(weatherPositions,3));
  const weatherMaterial=new THREE.PointsMaterial({color:'#fff6df',size:.14,transparent:true,opacity:.4,depthWrite:false});
  const weather=new THREE.Points(weatherGeo,weatherMaterial);
  weather.name='Seasonal weather';weather.frustumCulled=false;scene.add(weather);


  // The world is built after the atmosphere. Install a local grade on its
  // two named emissive batches at the first update that can see them.
  // Preserve the world's day/night emissive animation and actual point
  // lights: grade the visible glass radiance, not the light cast on scenery.
  const gradedFixtures = new Set();
  function gradeFixtures() {
    if (gradedFixtures.size === 2) return;
    for (const name of ['lantern', 'window']) {
      if (gradedFixtures.has(name)) continue;
      const material = scene.getObjectByName('Landscape / ' + name)?.material;
      if (!material?.isMeshStandardMaterial) continue;
      const emissiveScale = name === 'lantern' ? .30 : .34;
      const previousCompile = material.onBeforeCompile;
      const previousKey = material.customProgramCacheKey();
      material.onBeforeCompile = function(shader, renderer) {
        previousCompile.call(this, shader, renderer);
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <emissivemap_fragment>',
            '#include <emissivemap_fragment>\n totalEmissiveRadiance *= ' + emissiveScale + ';')
          .replace('#include <opaque_fragment>', `
            // A hue-preserving soft shoulder on the combined diffuse,
            // specular and emissive HDR radiance, before tone mapping.
            float fixturePeak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
            if (fixturePeak > .65) {
              float over = fixturePeak - .65;
              float shoulder = .65 + .55 * over / (.55 + over);
              outgoingLight *= shoulder / fixturePeak;
            }
            #include <opaque_fragment>`);
      };
      material.customProgramCacheKey = () => previousKey + '|fixture-grade-' + emissiveScale;
      material.needsUpdate = true;
      gradedFixtures.add(name);
    }
  }

  return {
    sun, sky,
    setQuality(quality){ uniforms.uQuality.value=quality==='high'?1:quality==='balanced'?.5:0; },
    update(t,dt,env){
      gradeFixtures();
      const aurora = auroraParameters(env.night);
      uniforms.uAuroraHalfWidth.value=aurora.halfWidth;
      uniforms.uAuroraHeight.value=aurora.height;
      uniforms.uAuroraIntensity.value=aurora.intensity;
      uniforms.uTime.value=t;
      uniforms.uNight.value=env.night;
      uniforms.uDaylight.value=env.daylight;
      uniforms.uZenith.value.copy(env.zenith); uniforms.uHorizon.value.copy(env.horizon);
      uniforms.uSun.value.copy(env.sun);
      uniforms.uSolarDirection.value.copy(env.solarDirection);
      uniforms.uMoonDirection.value.copy(env.moonDirection);
      uniforms.uTwilight.value=env.twilight;
      sun.color.copy(env.sun); sun.intensity=.28+env.daylight*(3.6+env.twilight*5.7);
      // Lift the grazing key above the surrounding bank to light the pier.
      sun.position.copy(env.sunDirection);
      sun.position.y=Math.max(.34,sun.position.y);
      sun.position.normalize().multiplyScalar(130).add(sun.target.position);
      ambient.color.copy(env.zenith).lerp(color('#c8e4f5'),.63);
      ambient.groundColor.set(env.season==='winter'?(env.night>.5?'#576f88':'#b9c8d7'):(env.night>.5?'#263b4a':'#3c5244')); ambient.intensity=.86+env.daylight*.72;
      const dusk=env.daylight*env.twilight;
      fill.position.set(78,48-12*dusk,30-69*dusk);
      fill.color.copy(env.sun).lerp(color('#d5e7ff'),.42-.27*dusk);
      fill.intensity=.46+env.daylight*1.44+1.25*dusk;
      scene.fog.color.copy(env.fog);
      scene.fog.density = env.airDensity;
      uniforms.uAirColor.value.copy(env.fog);
      const fireflyOpacity=Math.max(env.night,env.twilight*.63)*(env.season==='winter'?0:.92);
      fireflies.material.uniforms.uOpacity.value=fireflyOpacity;
      fireflies.visible=fireflyOpacity>.01;
      for(let i=0;i<fireflyCount;i++){
        const j=i*3,k=i*4;
        positions[j]=seeds[k]+Math.sin(t*.22+seeds[k+3])*2;
        positions[j+1]=seeds[k+1]+Math.sin(t*.7+seeds[k+3])*.55;
        positions[j+2]=seeds[k+2]+Math.cos(t*.18+seeds[k+3])*2;
      }
      particleGeo.attributes.position.needsUpdate=true;
      const snow=env.season==='winter', spring=env.season==='spring', autumn=env.season==='autumn';
      weather.visible=snow||spring||autumn;
      if(!weather.visible)return;
      weatherMaterial.color.set(snow?'#e5f5ff':spring?'#ffd0d1':autumn?'#edb467':'#fff1be');
      weatherMaterial.size=snow?.21:spring?.16:autumn?.18:.075;
      weatherMaterial.opacity=(snow?.7:spring?.52:autumn?.52:.35)*(.4+env.daylight*.6);
      for(let i=0;i<weatherCount;i++){
        const j=i*3;
        weatherPositions[j]=((weatherSeeds[j]+70+t*.14+Math.sin(t*.16+i)*2)%140+140)%140-70;
        weatherPositions[j+1]=((weatherSeeds[j+1]-t*(snow?.6:autumn?.5:spring?.3:.07))%40+40)%40;
        weatherPositions[j+2]=weatherSeeds[j+2]+Math.sin(t*.12+i)*1.7;
      }
      weatherGeo.attributes.position.needsUpdate=true;
    },
  };
}
