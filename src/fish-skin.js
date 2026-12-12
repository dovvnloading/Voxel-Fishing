import * as THREE from 'three';

// Measurements are fractions of total length. The pigments run from
// the spine to the lateral line, belly, fins and distinguishing markings.
function morph(form,depth,girth,fork,pigments){
  const [back,side,belly,fin,mark]=pigments.split(' ').map(hex=>parseInt(hex,16));
  return {form,depth,girth,fork,back,side,belly,fin,mark};
}
export const profiles={
  'reed-minnow':      morph('dace', .091,.064,.054,'234746 92bb97 f5efd1 d59b4c 25483a'),
  'yellow-perch':     morph('perch',.148,.083,.044,'394629 e7b244 ffe899 f36c28 24372d'),
  'bluegill':         morph('perch',.199,.083,.028,'174852 51a9a6 f6b445 42868d 153657'),
  'silver-bream':     morph('bream',.186,.074,.082,'334a5c a8c5cd f5ede0 b0794b 436278'),
  'brook-trout':      morph('trout',.124,.082,.016,'1c3936 578575 f8a268 da5327 f6de91'),
  'rainbow-trout':    morph('trout',.117,.081,.033,'264a4e 8aaea3 fbf4df b96652 1d3430'),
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
  'crystal-sturgeon': morph('sterlet',.105,.089,.067,'213251 709aaa c8e1e0 5b7591 c2f8ff'),
  'heart-of-the-lake':morph('sterlet',.127,.095,.073,'803b23 eeb345 fff1b4 d45725 fff3ac'),
  'willow-rudd':      morph('bream',.157,.082,.064,'514126 d3993f ffe2a0 dc4423 7b431a'),
  'sailfin-grayling': morph('sail', .117,.075,.067,'183859 6a95ac e5ddd6 365897 fa6745'),
  'moonveil-catfish': morph('cat',  .114,.12,.04,'152040 3d547c b8ced2 263960 b3e9ff'),
};

// One small opaque strip wraps around the curved trunk. It contains only
// pigment and scale detail. No eyes, fins, outline or baked scene lighting.
export function paintSkin(id,p){
  const width=256,height=96,data=new Uint8Array(width*height*4);
  const {back,side,belly,mark,form}=p;
  const smooth=THREE.MathUtils.smoothstep,clamp=THREE.MathUtils.clamp;
  const noise=(x,y)=>{const n=Math.sin(x*58.7+y*135.4)*31471;return n-Math.floor(n);};
  const bare=form==='cat'||form==='sterlet'||form==='veil';
  const columns=form==='carp'?28:form==='bream'||form==='perch'?35:52;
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
      wash(side,1);
      wash(back,smooth(v+.12*(mottle-.5),.49,1));
      wash(belly,1-smooth(v,.08,.44));
      const trunk=smooth(u,.18,.28),line=v-.51+.042*Math.sin((u-.28)*6);
      if(id==='reed-minnow')wash(mark,1-smooth(Math.abs(line),.019,.069));
      if(id==='rainbow-trout')wash(0xf05679,.83*(1-smooth(Math.abs(line+.02*mottle),.055,.2)));
      if(id==='aurora-trout')wash(0x8638b8,.85*(1-smooth(Math.abs(line+.075*Math.sin(u*15)),.02,.17)));
      if(id==='yellow-perch'||id==='bluegill'||form==='bass'){
        const wave=Math.cos(51*u+2.1*v+Math.sin(u*21)*.52+.25*mottle);
        const taper=v+.073*Math.sin(26*u);
        wash(mark,smooth(wave,.87-.69*v,1)*smooth(taper,.19,.56)*trunk*(form==='bass'?.64:.95));
        if(form==='bass')wash(mark,.52*trunk*(1-smooth(Math.abs(line),.03,.14))*mottle);
        if(id==='bluegill')wash(0xff922f,.7*smooth(.45-u,0,.15)*(1-smooth(v,.2,.49)));
      }
      if(id.endsWith('koi')){
        const patch=mottle+.13*Math.sin(u*16+v*8)+.28*(v-.5);
        wash(mark,smooth(patch,.51,.56));
        wash(id==='petal-koi'?0xff9a62:0xf8fbff,smooth(patch,.76,.87));
      }
      if(id==='arctic-char')wash(0xff792d,.78*(1-smooth(v,.15,.42)));
      if(id==='ember-salmon')wash(0x283f3a,1-smooth(u,.14,.28));
      // Offset rows and vary spot positions so markings break up at the edge.
      const x=u*(form==='cat'?10:19),y=v*(form==='cat'?4:8);
      const a=Math.floor(x),b0=Math.floor(y),seed=noise(a,b0);
      const dx=x-a-.3-.4*seed,dy=y-b0-.28-.44*noise(b0+13,a);
      const dist=Math.hypot(dx,dy);
      if((form==='trout'&&id!=='lake-whitefish')||id==='starlight-dace'||form==='sail'){
        const brook=id==='brook-trout',red=brook&&seed>.67;
        const radius=(red?.22:brook?.176:.122)*(.75+.59*noise(a+61,b0));
        if(seed>.31&&u>.14&&v>.37+.11*Math.sin(u*19)){
          if(red)wash(0x67caff,1-smooth(dist,radius,radius+.11));
          wash(red?0xe64416:mark,1-smooth(dist,radius*.56,radius));
        }
        if(brook)wash(0xb7ce71,.59*smooth(v,.7,.92)*(1-smooth(Math.abs(Math.sin(mottle*14+u*57)),.1,.4)));
      }
      if(form==='cat'&&u>.21&&v>.31&&seed>.49){
        const crescent=smooth(Math.hypot(dx+.105,dy-.039),.171,.234);
        wash(mark,crescent*(1-smooth(dist,.22,.28)));
      }
      if(form==='pike')wash(mark,.91*trunk*(1-smooth(Math.hypot(dx*.59,dy),.168,.25)));
      if(form==='sail')wash(back,trunk*.43*(.5+.5*Math.cos(v*96)));
      if(form==='veil')wash(mark,.8*(1-smooth(Math.abs(line+.09*Math.sin(u*26)),.01,.047)));
      const row=v*columns*p.depth*2.22;
      const fx=u*columns+.5*(Math.floor(row)%2);
      const ry=row%1-.5;
      const tile=noise(Math.floor(fx),Math.floor(row));
      const edge=Math.abs((fx%1)-.92+1.36*ry*ry);
      const scales=bare?0:trunk*(1-smooth(u,.73,.87))*(1-smooth(v,.83,1));
      if(id==='mirror-carp'&&tile>.73)wash(mark,scales*.65);
      if(id==='willow-rudd'&&tile>.77)wash(mark,scales*.44*(1-smooth(edge,.04,.39)));
      let shine=.96+.07*mottle+scales*((tile-.5)*.17+.11*ry-.27*(1-smooth(edge,.04,.17)));
      shine+=scales*(1-smooth(Math.abs(edge-.21),.02,.11))*.12;
      if(!bare)shine-=.11*trunk*(1-smooth(Math.abs(line),.003,.014));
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
