// Each grid stores two RGBA8 volumes stacked along Y. Probes sit at
// cell centres. Subvolumes overlap the basin so their edges can fade out.
export const fields=[
  {name:'basin',min:[-128,-4,-116],size:[208,36,160],step:1.25},
  {name:'willow',min:[-14,-1,3],size:[112,48,240],step:.125},
  {name:'cabin',min:[-43,-1,-10],size:[104,80,104],step:.1875},
  {name:'pines',min:[-61,-1,-28],size:[152,40,76],step:.15625},
  {name:'moonfall',min:[31,-1,-46],size:[124,40,76],step:.15625},
];
export const hours=[6.5,9,12,15,17.5,22];
export function fieldBytes({size:[x,y,z]}){return x*y*z*8;}

// Circular time keeps the moon key continuous across midnight.
export function blendKeys(hour,weights){
  weights.fill(0);
  const next=hours.findIndex(t=>t>hour);
  const b=next<0?0:next,a=(b+hours.length-1)%hours.length;
  const f=(hour+(hour<hours[0]?24:0)-hours[a])/(hours[b]+(b===0?24:0)-hours[a]);
  weights[b]=f*f*(3-2*f);
  weights[a]=1-weights[b];
  return weights;
}
