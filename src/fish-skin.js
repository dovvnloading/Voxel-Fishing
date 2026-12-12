import * as THREE from 'three';

// Measurements are fractions of total length. The pigments run from
// the spine to the lateral line, belly, fins and distinguishing markings.
function morph(form,depth,girth,fork,pigments){
  const [back,side,belly,fin,mark]=pigments.split(' ').map(hex=>parseInt(hex,16));
  return {form,depth,girth,fork,back,side,belly,fin,mark};
}
export const profiles={
  'reed-minnow':      morph('dace', .091,.064,.054,'234746 92bb97 f5efd1 d59b4c 25483a'),
  'yellow-perch':     morph('perch',.148,.083,.044,'393b21 c8a950 e9d7ab b96c36 333923'),
  'bluegill':         morph('perch',.199,.083,.028,'2a4036 99915f e8ae5c 93703f 263b31'),
  'silver-bream':     morph('bream',.186,.074,.082,'334a5c a8c5cd f5ede0 b0794b 436278'),
  'brook-trout':      morph('trout',.124,.082,.016,'292e1e 827d4e e9c894 b44d24 e9cd73'),
  'rainbow-trout':    morph('trout',.117,.081,.033,'303d33 8d9e8c e8dfc8 916252 1c291c'),
  'mirror-carp':      morph('carp', .174,.112,.061,'423329 b58945 ffdf86 a44624 f7d58a'),
  'smallmouth-bass':  morph('bass', .153,.099,.021,'283827 899352 f1e1a0 9f6e3b 334831'),
  'lake-whitefish':   morph('trout',.119,.077,.075,'385363 abcacd fbf6dc 657d89 6a949f'),
  'golden-tench':     morph('carp', .148,.096,.009,'733b1e f4a72c fff1ae c54b16 b95c1e'),
  'petal-koi':        morph('carp', .155,.104,.068,'974750 fbe2cf fff3de eb755e d5293f'),
  'ember-salmon':     morph('trout',.14,.086,.049,'462832 de5330 ffc98f a23224 512933'),
  'arctic-char':      morph('trout',.111,.072,.051,'1e3a51 668e9e f37432 d45125 f7d997'),
  'starlight-dace':   morph('dace', .097,.063,.067,'1c235a 6979ba d6f9ff 7777db fff5ae'),
  'moon-jellyfin':    morph('veil', .139,.096,.083,'493aa2 9fa8fe cefff9 8072ec 98f7ff'),
  'ghost-koi':        morph('carp', .164,.10,.064,'697c9a e3ecf2 fcf8db 9cadd3 8799b6'),
  'sunscale-pike':    morph('pike', .083,.067,.047,'284023 778441 fde8a6 d48428 ffd357'),
  'aurora-trout':     morph('trout',.123,.079,.044,'382266 36ccbc b9eddf 914db8 a5ffd9'),
  'crystal-sturgeon': morph('sterlet',.105,.089,.067,'222d3e 798999 cdc7b1 777b7c bdd1d9'),
  'heart-of-the-lake':morph('sterlet',.127,.095,.073,'803b23 eeb345 fff1b4 d45725 fff3ac'),
  'willow-rudd':      morph('bream',.157,.082,.064,'514126 d3993f ffe2a0 dc4423 7b431a'),
  'sailfin-grayling': morph('sail', .117,.075,.067,'183859 6a95ac e5ddd6 365897 fa6745'),
  'moonveil-catfish': morph('cat',  .114,.12,.04,'152039 465773 b9bdb9 4c5261 b0c1c9'),
};

