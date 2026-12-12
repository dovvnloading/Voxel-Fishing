import * as THREE from 'three';

// Logical allocation sizes, not driver-reported VRAM. Three's format/type
// utility also handles packed and block-compressed color formats.
function levelBytes(width, height, texture) {
  const {format, type, internalFormat} = texture;
  const sized = /^(R|RG|RGB|RGBA)(8|16|32)(?:F|I|UI|_SNORM|_EXT|_SNORM_EXT)?$/.exec(internalFormat ?? '');
  if (sized) return width * height * sized[1].length * Number(sized[2]) / 8;
  const packed = {
    RGB565:2, RGBA4:2, RGB5_A1:2, RGB10_A2:4, RGB10_A2UI:4,
    R11F_G11F_B10F:4, RGB9_E5:4, SRGB8:3, SRGB8_ALPHA8:4,
    DEPTH_COMPONENT16:2, DEPTH_COMPONENT24:4, DEPTH_COMPONENT32F:4,
    DEPTH24_STENCIL8:4, DEPTH32F_STENCIL8:8,
  }[internalFormat];
  if (packed) return width * height * packed;
  // Depth24 is commonly stored in a 32-bit slot; use that estimate for
  // Three's UnsignedIntType depth textures and default renderbuffers.
  if (format === THREE.DepthFormat) return width * height * (type === THREE.UnsignedShortType ? 2 : 4);
  if (format === THREE.DepthStencilFormat) return width * height * (type === THREE.FloatType ? 8 : 4);
  try {
    return THREE.TextureUtils.getByteLength(width, height, format, type);
  } catch {
    return null;
  }
}

const dimension = value => Number.isFinite(value) && value >= 1 ? Math.floor(value) : 0;
const half = value => Math.max(1, Math.floor(value / 2));

// Pure: accepts Three texture descriptors (no renderer, DOM or GL calls).
// Sum real mip dimensions instead of using 4/3 for every shape. Array layers
// and cube faces stay constant; only a volume texture's depth shrinks.
export function estimateTextureBytes(texture, size = {}) {
  if (!texture) return null;
  const cube = size.cube ?? !!texture.isCubeTexture;
  const volume = !!texture.isData3DTexture;
  const face = cube ? texture.image?.[0] : texture.image;
  const image = face?.image ?? face ?? texture.mipmaps?.[0];
  let width = dimension(size.width ?? (image?.videoWidth || image?.naturalWidth || image?.width));
  let height = dimension(size.height ?? (image?.videoHeight || image?.naturalHeight || image?.height));
  let depth = dimension(size.depth ?? image?.depth ?? 1);
  if (!width || !height || !depth) return null;

  // Explicit 2D/array/compressed mip lists include level zero. Uncompressed
  // cube mip lists omit level zero; compressed cube faces own their lists.
  const manual = texture.mipmaps?.length ?? 0;
  const faceMips = cube ? image?.mipmaps?.length ?? 0 : 0;
  const generated = texture.generateMipmaps ||
    (texture.isFramebufferTexture && texture.minFilter !== THREE.NearestFilter && texture.minFilter !== THREE.LinearFilter);
  const levels = faceMips || (manual ? manual + (cube ? 1 : 0) :
    generated ? Math.floor(Math.log2(Math.max(width, height, volume ? depth : 1))) + 1 : 1);

  let bytes = 0;
  for (let level = 0; level < levels; level++) {
    const plane = levelBytes(width, height, texture);
    if (plane === null || !Number.isFinite(plane)) return null;
    bytes += plane * depth * (cube ? 6 : 1);
    width = half(width);
    height = half(height);
    if (volume) depth = half(depth);
  }
  return bytes;
}

function geometryAttributes(geometry) {
  return [geometry.index, ...Object.values(geometry.attributes ?? {}),
    ...Object.values(geometry.morphAttributes ?? {}).flat()];
}

