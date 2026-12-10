/** Deterministic shallow-water substrate and seasonal presentation.
 * The lake has an authored flat floor: these channels are artistic cover,
 * not a change to navigable depth or species encounter probabilities. */
const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n));
export const BED_TILE_SIZE=128;
export const BED_WORLD_SIZE=12;
const seasons=Object.freeze({
  spring:Object.freeze({wind:1.07,clarity:.82,plants:.83,warmth:.12}),
  summer:Object.freeze({wind:.83,clarity:1,plants:1,warmth:.30}),
  autumn:Object.freeze({wind:1.23,clarity:.74,plants:.60,warmth:.56}),
  winter:Object.freeze({wind:1.02,clarity:.91,plants:.22,warmth:0}),
});
export const waterSeason=season=>seasons[season]??seasons.summer;

function hash(x,y,salt){
  let n=Math.imul(x+salt,0x9e3779b1)^Math.imul(y-salt,0x85ebca77);
  n=Math.imul(n^(n>>>16),0x7feb352d);
  n=Math.imul(n^(n>>>15),0x846ca68b);
  return ((n^(n>>>16))>>>0)/4294967296;
}
const wrap=(n,size)=>((n%size)+size)%size;
const mix=(a,b,t)=>a+(b-a)*t;
function periodicNoise(x,y,cells,salt){
  const ix=Math.floor(x),iy=Math.floor(y),u=x-ix,v=y-iy;
  const a=u*u*(3-2*u),b=v*v*(3-2*v);
  const h=(dx,dy)=>hash(wrap(ix+dx,cells),wrap(iy+dy,cells),salt);
  return mix(mix(h(0,0),h(1,0),a),mix(h(0,1),h(1,1),a),b);
}

/** One small repeating texture: red=sediment variation, green=gravel,
 * blue=leaf cover, alpha=gravel relief. The features wrap at all four edges.
 * Raster work is done once, not on every frame. */
export function makeBedTexture(size=BED_TILE_SIZE){
  const pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=(x+.5)/size,v=(y+.5)/size;
    const coarse=periodicNoise(u*5,v*5,5,11);
    const fine=periodicNoise(u*32,v*32,32,23);
    pixels[(y*size+x)*4]=Math.round((.36+.44*coarse+.20*fine)*255);
  }
  // Draw periodic, faceted pebble shapes. A subtle upper-left bevel is
  // baked into the relief channel rather than creating hundreds of meshes.
  const cells=18;
  for(let j=0;j<cells;j++)for(let i=0;i<cells;i++){
    if(hash(i,j,33)<.40)continue;
    const cx=(i+.18+.64*hash(i,j,34))*size/cells;
    const cy=(j+.18+.64*hash(i,j,35))*size/cells;
    const rx=(.17+.25*hash(i,j,36))*size/cells;
    const ry=rx*(.52+.46*hash(i,j,37));
    const angle=hash(i,j,38)*Math.PI,c=Math.cos(angle),s=Math.sin(angle);
    const bound=Math.ceil(rx+1);
    for(let y=Math.floor(cy)-bound;y<=Math.floor(cy)+bound;y++)
      for(let x=Math.floor(cx)-bound;x<=Math.floor(cx)+bound;x++){
        const dx=x+.5-cx,dy=y+.5-cy;
        const ax=(dx*c+dy*s)/rx,ay=(-dx*s+dy*c)/ry;
        const r=Math.sqrt(ax*ax+ay*ay);
        const cover=clamp((1-r)*Math.min(rx,ry));
        if(!cover)continue;
        const p=(wrap(y,size)*size+wrap(x,size))*4;
        pixels[p+1]=Math.max(pixels[p+1],Math.round(cover*(.58+.42*hash(i,j,39))*255));
        const bevel=clamp(.63-.30*(dx+dy)/rx);
        pixels[p+3]=Math.max(pixels[p+3],Math.round(cover*bevel*255));
      }
  }
  // Sparse curved grass fronds, in clusters rather than a uniform grid.
  const clusters=6;
  for(let j=0;j<clusters;j++)for(let i=0;i<clusters;i++){
    if(hash(i,j,51)<.46)continue;
    const cx=(i+.14+.72*hash(i,j,52))*size/clusters;
    const cy=(j+.14+.72*hash(i,j,53))*size/clusters;
    for(let b=0;b<5;b++){
      const angle=hash(i,j,60+b)*Math.PI*2;
      const length=(.17+.19*hash(i,j,70+b))*size/clusters;
      const bend=(hash(i,j,80+b)-.5)*1.45;
      for(let step=0;step<=24;step++){
        const f=step/24,a=angle+bend*f;
        const px=cx+Math.cos(a)*length*f,py=cy+Math.sin(a)*length*f;
        const radius=(.55+.42*Math.sin(f*Math.PI))*(size/128);
        for(let y=Math.floor(py-radius);y<=Math.ceil(py+radius);y++)
          for(let x=Math.floor(px-radius);x<=Math.ceil(px+radius);x++){
            const cover=clamp((radius+.5-Math.hypot(x+.5-px,y+.5-py))*(1-.45*f));
            const p=(wrap(y,size)*size+wrap(x,size))*4+2;
            pixels[p]=Math.max(pixels[p],Math.round(cover*255));
          }
      }
    }
  }
  return pixels;
}