// One small opaque strip wraps around the curved trunk. It contains only
// pigment and scale detail. No eyes, fins, outline or baked scene lighting.
export function paintSkin(id,p){
  const width=384,height=128,data=new Uint8Array(width*height*4);
  const {back,side,belly,mark,form}=p;
  const smooth=THREE.MathUtils.smoothstep,clamp=THREE.MathUtils.clamp;
  const noise=(x,y)=>{const n=Math.sin(x*58.7+y*135.4)*31471;return n-Math.floor(n);};
  const bare=form==='cat'||form==='sterlet'||form==='veil';
  const columns=form==='carp'?33:form==='bream'||form==='perch'?46:67;
  // Stable fine grain and broken edges without sampling another GPU map.
  let seedState=147113;
  const grain=()=>{
    seedState=(Math.imul(seedState,1664525)+1013904223)>>>0;
    return seedState/4294967296-.5;
  };
  for(let j=0;j<height;j++){
    const v=(j+.5)/height;
    for(let i=0;i<width;i++){
      const u=(i+.5)/width;
      let r=0,g=0,b=0;
      function wash(hex,amount){
        const t=clamp(amount,0,1);
        r+=((hex>>16)-r)*t;g+=((hex>>8&255)-g)*t;b+=((hex&255)-b)*t;
      }
      const mottle=.5+.22*Math.sin(u*53+Math.cos(v*11))+.18*Math.sin(v*20-u*26)+.1*Math.sin(94*u+v*17);
      const dust=grain(),fleck=grain();
      const patch=mottle-.5+.23*dust;
      const flank=v+.145*patch+.026*Math.sin(31*u);
      wash(side,1);
      wash(back,smooth(flank,.40,.94));
      wash(belly,1-smooth(flank,.11,.459));
      const head=1-smooth(u,.19,.275);
      // Bronze and pewter across the skull, with a flush of reflected
      // colour on the operculum. Continue the flank pattern over its edge.
      const cheek=head*smooth(u,.05,.143)*(1-smooth(v,.46,.72));
      wash(0xbab198,head*(.22+.18*mottle)*(1-smooth(v,.4,.78)));
      wash(id==='bluegill'?0x758f9d:0xc3b598,cheek*(id==='bluegill'?.9:.41));
      wash(back,head*smooth(v+.13*patch,.52,.85)*.54);
      const gill=u+.047*(v-.42)**2+.002*patch;
      const fold=Math.abs(gill-(.153+.022*Math.cos(6*v-2.1)));
      wash(back,head*.49*(1-smooth(fold,.0004,.005))*(1-smooth(v,.43,.7)));
      const trunk=smooth(u,.18,.28),line=v-.51+.042*Math.sin((u-.28)*6);
      if(id==='reed-minnow')wash(mark,1-smooth(Math.abs(line),.019,.069));
      if(id==='rainbow-trout')wash(0xf05679,.83*(1-smooth(Math.abs(line+.02*mottle),.055,.2)));
      if(id==='aurora-trout')wash(0x8638b8,.85*(1-smooth(Math.abs(line+.075*Math.sin(u*15)),.02,.17)));
      if(id==='yellow-perch'||id==='bluegill'||form==='bass'){
        const wave=Math.cos(63*u+1.9*v+Math.sin(u*29)*.85+1.67*patch);
        const taper=v+.093*Math.sin(31*u)+.082*dust;
        const bar=smooth(wave,.97-.93*v,1)*smooth(taper,.16,.59)*trunk;
        wash(mark,bar*(form==='bass'?.7:id==='bluegill'?.5:.93));
        if(form==='bass')wash(mark,.52*trunk*(1-smooth(Math.abs(line),.03,.14))*mottle);
        if(id==='bluegill'){
          wash(0xb96c29,.76*trunk*smooth(.61-u,0,.27)*(1-smooth(v,.2,.49)));
          wash(0x638a9d,.74*trunk*smooth(v,.49,.74)*(1-smooth(v,.74,.93))*mottle);
        }
      }
      if(id.endsWith('koi')){
        const blotch=mottle+.13*Math.sin(u*16+v*8)+.28*(v-.5)+.052*dust;
        wash(mark,smooth(blotch,.51,.56));
        wash(id==='petal-koi'?0xff9a62:0xf8fbff,smooth(blotch,.76,.87));
      }
      if(id==='arctic-char')wash(0xff792d,.78*(1-smooth(v,.15,.42)));
      if(id==='ember-salmon')wash(0x283f3a,1-smooth(u,.14,.28));
      // Offset rows and vary spot positions so markings break up at the edge.
      const x=u*22,y=v*9;
      const a=Math.floor(x),b0=Math.floor(y),seed=noise(a,b0);
      const dx=x-a-.3-.4*seed,dy=y-b0-.28-.44*noise(b0+13,a);
      const dist=Math.hypot(dx,dy);
      if((form==='trout'&&id!=='lake-whitefish')||id==='starlight-dace'||form==='sail'){
        const brook=id==='brook-trout',red=brook&&seed>.67;
        if(brook)wash(0xb24a23,.89*trunk*(1-smooth(v,.18,.36))*smooth(v,.017,.11));
        const radius=(red?.171:brook?.175:.108)*(.71+.67*noise(a+61,b0)+.17*fleck);
        if(seed>.31&&u>.14&&v>.37+.11*Math.sin(u*19)){
          if(red)wash(0x8295aa,1-smooth(dist,radius*.81,radius+.094));
          wash(red?0xbd351d:mark,1-smooth(dist,radius*.49,radius));
        }
        if(brook){
          const ridge=Math.sin(u*109+v*19+3.8*mottle+.32*dust)+.71*Math.sin(v*66+u*49);
          wash(0xc5b762,.64*smooth(v,.69,.94)*(1-smooth(Math.abs(ridge),.095,.44)));
        }
      }
      if(form==='cat'&&u>.22&&u<.79&&v>.26){
        const dv=v-.61-.036*Math.sin(30*u);
        const k=6.26*u-.12+2.94*dv*dv-.044*patch;
        const band=Math.abs(k-Math.round(k));
        const taper=1-smooth(Math.abs(dv),.156,.31);
        const moon=(1-smooth(band,.01,.034+.092*taper))*taper;
        wash(mark,moon*(.59+.41*mottle+.22*dust));
      }
      if(form==='pike')wash(mark,.91*trunk*(1-smooth(Math.hypot(dx*.59,dy),.168,.25)));
      if(form==='sail')wash(back,trunk*.43*(.5+.5*Math.cos(v*96)));
      if(form==='veil')wash(mark,.8*(1-smooth(Math.abs(line+.09*Math.sin(u*26)),.01,.047)));
      const row=(v+.018*Math.sin(9*u)+.011*patch)*columns*p.depth*2.47;
      const fx=u*columns+.5*(Math.floor(row)%2)+.089*mottle;
      const ry=row%1-.5;
      const tile=noise(Math.floor(fx),Math.floor(row));
      const edge=Math.abs((fx%1)-.9+1.29*ry*ry);
      const scales=bare?0:trunk*(1-smooth(u,.764,.882))*(1-smooth(v,.89,1));
      if(id==='mirror-carp'&&tile>.73)wash(mark,scales*.65);
      if(id==='willow-rudd'&&tile>.77)wash(mark,scales*.44*(1-smooth(edge,.04,.39)));
      const rim=1-smooth(edge,.021,.19);
      const facet=1-smooth(Math.abs(edge-.24),.019,.19);
      const pearl=scales*facet*smooth(tile,.48,.94);
      wash(0xe1dcc2,pearl*.21);
      // Broken countershading and fine stipple stop the scale rows from
      // reading as the same embossed crescent repeated over the animal.
      let shine=.958+.204*patch+dust*(bare?.087:.196)+.092*fleck;
      shine+=scales*((tile-.5)*.33+.13*ry-.205*rim+.104*facet);
      shine+=head*.15*dust;
      if(!bare)shine-=.17*trunk*(1-smooth(Math.abs(line+.004*dust),.002,.013));
      const k=4*(j*width+i);
      data[k]=Math.min(255,r*shine);data[k+1]=Math.min(255,g*shine);data[k+2]=Math.min(255,b*shine);data[k+3]=255;
    }
  }
  const texture=new THREE.DataTexture(data,width,height);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.magFilter=THREE.LinearFilter;texture.minFilter=THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps=true;texture.needsUpdate=true;
  return texture;
}
