// One sky dome, one draw call. All directions are world-space rays so the
// celestial bodies and cloud layers also stay coherent in the lake reflection.
export const SKY_VERTEX = `
  varying vec3 vSkyWorld;
  void main(){
    vec4 world=modelMatrix*vec4(position,1.);
    vSkyWorld=world.xyz;
    gl_Position=projectionMatrix*viewMatrix*world;
  }`;

export const SKY_FRAGMENT = `
  varying vec3 vSkyWorld;
  uniform float uTime,uNight,uDaylight,uTwilight,uQuality;
  uniform float uAuroraHalfWidth,uAuroraHeight,uAuroraIntensity;
  uniform vec3 uZenith,uHorizon,uSun,uSolarDirection,uMoonDirection,uAirColor;
  const float PI=3.14159265359;
  float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453123);}
  float valueNoise(vec2 p){
    vec2 i=floor(p),f=fract(p);
    f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),
               mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);
  }
  float fbm(vec2 p){
    mat2 rot=mat2(.80,.60,-.60,.80);
    float n=valueNoise(p)*.54;
    p=rot*p*2.03+vec2(12.1,7.3);n+=valueNoise(p)*.27;
    p=rot*p*2.01+vec2(5.7,13.4);n+=valueNoise(p)*.135;
    // Normalize energy across graphics tiers: quality changes detail,
    // not whether the sky appears overcast.
    if(uQuality>.5){p=rot*p*2.02+8.7;n+=valueNoise(p)*.0675;return n/1.0125;}
    return n/.945;
  }
  float cloudDensity(vec2 p){
    float warp=valueNoise(p*.51+17.4)-.5;
    vec2 q=p+vec2(warp*.86,warp*.42);
    float body=fbm(q);
    if(uQuality>.5){
      float curls=valueNoise(q*4.3+vec2(8.,17.));
      body+=(curls-.5)*.055+(fbm(q*5.75+vec2(2.,4.))-.5)*.075;
    }
    return body;
  }
  vec3 starfield(vec3 d){
    vec2 uv=vec2(atan(d.x,-d.z)/(2.*PI)+.5,asin(clamp(d.y,-1.,1.))/PI+.5);
    vec2 grid=uv*vec2(520.,260.),cell=floor(grid);
    float seed=hash(cell);
    vec2 offset=vec2(hash(cell+13.7),hash(cell+29.1))*.66+.17;
    float radius=mix(.045,.125,pow(hash(cell+41.7),4.));
    float pixel=max(length(fwidth(grid)),.001);
    float dist=length(fract(grid)-offset);
    float core=1.-smoothstep(radius,radius+max(.015,pixel*.65),dist);
    float energy=pow(radius/max(radius,pixel*.55),2.);
    float glow=exp(-dist*dist/max(.001,radius*radius*5.))*.15;
    float sparkle=.90+.10*sin(uTime*.48+seed*628.);
    vec3 tint=mix(vec3(.72,.85,1.),vec3(1.,.78,.52),hash(cell+57.2));
    return tint*(core+glow)*energy*step(.965,seed)*sparkle*(.55+2.0*pow(hash(cell+8.4),5.));
  }
  vec3 auroraRibbon(float az,float y,float offset){
    float phase=az*2.5+offset*7.;
    // A low, shallow curtain above the northern ridge, not a zenith wash.
    float base=.294+offset+sin(phase+uTime*.014)*.018
              +sin(az*6.8+offset*18.-uTime*.012)*.009;
    float h=y-base;
    float edge=smoothstep(-.014,.006,h);
    float falloff=exp(-max(h,0.)*20.);
    float flow=az+sin(az*8.+offset*6.+uTime*.013)*.026;
    float fold=valueNoise(vec2(flow*38.+offset*29.,uTime*.021))*.62
              +valueNoise(vec2(flow*96.-uTime*.028,offset*42.))*.38;
    float striation=pow(fold,1.5);
    if(uQuality>.5)striation=mix(striation,pow(valueNoise(vec2(flow*148.,offset*46.+uTime*.022)),2.),.21);
    // Both ribbons share a finite azimuth envelope, including on low quality.
    float arcs=1.-smoothstep(uAuroraHalfWidth*.5,uAuroraHalfWidth,abs(az+.7));
    float top=1.-smoothstep(uAuroraHeight*.30,uAuroraHeight,h);
    float hem=exp(-abs(h)*100.)*.14;
    vec3 tint=mix(vec3(.025,.54,.26),vec3(.26,.16,.48),smoothstep(.012,uAuroraHeight*.8,h));
    return tint*(falloff+hem)*edge*top*(.20+.80*striation)*arcs;
  }
  void main(){
    vec3 d=normalize(vSkyWorld-cameraPosition);
    float y=d.y;
    float altitude=pow(smoothstep(-.02,.375,y),.86);
    float solar=max(dot(d,uSolarDirection),0.);
    float lunar=max(dot(d,uMoonDirection),0.);
    float night=uNight*uNight;
    vec3 col=mix(uHorizon,uZenith,altitude);
    float sunset=uTwilight*(1.-night);
    vec3 dusk=mix(vec3(1.58,.345,.096),vec3(.286,.198,.347),smoothstep(.096,.229,y));
    dusk=mix(dusk,vec3(.026,.117,.359),smoothstep(.164,.301,y));
    col=mix(col,dusk,sunset);
    // Deep zenith, luminous horizon, no global saturation filter.
    col*=1.-smoothstep(.08,.62,y)*(.13+.09*night);

    // A warm circumsolar aureole, a narrow horizon band, and cooler antisolar air.
    float horizon=exp(-abs(y-.045)*13.);
    float warm=pow(solar,7.)*horizon*uTwilight;
    col+=uSun*(pow(solar,28.)*.045+pow(solar,260.)*.08)*uDaylight;
    col+=vec3(.34,.115,.026)*warm*.66;
    col=mix(col,col+vec3(.095,.036,.065)*horizon,uTwilight*(1.-solar)*.52);
    float solarDisc=smoothstep(.99978,.99986,solar);
    float aureole=pow(solar,32.)*.118+pow(solar,142.)*.472+pow(solar,830.)*.68+pow(solar,3300.)*1.03;
    col+=vec3(2.04,.388,.014)*aureole*sunset;
    col+=vec3(8.,5.7,1.64)*solarDisc*uDaylight;

    // Stable, antialiased stars and a restrained diffuse galactic band.
    if(uNight>.015 && y>-.025){
      float visible=smoothstep(.015,.13,y)*night;
      col+=starfield(d)*visible;
      if(uQuality>.5){
        float band=exp(-abs(dot(d,normalize(vec3(.68,.31,.66))))*8.);
        float dust=fbm(d.xz*8.+d.y*5.);
        col+=vec3(.07,.09,.13)*band*dust*visible*.32;
      }
      if(uAuroraIntensity>0.){
        float az=atan(d.x,-d.z);
        vec3 aurora=auroraRibbon(az,y,0.);
        if(uQuality>.1)aurora=mix(aurora,auroraRibbon(az,y,.027),.28);
        float curtainGap=smoothstep(.22,.71,valueNoise(vec2(az*3.7+4.,.6)));
        col+=aurora*uAuroraIntensity*4.7*(.21+.79*curtainGap);
      }

      // The visible moon uses exactly the same direction as the night light.
      vec3 right=normalize(cross(vec3(0.,1.,0.),uMoonDirection));
      vec3 up=cross(uMoonDirection,right);
      vec2 m=vec2(dot(d,right),dot(d,up))/.021;
      float mr=length(m);
      float moonMask=(1.-smoothstep(.94,1.04,mr))*step(.998,lunar);
      float mare=fbm(m*3.8+vec2(4.2,7.1));
      float maria=smoothstep(.29,.61,mare);
      float crater=valueNoise(m*17.+9.6);
      float lunarDetail=.50+.40*maria+.045*crater;
      float limb=.74+.26*sqrt(max(0.,1.-mr*mr));
      col+=vec3(.40,.58,.90)*(pow(lunar,110.)*.016+pow(lunar,1100.)*.028)*night;
      // Leave headroom before the shared filmic output pass; the maria
      // and limb should remain readable rather than converge on white.
      col=mix(col,vec3(.86,.92,1.)*lunarDetail*limb*1.05,moonMask*night);
    }

    // Two altitude-separated cloud fields. Perspective projection makes
    // distant clouds compress toward the horizon rather than slide on a dome.
    if(y>-.025){
      float cloudHorizon=smoothstep(-.015,.065,y);
      if(uQuality>.1){
        vec2 cirrus=d.xz/(max(y,0.)+.24);
        cirrus=vec2(cirrus.x*.75+cirrus.y*.31,cirrus.y*2.35-cirrus.x*.4);
        float wisps=fbm(cirrus+vec2(uTime*.0015,-uTime*.0008));
        float veil=smoothstep(.55,.76,wisps)*cloudHorizon*(1.-smoothstep(.72,.98,y));
        vec3 ice=mix(vec3(.57,.70,.81),uSun,.28+uTwilight*.34);
        ice=mix(ice,vec3(.065,.11,.17),night);
        col=mix(col,ice,veil*.34*(1.-night*.69));
      }
      vec2 cloudPlane=d.xz/(max(y,0.)+.155);
      vec2 q=vec2(dot(cloudPlane,vec2(4.45,-1.83)),dot(cloudPlane,vec2(5.22,12.1)));
      q+=vec2(uTime*.0030,uTime*.0011);
      float density=cloudDensity(q);
      // Convert density to optical depth instead of painting a flat mask.
      float coverage=smoothstep(.55,.68,density);
      float optical=1.-exp(-coverage*1.27);
      float cloud=optical*cloudHorizon*(1.-smoothstep(.68,.97,y));
      if(cloud>.002){
        vec2 lightDir=mix(uSolarDirection.xz,uMoonDirection.xz,night);
        float towardLight=cloudDensity(q+lightDir*.22);
        float silver=clamp(.34+(density-towardLight)*4.2+(1.-coverage)*.20,0.,1.);
        float rim=pow(1.-coverage,2.)*pow(solar,10.);
        vec3 shade=mix(vec3(.24,.36,.48),vec3(.38,.24,.25),uTwilight);
        vec3 bright=mix(vec3(.87,.94,1.),uSun,.18+uTwilight*.55);
        shade=mix(shade,vec3(.018,.031,.060),night);
        bright=mix(bright,vec3(.085,.14,.24),night);
        vec3 cloudColor=mix(shade,bright,silver);
        cloudColor+=uSun*(pow(solar,28.)*silver*.22+rim*.16)*uDaylight;
        cloudColor+=vec3(.17,.25,.40)*pow(lunar,18.)*silver*night*.27;
        vec3 rose=mix(vec3(.32,.109,.118),vec3(2.33,.61,.113),silver);
        cloudColor=mix(cloudColor,rose*(.66+.7*pow(solar,9.)),sunset);
        col=mix(col,cloudColor,cloud*(.87-night*.58)*(1.-smoothstep(.998,.99978,solar)));
      }
    }
    // Distant clouds and the sky just above the valley scatter through
    // the same air as the ranges. Higher cloud edges keep their contrast.
    float lowSky = exp(-max(y, 0.) * 9.);
    col = mix(col, uAirColor, lowSky * (.27 + .12 * uTwilight));
    // A tiny ordered-looking noise floor prevents visible 8-bit gradient bands.
    col+=vec3((hash(gl_FragCoord.xy)-.5)*.0015);
    gl_FragColor=vec4(max(col,vec3(0.)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;