function bufferBytes(attributes, seen) {
  let bytes = 0;
  for (const attribute of attributes) {
    if (!attribute) continue;
    // Interleaved attributes point at one GPU buffer. Distinct BufferAttributes
    // can upload separate buffers even when their CPU views share an ArrayBuffer.
    const buffer = attribute.isInterleavedBufferAttribute ? attribute.data : attribute;
    if (seen.has(buffer)) continue;
    seen.add(buffer);
    bytes += buffer.array?.byteLength ??
      (buffer.isGLBufferAttribute ? buffer.count * buffer.itemSize * buffer.elementSize : 0);
  }
  return bytes;
}

export function estimateGeometryBytes(geometry) {
  return bufferBytes(geometryAttributes(geometry), new Set());
}

function colorAttachments(target) {
  return target.textures ?? (target.texture ? [target.texture] : []);
}

// Pure. Count attachments as part of the target, not again as sampled
// textures. For MSAA, estimate separate multisampled storage plus resolve
// textures (drivers/extensions can use different storage strategies).
export function estimateRenderTargetBytes(target, countedAttachments = new Set()) {
  const width = dimension(target.width), height = dimension(target.height);
  const cube = !!target.isWebGLCubeRenderTarget || !!target.texture?.isCubeTexture;
  const depth = dimension(target.depth ?? 1);
  if (!width || !height || !depth) return null;
  const size = {width, height, depth, cube};
  const samples = Math.max(0, target.samples ?? 0);
  let bytes = 0;
  for (const texture of colorAttachments(target)) {
    const color = estimateTextureBytes(texture, size);
    const base = levelBytes(width, height, texture);
    if (color === null || base === null || !Number.isFinite(base)) return null;
    if (!countedAttachments.has(texture)) bytes += color;
    bytes += base * depth * (cube ? 6 : 1) * samples;
  }
  if (target.depthBuffer !== false) {
    const texture = target.depthTexture;
    const depthSize = texture ? estimateTextureBytes(texture, size) :
      width * height * depth * (cube ? 6 : 1) * 4;
    if (depthSize === null) return null;
    if (!texture || !countedAttachments.has(texture)) bytes += depthSize;
    bytes += depthSize * samples;
  }
  return bytes;
}

// Three shares ordinary textures with the same source and upload settings.
// Keep differently formatted/filtered copies separate, as WebGLTextures does.
function textureKey(texture) {
  return [texture.wrapS, texture.wrapT, texture.wrapR, texture.magFilter,
    texture.minFilter, texture.anisotropy, texture.internalFormat, texture.format,
    texture.type, texture.generateMipmaps, texture.mipmapsAutoUpdate,
    texture.premultiplyAlpha, texture.flipY, texture.unpackAlignment,
    texture.colorSpace, texture.normalized].join(',');
}

