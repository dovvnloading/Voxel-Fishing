import * as THREE from 'three';
import { anchored, MOORING } from './motion.js';
import { tagShadowBoxes, tagShadowProp } from './shadow-casters.js';

// Three raised strands share one tube. Arc-length UVs keep the pitch
// constant around a sag and a darker valley separates adjacent strands.
export function braidedHawser(curve,radius){
  const turns=curve.getLength()/(radius*7.8);
  const segments=Math.max(24,Math.ceil(turns*14));
  const geometry=new THREE.TubeGeometry(curve,segments,radius,12,false);
  const {position,normal,uv}=geometry.attributes;
  const color=[],p=new THREE.Vector3(),n=new THREE.Vector3();
  for(let i=0;i<position.count;i++){
    const phase=6*Math.PI*(uv.getY(i)+uv.getX(i)*turns);
    const groove=(.5+.5*Math.cos(phase))**2;
    const value=1.21-.84*groove;
    color.push(value,value,value);
    n.fromBufferAttribute(normal,i);
    p.fromBufferAttribute(position,i).addScaledVector(n,radius*(.12-.29*groove));
    position.setXYZ(i,p.x,p.y,p.z);
  }
  geometry.setAttribute('color',new THREE.Float32BufferAttribute(color,3));
  geometry.computeVertexNormals();
  return geometry;
}

export function createStructureProps(group,box) {
  box=tagShadowBoxes(box,'structure');
  const ropeMat = new THREE.MeshStandardMaterial({ color: '#dfab6e', roughness: 1 });
  const hawser=new THREE.MeshStandardMaterial({color:'#d6a573',roughness:.91,vertexColors:true});
  function rope(points, radius = .035) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)));
    const mesh=radius>.05?new THREE.Mesh(braidedHawser(curve,radius),hawser):
      new THREE.Mesh(new THREE.TubeGeometry(curve,12,radius,4,false),ropeMat);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  }

  const lanterns = [];
  const lanternPositions = [];
  function lantern(x, y, z, light = true) {
    box('metal',x,y+.084,z,.418,.161,.41);
    box('metal', x, y + .18, z, .46, .09, .46);
    box('metal', x, y + .83, z, .5, .12, .5);
    box('metal', x, y + .95, z, .29, .14, .29);
    box('lantern', x, y + .5, z, .31, .53, .31);
    for (const ox of [-.19, .19]) for (const oz of [-.19, .19]) box('metal', x + ox, y + .52, z + oz, .045, .61, .045);
    for(const dy of [.242,.752])box('brass',x,y+dy,z,.428,.043,.428,1.1);
    for(const dx of [-.12,.12])box('brass',x+dx,y+1.115,z,.042,.22,.046);
    box('brass',x,y+1.224,z,.274,.04,.04);
    if (light) {
      const lamp = new THREE.PointLight('#ff942d', 18, 19, 2);
      lamp.position.set(x, y + .55, z);
      group.add(lamp);
      lanterns.push(lamp);
    }
    lanternPositions.push(new THREE.Vector3(x, y + .5, z));
  }
  return { rope, lantern, lanterns, lanternPositions };
}

