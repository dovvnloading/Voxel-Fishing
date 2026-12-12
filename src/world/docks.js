import { tagShadowBoxes } from './shadow-casters.js';

export function buildDocks(box,rand,rope,lantern) {
  box=tagShadowBoxes(box,'dock');
  const detailDocks = [];
  function dock(cx, cz, length, width, angle = 0, hero = false) {
    detailDocks.push({cx,cz,length,width,angle});
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const point = (x, z) => [cx + x * cos + z * sin, cz - x * sin + z * cos];
    const plankCount = Math.round(length / .65);
    for (let i = 0; i < plankCount; i++) {
      const localZ = -length / 2 + (i + .5) * length / plankCount;
      const [x, z] = point(0, localZ);
      // Willow's walked cedar has faded in irregular groups of planks.
      // Keep the existing material cadence, dimensions and the other docks.
      const tint = hero ? .81 + rand(i,cx,811)*.18 + rand(Math.floor(i/3),cx,812)*.10 :
        .9 + rand(i, cx) * .15;
      box(i % 4 ? 'wood' : 'woodLight', x, .82, z, width, .28, length / plankCount - .035, tint, angle);
      // A narrow walked strip leaves cedar visible between the snow banks.
      for(const edge of [-1,1]){
        const breadth=width*(.15+rand(i,edge,834)*.12);
        const [sx,sz]=point(edge*(width-breadth)*.5,localZ);
        box('snow',sx,1.006,sz,breadth,.095,length/plankCount-.009,.96,angle);
      }
      for (const nailX of [-width / 2 + .22, width / 2 - .22]) {
        const [nx, nz] = point(nailX, localZ);
        box('metal', nx, .967, nz, .055, .012, .055, .8);
      }
    }
    for (const side of [-1, 1]) {
      const [bx, bz] = point(side * width * .34, 0);
      box('woodDark', bx, .36, bz, .23, .4, length + .2, .92, angle);
      const nPosts = Math.ceil(length / 5);
      for (let i = 0; i <= nPosts; i++) {
        const localZ = -length / 2 + i * length / nPosts;
        const [x, z] = point(side * (width / 2 + .08), localZ);
        box('woodDark', x, .52, z, .3, 3.1, .3, .92, angle, 0, true);
        box('woodLight', x, 2.09, z, .38, .13, .38, 1, angle);
        if (i > 0 && !(hero && side === 1 && i <= 1)) {
          const [px, pz] = point(side * (width / 2 + .08), localZ - length / nPosts);
          const [mx, mz] = point(side * (width / 2 + .08), localZ - length / nPosts / 2);
          rope([[px, 1.83, pz], [mx, 1.48, mz], [x, 1.83, z]]);
        }
      }
    }
    if (hero) {
      const [x, z] = point(-width / 2 - .1, -length / 2);
      lantern(x, 2.1, z);
      const [x2, z2] = point(width / 2 + .1, length / 2 - 5);
      lantern(x2, 2.1, z2);
    } else {
      const [x, z] = point(-width / 2 - .1, -length / 2);
      lantern(x, 2.1, z, false);
    }
  }

  dock(-8, 18.1, 24.1, 3.65, 0, true);
  dock(-49.5, -22, 18, 2.8, -Math.PI / 2, false);
  dock(40, -40, 11.4, 2.8, Math.PI / 2, false);
  // PR #15's side checks and post fasteners remain in place. Add a handful
  // of shallow checks across the walked strip and offset repair nails behind
  // the angler, using the existing cedar and metal batches (no new draw).
  const {cx,cz,length,width,angle}=detailDocks[0];
  const cos=Math.cos(angle),sin=Math.sin(angle),planks=Math.round(length/.65);
  const wear=(key,u,y,v,sx,sy,sz,tone)=>
    box(key,cx+u*cos+v*sin,y,cz-u*sin+v*cos,sx,sy,sz,tone,angle);
  for(let i=7;i<planks;i++){
    const v=-length/2+(i+.5)*length/planks;
    if(i%5===2){
      const u=(rand(i,cx,821)-.5)*.64;
      // Near the plank seam, clear of PR #15's checks around the middle.
      wear('woodDark',u,.964,v+.215,.20+rand(i,cx,822)*.20,.008,.018,.86);
    }
    if(i%8===7){
      const side=i%16===7?-1:1;
      wear('metal',side*(width/2-.22),.967,v-.13,.048,.012,.048,.66+rand(i,cx,823)*.18);
    }
  }
  return detailDocks;
}
