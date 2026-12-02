import * as THREE from 'three';

export async function loadWorldSurfaces(renderer) {
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  const names = ['cedar', 'cedar-normal', 'schist', 'schist-normal', 'meadow', 'spruce', 'snow'];
  const entries = await Promise.all(names.map(async name => {
    try {
      const texture = await loader.loadAsync(import.meta.env.BASE_URL + 'art/world/' + name + '.webp');
      texture.name = name;
      texture.colorSpace = name.endsWith('-normal') ? THREE.NoColorSpace : THREE.SRGBColorSpace;
      texture.anisotropy = anisotropy;
      texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
      return [name, texture];
    } catch {
      console.warn('Using the base surface for', name);
      return [name, null];
    }
  }));
  return Object.fromEntries(entries);
}

// Map the same master at a physical scale across timbers of different lengths.
export function cladTimber(material, surfaces, tint) {
  if (!surfaces.cedar) return;
  material.color.set(tint);
  material.map = surfaces.cedar;
  material.normalMap = surfaces['cedar-normal'];
  material.normalScale.setScalar(.32);
  material.roughness = .84;
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #ifdef USE_INSTANCING
        vec3 extent = vec3(length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz));
        vec3 timber = position * extent;
        vec2 crossSection = abs(normal.y) > .5 ? timber.xz : (abs(normal.x) > .5 ? timber.zy : timber.xy);
        bool vertical = extent.y > max(extent.x,extent.z) && abs(normal.y) < .5;
        bool alongZ = extent.z > extent.x && abs(normal.y) > .5;
        if (vertical || alongZ) crossSection = crossSection.yx;
        vec2 grainUV = crossSection * vec2(.29,.56) + instanceMatrix[3].xz * .23;
        vMapUv = grainUV;
        #ifdef USE_NORMALMAP
          vNormalMapUv = grainUV;
        #endif
      #endif
    `);
  };
}