export function buildPierProps(box,rope) {
  box=tagShadowBoxes(box,'prop');
  // Slatted travelling chest, mug, tackle box, flask and landing net.
  for(const x of [-9.06,-8.34]){
    box('metal',x,1.27,10.7,.085,.57,.871);
    box('brass',x,1.586,10.7,.064,.055,.98);
  }
  box('brass',-8.69,1.41,11.13,.125,.209,.071);
  box('metal',-8.69,1.38,11.17,.037,.076,.024);
  box('enamel',-8.48,1.738,10.82,.21,.27,.215);
  box('metal',-8.48,1.88,10.82,.221,.027,.22);
  box('woodDark',-8.48,1.898,10.82,.176,.011,.174);
  box('enamel',-8.32,1.752,10.82,.128,.136,.066);
  box('woodDark', -8.7, 1.2, 10.7, .8, .5, .8);
  box('woodLight', -8.7, 1.52, 10.7, 1.05, .16, 1.05);
  for(let i=0;i<5;i++){
    const u=(i-2)*.181;
    box('wood',-8.7+u,1.212,11.104,.167,.47,.098,.93+i*.18);
    box('wood',-8.296,1.212,10.7+u,.101,.47,.167,1.11+(i%3)*.31);
  }
  for(const side of [-1,1]){
    box('metal',-8.7+side*.35,1.238,11.16,.066,.53,.049);
    box('brass',-8.7+side*.35,1.33,11.192,.051,.05,.043);
    box('metal',-8.232,1.238,10.7+side*.353,.052,.53,.079);
    box('brass',-8.199,1.33,10.7+side*.353,.038,.041,.055);
    box('metal',-8.7,1.609,10.7+side*.348,1.072,.032,.06);
  }
  box('brass',-8.69,1.396,11.183,.17,.216,.054);
  box('metal',-8.69,1.397,11.221,.056,.109,.041);
  box('roof', -6.85, 1.23, 10, .6, .51, .88);
  box('metal', -6.85, 1.5, 10, .64, .08, .92);
  box('metal', -6.85, 1.6, 10, .29, .14, .07);
  box('metal', -9.1, 1.23, 8.6, .22, .52, .22);
  box('woodLight', -9.1, 1.52, 8.6, .23, .08, .23);
  box('woodDark', -6.8, 1.03, 13, .06, .07, 2.6);
  tagShadowProp(rope([[-6.8, 1.02, 11.7], [-7.25, 1.02, 11.18], [-6.8, 1.02, 10.72], [-6.35, 1.02, 11.18], [-6.8, 1.02, 11.7]], .045),.9);
}

export function buildBoat(box,rope) {
  box=tagShadowBoxes(box,'structure');
  // A little clinker-built rowboat sits just clear of the cottage bank.
  const boatX = -19.83, boatZ = 3.43;
  const fixed=box;
  box=anchored(fixed,boatX+.68,.64,boatZ-.9,MOORING);
  const hullWidths = [.43, .92, 1.43, 1.74, 1.81, 1.78, 1.58, 1.26];
  for (let i = 0; i < hullWidths.length; i++) {
    const z = boatZ - 2.15 + i * .57;
    const width = hullWidths[i];
    box(i % 2 ? 'wood' : 'woodLight', boatX, .13, z, width, .14, .55, .91);
    for (const side of [-1, 1]) {
      box('woodDark', boatX + side * (width / 2 - .06), .32, z, .15, .39, .59, .95);
      box('wood', boatX + side * (width / 2 + .005), .51, z, .14, .27, .59, .98);
      box('woodLight', boatX + side * (width / 2 + .025), .69, z, .2, .1, .61, 1.03);
      if (i % 2 === 0) box('metal', boatX + side * (width / 2 + .03), .749, z, .055, .018, .055);
    }
  }
  box('woodDark', boatX, .39, boatZ - 2.44, .43, .53, .16);
  box('woodLight', boatX, .7, boatZ - 2.44, .5, .1, .23);
  box('wood', boatX, .42, boatZ + 2.14, 1.3, .55, .16, .94);
  box('woodLight', boatX, .7, boatZ + 2.14, 1.37, .11, .22);
  for (const seatZ of [-.95, .9]) {
    box('woodDark', boatX, .37, boatZ + seatZ, 1.32, .17, .35);
    box('woodLight', boatX, .55, boatZ + seatZ, 1.55, .14, .47, .98);
  }
  box('roof', boatX + .1, .69, boatZ + .94, .52, .16, .42, 1.06);
  box('woodDark', boatX - .1, .8, boatZ + .2, .085, .08, 3.5, 1, .55);
  box('woodLight', boatX - .92, .8, boatZ - 1.15, .36, .065, .92, 1.06, .55);
  box('woodLight', boatX + .76, .8, boatZ + 1.62, .24, .1, .11, 1, .55);
  rope([[boatX + .68, .64, boatZ - .9], [boatX-1.7, .37, boatZ-.42], [-26.9, 1.46, 4.1]], .048);
  fixed('woodDark',-26.9,.4,4.1,.26,2.66,.26);
}