// Read-only snapshot of resources reachable from the scene and composer.
// Includes hidden scene objects (they can retain allocations); this is not an
// inventory of all GL allocations. No per-frame bookkeeping or GL queries.
export function estimateGpuMemory(scene, composer, water) {
  const textures = new Map(), targets = new Map(), materials = new Set();
  const geometries = new Set(), buffers = new Set(), visitedUniforms = new Set();
  const items = [], unestimatedItems = [];
  const totals = {textureBytes:0, geometryBytes:0, renderTargetBytes:0};
  function item(kind, name, bytes) {
    if (bytes === null || !Number.isFinite(bytes)) {
      unestimatedItems.push({kind, name});
      return;
    }
    if (bytes <= 0) return;
    totals[kind + 'Bytes'] += bytes;
    items.push({kind, name, bytes});
  }
  function target(value, name) {
    if (value?.isRenderTarget && !targets.has(value))
      targets.set(value, name || value.texture?.name || 'Render target');
  }
  function texture(value, name) {
    if (!value?.isTexture) return;
    // Three r187 exposes the owning target on its attachment texture.
    if (value.renderTarget?.isRenderTarget) target(value.renderTarget, name);
    else if (!textures.has(value)) textures.set(value, value.name || name || 'Texture #' + value.id);
  }
  function uniform(value, name) {
    if (!value || typeof value !== 'object') return;
    if (value.isTexture) { texture(value, name); return; }
    if (value.isRenderTarget) { target(value, name); return; }
    if (visitedUniforms.has(value)) return;
    if (!Array.isArray(value) && Object.getPrototypeOf(value) !== Object.prototype &&
        Object.getPrototypeOf(value) !== null) return;
    visitedUniforms.add(value);
    for (const entry of Object.values(value)) uniform(entry, name);
  }
  function material(value) {
    if (Array.isArray(value)) { value.forEach(material); return; }
    if (!value || materials.has(value)) return;
    materials.add(value);
    const name = value.name || value.type || 'Material';
    for (const [key, entry] of Object.entries(value)) texture(entry, name + '.' + key);
    for (const [key, entry] of Object.entries(value.uniforms ?? {})) uniform(entry, name + '.' + key);
  }
  function object(value) {
    const name = value.name || value.type + ' #' + value.id;
    const geometry = value.geometry;
    if (geometry && !geometries.has(geometry)) {
      geometries.add(geometry);
      item('geometry', geometry.name || name + ' (' + geometry.type + ')',
        bufferBytes(geometryAttributes(geometry), buffers));
    }
    item('geometry', name + ' instance buffers',
      bufferBytes([value.instanceMatrix, value.instanceColor], buffers));
    material(value.material);
    material(value.customDepthMaterial);
    material(value.customDistanceMaterial);
    texture(value.skeleton?.boneTexture, name + ' bone texture');
    texture(value.morphTexture, name + ' morph texture');
    target(value.shadow?.map, name + ' shadow map');
    target(value.shadow?.mapPass, name + ' shadow blur');
  }

  // Register named targets first; mirrorSampler is Water's actual half-float
  // reflection attachment, not a hard-coded mobile/desktop size guess.
  target(water?.material?.uniforms?.mirrorSampler?.value?.renderTarget, 'Water reflection');
  target(composer?.renderTarget1, 'EffectComposer.rt1');
  target(composer?.renderTarget2, 'EffectComposer.rt2');
  target(composer?.readBuffer, 'Composer read buffer');
  target(composer?.writeBuffer, 'Composer write buffer');
  scene.traverse(object);
  texture(scene.background, 'Scene background');
  texture(scene.environment, 'Scene environment');
  for (const pass of [...(composer?.passes ?? []), composer?.copyPass]) {
    if (!pass) continue;
    const name = pass.constructor.name;
    material(pass.material);
    uniform(pass.uniforms, name);
    // FullScreenQuad shares a single geometry between postprocessing passes.
    if (pass._fsQuad?._mesh) object(pass._fsQuad._mesh);
    for (const [key, value] of Object.entries(pass)) {
      if (Array.isArray(value)) value.forEach((entry, i) => target(entry, name + '.' + key + '[' + i + ']'));
      else target(value, name + '.' + key);
      texture(value, name + '.' + key);
    }
  }

  const attachments = new Set();
  for (const [value, name] of targets) {
    item('renderTarget', name, estimateRenderTargetBytes(value, attachments));
    for (const entry of colorAttachments(value)) attachments.add(entry);
    if (value.depthTexture) attachments.add(value.depthTexture);
  }
  const sources = new Map();
  for (const [value, name] of textures) {
    if (attachments.has(value)) continue;
    if (value.source) {
      if (!sources.has(value.source)) sources.set(value.source, new Set());
      const keys = sources.get(value.source), key = textureKey(value);
      if (keys.has(key)) continue;
      keys.add(key);
    }
    item('texture', name, estimateTextureBytes(value));
  }
  const {textureBytes, geometryBytes, renderTargetBytes} = totals;
  return {...totals, totalBytes:textureBytes + geometryBytes + renderTargetBytes,
    top5:items.sort((a,b) => b.bytes - a.bytes).slice(0,5), unestimatedItems};
}
