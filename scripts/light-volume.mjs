import { Vector3, Matrix4, Box3 } from 'three';

export function makeVolume(field){
  const [w,h,d]=field.size;
  const min=new Vector3(...field.min);
  return {...field,w,h,d,min,box:new Box3(min,min.clone().addScaledVector(new Vector3(w,h,d),field.step)),
    cells:new Uint8Array(w*h*d)};
}

function deposit(grid,x,y,z,opacity){
  const {w,h,d,cells}=grid;
  if(x<0||y<0||z<0||x>=w||y>=h||z>=d)return;
  const i=Math.floor(x)+w*(Math.floor(y)+h*Math.floor(z));
  cells[i]=Math.max(cells[i],opacity);
}

// Rasterise real triangles, including pitched roofs, tapered rock faces,
// curved moorings and the bank. Thin surfaces must block from both sides.
function triangle(grid,a,b,c,opacity){
  const n=Math.max(1,Math.ceil(1.6*Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))));
  for(let i=0;i<=n;i++){
    const t=i/n;
    const x=a.x+(b.x-a.x)*t,y=a.y+(b.y-a.y)*t,z=a.z+(b.z-a.z)*t;
    for(let j=0;j<=n-i;j++){
      const s=j/n;
      deposit(grid,x+(c.x-a.x)*s,y+(c.y-a.y)*s,z+(c.z-a.z)*s,opacity);
    }
  }
}

const crownCache=new WeakMap();
function needles({cells,width}){
  const texture=cells.value;
  if(crownCache.has(texture))return crownCache.get(texture);
  const {data,width:w,height:h,depth:d}=texture.image,points=[];
  for(let z=0;z<d;z+=2)for(let y=0;y<h;y+=2)for(let x=0;x<w;x+=2){
    if(data[4*(x+w*(y+h*z))+3])points.push(new Vector3(
      ((x+.5)/w-.5)*width.value,(y+.5)/h,((z+.5)/d-.5)*width.value));
  }
  crownCache.set(texture,points);
  return points;
}

export function voxelize(grid,group){
  group.updateMatrixWorld(true);
  const matrix=new Matrix4(),bounds=new Box3(),p=new Vector3();
  const toCell=v=>v.applyMatrix4(matrix).sub(grid.min).multiplyScalar(1/grid.step);
  for(const mesh of group.children){
    const crown=mesh.userData.crownLOD;
    if(!mesh.isMesh||crown==='coarse'||mesh.name==='Wind-packed cabin roof')continue;
    if(!crown&&!mesh.castShadow&&mesh.name!=='Continuous bank surface')continue;
    if(/\/(?: )?(snow|lantern|window|grass|grassLight|moss|flower|reed)$/.test(mesh.name))continue;
    const opacity=/leaf|spruce|pine/i.test(mesh.name)?95:255;
    const geometry=mesh.geometry;
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const {position}=geometry.attributes,index=geometry.index;
    const vertices=Array.from({length:position.count},()=>new Vector3());
    const count=mesh.isInstancedMesh?mesh.count:1;
    for(let k=0;k<count;k++){
      if(mesh.isInstancedMesh){
        mesh.getMatrixAt(k,matrix);
        matrix.premultiply(mesh.matrixWorld);
      }else matrix.copy(mesh.matrixWorld);
      if(!bounds.copy(geometry.boundingBox).applyMatrix4(matrix).intersectsBox(grid.box))continue;
      if(crown){
        for(const point of needles(mesh.material.uniforms)){
          toCell(p.copy(point));
          deposit(grid,p.x,p.y,p.z,88);
        }
        continue;
      }
      for(let j=0;j<position.count;j++)toCell(vertices[j].fromBufferAttribute(position,j));
      const vertex=i=>vertices[index?index.getX(i):i];
      for(let j=0;j<(index?.count??position.count);j+=3){
        const a=vertex(j),b=vertex(j+1),c=vertex(j+2);
        if(Math.max(a.x,b.x,c.x)<0||Math.min(a.x,b.x,c.x)>=grid.w||
           Math.max(a.y,b.y,c.y)<0||Math.min(a.y,b.y,c.y)>=grid.h||
           Math.max(a.z,b.z,c.z)<0||Math.min(a.z,b.z,c.z)>=grid.d)continue;
        triangle(grid,a,b,c,opacity);
      }
    }
  }
}

// Precompute unique cell crossings once per ray. The same offset stencil
// works everywhere because probes are always centred on a voxel.
export function ray(grid,dir,radius){
  const steps=[];
  let a=0,b=0,c=0;
  for(let t=.5;t<=radius;t+=.25){
    const x=Math.round(dir.x*t),y=Math.round(dir.y*t),z=Math.round(dir.z*t);
    if(a===x&&b===y&&c===z)continue;
    const distance=Math.hypot(x,y,z);
    steps.push({x,y,z,di:x+grid.w*(y+grid.h*z),weight:Math.max(0,1-(distance-.5)/radius)**2});
    a=x;b=y;c=z;
  }
  return steps;
}

