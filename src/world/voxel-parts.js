import * as THREE from 'three';

// Bake rigid, coloured parts around their joint once. A boot or a patterned
// wing can have many small pieces without adding a draw for every block.
const cube=new THREE.BoxGeometry().toNonIndexed();
export function voxelParts(name,paint,material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.86})){
  const vertices=[],normals=[],colors=[];
  const pos=new THREE.Vector3(),size=new THREE.Vector3(),rot=new THREE.Euler(0,0,0,'YXZ');
  const color=new THREE.Color(),point=new THREE.Vector3(),n=new THREE.Vector3();
  paint((hex,x,y,z,w,h,d,tilt=0,yaw=0,roll=0)=>{
    pos.set(x,y,z);size.set(w,h,d);rot.set(tilt,yaw,roll);
    color.set(hex);
    for(let i=0;i<cube.attributes.position.count;i++){
      point.fromBufferAttribute(cube.attributes.position,i).multiply(size).applyEuler(rot).add(pos);
      n.fromBufferAttribute(cube.attributes.normal,i).applyEuler(rot);
      vertices.push(point.x,point.y,point.z);
      normals.push(n.x,n.y,n.z);
      const tone=1+.15*n.y+.046*n.x;
      colors.push(color.r*tone,color.g*tone,color.b*tone);
    }
  });
  const geometry=new THREE.BufferGeometry();
  for(const [key,data] of Object.entries({position:vertices,normal:normals,color:colors})){
    geometry.setAttribute(key,new THREE.Float32BufferAttribute(data,3));
  }
  const mesh=new THREE.Mesh(geometry,material);
  mesh.name=name;
  mesh.castShadow=mesh.receiveShadow=true;
  return mesh;
}
