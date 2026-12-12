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
      // Sun-bleached and water-darkened cedar must read as whole planks at
      // the gameplay camera distance, not just as close-up grain. Retain
      // the material cadence, dimensions and original other-dock tints.
      const tint = hero ? .58 + rand(i,cx,811)*.59 + rand(Math.floor(i/4),cx,812)*.14 :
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
        const post=hero?.44:.33;
        box('woodDark', x, .52, z, post, 3.1, post, .98, angle, 0, true);
        box('woodLight', x, 2.09, z, post+.035, .105, post+.035, 1, angle);
        if(hero){
          // Iron shoes and two turns of hawser around each bollard.
          for(const height of [.24,.54]){
            box('metal',x,height,z,post+.04,.105,post+.04,.86);
            box('brass',x+post*.56,height,z,.036,.055,.059,.92);
          }
          for(let wrap=0;wrap<3;wrap++)for(let k=0;k<20;k++){
            const a=k*Math.PI/10;
            box('cord',x+.273*Math.sin(a),1.645+wrap*.098+k*.004,z+.273*Math.cos(a),.11,.097,.113,.52+.74*(k%2),a,.17);
          }
        }
        if (i > 0) {
          const [px, pz] = point(side * (width / 2 + .08), localZ - length / nPosts);
          const [mx, mz] = point(side * (width / 2 + .08), localZ - length / nPosts / 2);
          rope([[px, 1.83, pz], [mx, 1.39, mz], [x, 1.83, z]],hero?.057:.04);
        }
      }
    }
    if (hero) {
      const [x, z] = point(width / 2 + .08, -length / 2);
      lantern(x, 2.1, z);
      const [x2, z2] = point(-width / 2 - .08, -length / 2 + length / Math.ceil(length/5));
      lantern(x2, 2.1, z2);
    } else {
      const [x, z] = point(-width / 2 - .1, -length / 2);
      lantern(x, 2.1, z, false);
    }
  }

  dock(-8, 18.1, 24.1, 3.65, 0, true);
  dock(-49.5, -22, 18, 2.8, -Math.PI / 2, false);
  dock(40, -40, 11.4, 2.8, Math.PI / 2, false);
  // PR #15's checks and post fasteners remain in place. Trade the tiny
  // additional checks for broad, damp/grey cedar ends on the visible run
  // of deck behind the angler. Use the existing cedar and metal batches.
  const {cx,cz,length,width,angle}=detailDocks[0];
  const cos=Math.cos(angle),sin=Math.sin(angle),planks=Math.round(length/.65);
  const wear=(key,u,y,v,sx,sy,sz,tone)=>
    box(key,cx+u*cos+v*sin,y,cz-u*sin+v*cos,sx,sy,sz,tone,angle);
  const pitch=length/planks;
  // Irregular widths and alternating ends, concentrated on the visible
  // camera-facing edge. Stain is flush to the plank, below PR #15's checks.
  for(const [i,side] of [[7,1],[8,-1],[8,1],[9,-1],[10,1],[10,-1],[11,1],[12,1]]){
    const v=-length/2+(i+.5)*pitch;
    const breadth=.86+rand(i,cx,821)*.36;
    const u=side*(width/2-breadth/2-.025);
    wear('woodDark',u,.9635,v,breadth,.005,pitch-.075,.94+rand(i,cx,822)*.22);
  }
  // Keep two slightly larger offset repair nails; all original nails stay.
  for(const [i,side] of [[9,1],[11,-1]]){
    const v=-length/2+(i+.5)*pitch;
    wear('metal',side*(width/2-.22),.967,v-.15,.08,.012,.08,.66+rand(i,cx,823)*.18);
  }
  return detailDocks;
}