export function sphere(grid){
  const count=64,radius=grid.step>1?5:2.1/grid.step;
  return Array.from({length:count},(_,i)=>{
    const y=2*(i+.5)/count-1,a=i*2.39996323,r=Math.sqrt(1-y*y);
    return ray(grid,new Vector3(r*Math.cos(a),y,r*Math.sin(a)),radius);
  });
}

export function ambient(grid,rays,x,y,z){
  const {w,h,d,cells}=grid,i=x+w*(y+h*z);
  let blocked=0;
  for(const path of rays){
    for(const step of path){
      const u=x+step.x,v=y+step.y,s=z+step.z;
      if(u<0||v<0||s<0||u>=w||v>=h||s>=d)break;
      const opacity=cells[i+step.di];
      if(opacity){
        blocked+=step.weight*opacity/255;
        break;
      }
    }
  }
  // A probe just above a flat floor sees the floor itself. Reserve the
  // deepest attenuation for multiple nearby occluders and enclosed space.
  return Math.max(.21,1-Math.max(0,blocked/rays.length-.15)*1.44);
}

function sunlight(grid,path,x,y,z,outer,channel){
  const {w,h,d,cells}=grid,i=x+w*(y+h*z);
  let transmission=1;
  for(const step of path){
    const u=x+step.x,v=y+step.y,s=z+step.z;
    if(u<0||v<0||s<0||u>=w||v>=h||s>=d){
      // Continue into the basin field for trees beyond a detailed tile.
      if(outer){
        const gx=Math.floor((grid.min.x+(u+.5)*grid.step-outer.min.x)/outer.step);
        const gy=Math.floor((grid.min.y+(v+.5)*grid.step-outer.min.y)/outer.step);
        const gz=Math.floor((grid.min.z+(s+.5)*grid.step-outer.min.z)/outer.step);
        if(gx>=0&&gy>=0&&gz>=0&&gx<outer.w&&gy<outer.h&&gz<outer.d)
          transmission*=outer.data[4*(gx+outer.w*(gy+outer.h*(2*gz+(channel>>2))))+(channel%4)]/255;
      }
      break;
    }
    transmission*=1-cells[i+step.di]/255;
    if(transmission<.02)return 0;
  }
  return transmission;
}

function lamplight(grid,x,y,z,lamps){
  let irradiance=0;
  for(const p of lamps){
    const dx=p.x-x,dy=p.y-y,dz=p.z-z;
    const steps=Math.hypot(dx,dy,dz),distance=grid.step*steps;
    if(distance>=8)continue;
    let visibility=1;
    // Stop before the lantern housing.
    for(let i=1;i<steps-.46/grid.step;i++){
      const f=i/steps;
      const u=Math.round(x+dx*f),v=Math.round(y+dy*f),s=Math.round(z+dz*f);
      if(u<0||u>=grid.w||v<0||v>=grid.h||s<0||s>=grid.d)break;
      visibility*=1-grid.cells[u+grid.w*(v+grid.h*s)]/255;
      if(!visibility)break;
    }
    irradiance+=(.08+.92*visibility)*(1-(distance/8)**2)**2/(1+distance*distance);
  }
  return Math.sqrt(Math.min(1,irradiance));
}

export function illuminate(grid,directions,lanterns,outer){
  const {w,h,d}=grid;
  const sun=directions.map(v=>ray(grid,v,h/v.y+2));
  const ao=sphere(grid);
  const lamps=lanterns.map(v=>v.clone().sub(grid.min).multiplyScalar(1/grid.step).subScalar(.5));
  const data=grid.data=new Uint8Array(8*w*h*d);
  let shaded=0,open=0;
  for(let z=0;z<d;z++)for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const j=4*(x+w*(y+2*h*z)),k=j+4*w*h;
    for(let c=0;c<sun.length;c++){
      const light=sunlight(grid,sun[c],x,y,z,outer,c);
      data[(c<4?j:k)+(c%4)]=17*Math.round(15*light);
    }
    const visibility=ambient(grid,ao,x,y,z);
    data[k+2]=17*Math.round(visibility*15);
    data[k+3]=Math.round(255*lamplight(grid,x,y,z,lamps));
    if(visibility<.75)shaded++;
    if(visibility>.99)open++;
  }
  if(!shaded||!open)throw Error('Missing ambient contrast in '+grid.name);
  console.log(grid.name,{probes:w*h*d,shaded,open});
  return data;
}
