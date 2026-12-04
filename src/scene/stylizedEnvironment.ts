import * as THREE from 'three';

export interface StylizedEnvironmentController {
  group: THREE.Group;
  update: (dt: number, elapsedSeconds: number, cameraPos: THREE.Vector3) => void;
  setBaseY: (y: number) => void;
  dispose: () => void;
}

interface CloudInstance {
  mesh: THREE.Mesh;
  speed: number;
  baseY: number;
  bobPhase: number;
  wrapLimit: number;
}

const WATER_LEVEL = -0.55;
const SUN_DIR = new THREE.Vector3(-0.62, 0.28, -0.73).normalize();
const WIND_DIR = new THREE.Vector2(0.86, 0.51).normalize();
const SCATTER_HORIZON_COLOR = new THREE.Color('#B8DEC0');
const SCATTER_SUN_COLOR = new THREE.Color('#DDF0C6');

/**
 * Center X of the meandering valley stream for a given Z coordinate.
 */
export function sampleStreamCenterX(z: number): number {
  return -10 + Math.sin(z * 0.026 + 0.5) * 22 + Math.cos(z * 0.012) * 9;
}

/**
 * Signed stream channel factor (0..1 where 1 = deepest riverbed center, 0 = outside bank).
 */
export function sampleStreamFactor(x: number, z: number): number {
  if (z > -12) return 0;
  const zFade = THREE.MathUtils.smoothstep(z, -12, -26);
  const centerX = sampleStreamCenterX(z);
  const halfWidth = 5.4 + Math.sin(z * 0.05) * 1.1;
  const dist = Math.abs(x - centerX);
  return zFade * (1 - THREE.MathUtils.smoothstep(dist, halfWidth * 0.35, halfWidth * 1.45));
}

/**
 * Continuous feature-film terrain heightfield:
 * - Gently cradles the central family tree plaza (r < 18) and dips the foreground (z > -8)
 * - Carves a winding river valley across the midground (z < -14)
 * - Rises organically into layered distant mountain ridges (r > 90) with zero seam borders.
 */
export function sampleMeadowHeight(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const plazaBlend = THREE.MathUtils.smoothstep(r, 18, 60);

  const broadHills =
    Math.sin(x * 0.036 + 0.4) * Math.cos(z * 0.032 - 0.3) * 2.8 +
    Math.sin(x * 0.074 - z * 0.058) * 1.35;
  const microUndulation =
    Math.sin(x * 0.24 + z * 0.19) * 0.15 + Math.cos(x * 0.37 - z * 0.31) * 0.08;

  const farBlend = THREE.MathUtils.smoothstep(r, 88, 220);
  const ridgeNoise =
    Math.abs(Math.sin(x * 0.021 + z * 0.017)) * 16.0 +
    Math.abs(Math.cos(x * 0.038 - z * 0.031)) * 9.5 +
    Math.sin(x * 0.075 + z * 0.062) * 3.2;
  const mountainHeight = farBlend * (8.5 + ridgeNoise);

  const foregroundSlope = THREE.MathUtils.smoothstep(z, -8, 16) * 2.1;
  const streamFactor = sampleStreamFactor(x, z);
  const riverCarve = streamFactor * 1.65;

  const baseMeadow =
    (broadHills + microUndulation) * plazaBlend +
    mountainHeight -
    foregroundSlope +
    microUndulation * 0.12;

  return baseMeadow - riverCarve;
}

function loadPbrMap(
  loader: THREE.TextureLoader,
  url: string,
  repeat: number,
  maxAnisotropy: number,
  isColor: boolean,
  disposables: Array<{ dispose: () => void }>,
): THREE.Texture {
  const tex = loader.load(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat, repeat);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  disposables.push(tex);
  return tex;
}

/**
 * High-detail botanical leaf-sprig texture for multi-layered non-polygonal tree canopies.
 */
function createBotanicalLeafClusterTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    let seed = 9182;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Draw organic layered botanical leaves radiating from twigs
    for (let i = 0; i < 68; i++) {
      const ang = rand() * Math.PI * 2;
      const dist = Math.pow(rand(), 0.72) * 96;
      const lx = size * 0.5 + Math.cos(ang) * dist;
      const ly = size * 0.5 + Math.sin(ang) * dist;
      const len = 20 + rand() * 22;
      const wid = 9 + rand() * 8;
      const rot = ang + (rand() - 0.5) * 0.9;

      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);

      const tone = rand();
      ctx.fillStyle =
        tone > 0.72
          ? '#92E34A'
          : tone > 0.35
            ? '#44AA3D'
            : '#246B26';

      ctx.beginPath();
      ctx.moveTo(-len * 0.5, 0);
      ctx.quadraticCurveTo(0, -wid, len * 0.5, 0);
      ctx.quadraticCurveTo(0, wid, -len * 0.5, 0);
      ctx.closePath();
      ctx.fill();

      // Subtle central leaf midrib vein
      ctx.strokeStyle = 'rgba(215, 240, 145, 0.28)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-len * 0.42, 0);
      ctx.lineTo(len * 0.42, 0);
      ctx.stroke();

      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Lightweight painted forest treeline cluster texture (conifers + layered broadleaf crowns)
 * used on single-draw-call instanced backdrop cards to seamlessly bridge the 3D trees to the mountains.
 */
function createForestBackdropTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    let seed = 4231;
    const rand = () => {
      seed = (seed * 48271) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Subtle shaded moss-pine lower underbrush anchoring canopy into terrain
    ctx.fillStyle = '#153F1D';
    for (let i = 0; i < 14; i++) {
      const tx = 58 + (i / 13) * (w - 116) + (rand() - 0.5) * 16;
      const tw = 4 + rand() * 5;
      const th = 30 + rand() * 38;
      ctx.fillRect(tx - tw * 0.5, h - th, tw, th);
    }

    // Back row: lush pine silhouettes & tall evergreen spires kept well inside horizontal bounds
    for (let i = 0; i < 24; i++) {
      const cx = 56 + (i / 23) * (w - 112) + (rand() - 0.5) * 14;
      const edgeNorm = Math.abs(cx / w - 0.5) * 2;
      const peakY = 26 + rand() * 52 + Math.pow(edgeNorm, 1.6) * 82;
      const halfW = (20 + rand() * 18) * (1 - edgeNorm * 0.25);
      const grad = ctx.createLinearGradient(cx, peakY, cx, h);
      grad.addColorStop(0, '#3C913A');
      grad.addColorStop(0.45, '#216A2A');
      grad.addColorStop(1, '#14491D');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(cx, peakY);
      ctx.quadraticCurveTo(cx + halfW * 0.68, (peakY + h) * 0.52, cx + halfW, h);
      ctx.lineTo(cx - halfW, h);
      ctx.quadraticCurveTo(cx - halfW * 0.68, (peakY + h) * 0.52, cx, peakY);
      ctx.closePath();
      ctx.fill();
    }

    // Mid/front row: layered, irregular broadleaf crowns harmonized with foreground meadow greens
    for (let i = 0; i < 42; i++) {
      const cx = 58 + rand() * (w - 116);
      const edgeFade = 1 - Math.pow(Math.abs(cx / w - 0.5) * 2, 1.7);

      const crownRadius = (20 + rand() * 20) * (0.58 + edgeFade * 0.42);
      const cy = h - 22 - rand() * (118 * edgeFade);
      const lobes = 5 + Math.floor(rand() * 5);

      const palette = [
        '#1A5626',
        '#257430',
        '#34943B',
        '#4FB848',
        '#72CF52',
      ];

      // Slightly irregular, overlapping foliage lobes.
      for (let j = 0; j < lobes; j++) {
        const angle = (j / lobes) * Math.PI * 2 + rand() * 0.5;
        const distance = crownRadius * (0.2 + rand() * 0.42);

        const rx = cx + Math.cos(angle) * distance;
        const ry = cy + Math.sin(angle) * distance * 0.65;

        const radius = crownRadius * (0.38 + rand() * 0.34);
        const tone = palette[Math.floor(rand() * palette.length)];

        const gradient = ctx.createRadialGradient(
          rx - radius * 0.25,
          ry - radius * 0.3,
          radius * 0.05,
          rx,
          ry,
          radius,
        );

        gradient.addColorStop(0, tone);
        gradient.addColorStop(0.7, tone);
        gradient.addColorStop(1, '#193C24');

        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.ellipse(
          rx,
          ry,
          radius,
          radius * (0.72 + rand() * 0.2),
          rand() * 0.4,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Fine foliage highlights to break up the silhouette.
      for (let j = 0; j < 18; j++) {
        const angle = rand() * Math.PI * 2;
        const distance = rand() * crownRadius * 0.8;

        const lx = cx + Math.cos(angle) * distance;
        const ly = cy + Math.sin(angle) * distance * 0.65;

        const leafSize = 1 + rand() * 2;

        ctx.fillStyle =
          rand() > 0.5
            ? 'rgba(130, 174, 76, 0.55)'
            : 'rgba(20, 65, 31, 0.45)';

        ctx.beginPath();
        ctx.ellipse(
          lx,
          ly,
          leafSize * 1.5,
          leafSize,
          angle,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Builds an organic gnarled botanical trunk + diverging boughs (no straight cylinder).
 */
function createGnarledTreeTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const curves = [
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.08, 1.4, -0.05),
      new THREE.Vector3(-0.1, 2.8, 0.08),
      new THREE.Vector3(0.06, 4.1, -0.04),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.04, 2.3, 0.03),
      new THREE.Vector3(-0.75, 3.2, 0.42),
      new THREE.Vector3(-1.35, 3.95, 0.65),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.04, 2.55, -0.02),
      new THREE.Vector3(0.72, 3.35, -0.45),
      new THREE.Vector3(1.28, 4.05, -0.72),
    ]),
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 2.9, 0.05),
      new THREE.Vector3(0.22, 3.65, 0.82),
      new THREE.Vector3(0.38, 4.25, 1.25),
    ]),
  ];

  curves.forEach((curve, idx) => {
    const r = idx === 0 ? 0.24 : 0.11;
    const segs = idx === 0 ? 14 : 10;
    const tube = new THREE.TubeGeometry(curve, segs, r, 7, false);
    // Taper radius organically along trunk/boughs
    const pos = tube.attributes.position;
    const uv = tube.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getX(i);
      const taper = idx === 0 ? 1.35 - t * 0.85 : 1.0 - t * 0.68;
      const center = curve.getPointAt(Math.min(1, Math.max(0, t)));
      pos.setXYZ(
        i,
        center.x + (pos.getX(i) - center.x) * taper,
        center.y + (pos.getY(i) - center.y) * taper,
        center.z + (pos.getZ(i) - center.z) * taper,
      );
    }
    tube.computeVertexNormals();
    parts.push(tube);
  });

  // Merge non-indexed geometries cleanly
  const nonIndexed = parts.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    if (g !== p) p.dispose();
    return g;
  });

  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const mergedPos = new Float32Array(totalVerts * 3);
  const mergedNorm = new Float32Array(totalVerts * 3);
  const mergedUv = new Float32Array(totalVerts * 2);
  let offset = 0;

  for (const g of nonIndexed) {
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const u = g.attributes.uv;
    mergedPos.set(p.array as Float32Array, offset * 3);
    mergedNorm.set(n.array as Float32Array, offset * 3);
    mergedUv.set(u.array as Float32Array, offset * 2);
    offset += p.count;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(mergedPos, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(mergedNorm, 3));
  merged.setAttribute('uv', new THREE.BufferAttribute(mergedUv, 2));
  return merged;
}

function createCloudTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, w, h);
    const puffs = [
      { x: 145, y: 146, rx: 88, ry: 48, warm: true },
      { x: 235, y: 120, rx: 112, ry: 66, warm: false },
      { x: 332, y: 136, rx: 94, ry: 52, warm: true },
      { x: 192, y: 102, rx: 74, ry: 48, warm: false },
      { x: 286, y: 104, rx: 80, ry: 50, warm: false },
      { x: 250, y: 154, rx: 145, ry: 34, warm: true },
    ];

    for (const p of puffs) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.scale(1, p.ry / p.rx);
      const grad = ctx.createRadialGradient(0, -p.rx * 0.14, p.rx * 0.1, 0, 0, p.rx);
      if (p.warm) {
        grad.addColorStop(0, 'rgba(255, 245, 224, 0.94)');
        grad.addColorStop(0.55, 'rgba(247, 226, 190, 0.65)');
        grad.addColorStop(1, 'rgba(240, 210, 175, 0)');
      } else {
        grad.addColorStop(0, 'rgba(255, 253, 244, 0.98)');
        grad.addColorStop(0.6, 'rgba(242, 246, 238, 0.72)');
        grad.addColorStop(1, 'rgba(232, 238, 230, 0)');
      }
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, p.rx, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createSkyDome(): { mesh: THREE.Mesh; material: THREE.ShaderMaterial } {
  const geo = new THREE.SphereGeometry(320, 48, 28);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uZenithColor: { value: new THREE.Color('#2473B2') },
      uMidSkyColor: { value: new THREE.Color('#6AD4CA') },
      uHorizonColor: { value: new THREE.Color('#FFE09E') },
      uSunGlowColor: { value: new THREE.Color('#FFF5D4') },
      uSunDir: { value: SUN_DIR.clone() },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenithColor;
      uniform vec3 uMidSkyColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunGlowColor;
      uniform vec3 uSunDir;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y, -0.15, 1.0);
        float tLow = smoothstep(-0.04, 0.24, h);
        float tHigh = smoothstep(0.18, 0.86, h);

        vec3 sky = mix(uHorizonColor, uMidSkyColor, tLow);
        sky = mix(sky, uZenithColor, tHigh);

        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float mieScatter = pow(sunDot, 5.0) * 0.36;
        float corona = pow(sunDot, 28.0) * 0.45;
        float sunCore = smoothstep(0.9965, 0.9993, sunDot) * 0.85;
        sky += uSunGlowColor * (mieScatter + corona + sunCore);

        gl_FragColor = vec4(sky, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, material);
  mesh.renderOrder = -25;
  return { mesh, material };
}

function createCurvedGrassBladeGeometry(): THREE.BufferGeometry {
  const segs = 5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const baseWidth = 0.072;
  const height = 0.78;

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const w = baseWidth * (1 - Math.pow(t, 1.35));
    const y = t * height;
    const curveZ = Math.pow(t, 2.0) * 0.18;

    positions.push(-w * 0.5, y, curveZ);
    positions.push(w * 0.5, y, curveZ);
    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segs) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createHighDetailBoulderGeometry(): THREE.BufferGeometry {
  // Smooth subdivision-3 organic boulder (zero visible polygon facets)
  const geo = new THREE.IcosahedronGeometry(1.0, 3);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n =
      1 +
      0.14 * Math.sin(x * 2.9 + y * 2.2) +
      0.1 * Math.cos(z * 3.5 - x * 1.9) +
      0.05 * Math.sin(y * 5.2 + z * 4.1);
    const flattenY = y < 0 ? y * 0.54 : y * 0.76;
    pos.setXYZ(i, x * n * 1.15, flattenY * n, z * n);
  }
  geo.computeVertexNormals();
  return geo;
}

function createVolumetricSunbeamTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const horiz = ctx.createLinearGradient(0, 0, w, 0);
    horiz.addColorStop(0, 'rgba(255, 240, 200, 0)');
    horiz.addColorStop(0.5, 'rgba(255, 240, 200, 1)');
    horiz.addColorStop(1, 'rgba(255, 240, 200, 0)');
    ctx.fillStyle = horiz;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = 'destination-in';
    const vert = ctx.createLinearGradient(0, 0, 0, h);
    vert.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
    vert.addColorStop(0.6, 'rgba(255, 255, 255, 0.35)');
    vert.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = vert;
    ctx.fillRect(0, 0, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function getAdaptiveGrassBladeCount(): number {
  if (typeof window === 'undefined') return 1000000; // 10 lakhs
  const isNarrowOrTouch =
    window.innerWidth <= 768 ||
    (typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches);
  if (isNarrowOrTouch) return 1000000; // 5 lakhs

  const nav = window.navigator as Navigator & { deviceMemory?: number };
  const mem = nav.deviceMemory ?? 4;
  const cores = nav.hardwareConcurrency ?? 4;
  const dpr = window.devicePixelRatio || 1;
  if (mem >= 8 && cores >= 8 && dpr >= 1.5) {
    return 1250000;
  }
  return 1150000;
}

export function createStylizedEnvironment(maxAnisotropy = 4): StylizedEnvironmentController {
  const group = new THREE.Group();
  group.name = 'PhotorealCinematicEnvironment';

  const disposables: Array<{ dispose: () => void }> = [];
  const texLoader = new THREE.TextureLoader();

  // Load Poly Haven 1K CC0 PBR texture sets (served locally from /assets/pbr/)
  const grassDiff = loadPbrMap(texLoader, '/assets/pbr/aerial_grass_rock_diff_1k.jpg', 36, maxAnisotropy, true, disposables);
  const grassNorm = loadPbrMap(texLoader, '/assets/pbr/aerial_grass_rock_nor_gl_1k.jpg', 36, maxAnisotropy, false, disposables);
  const grassRough = loadPbrMap(texLoader, '/assets/pbr/aerial_grass_rock_rough_1k.jpg', 36, maxAnisotropy, false, disposables);

  const rockDiff = loadPbrMap(texLoader, '/assets/pbr/rock_pitted_mossy_diff_1k.jpg', 2, maxAnisotropy, true, disposables);
  const rockNorm = loadPbrMap(texLoader, '/assets/pbr/rock_pitted_mossy_nor_gl_1k.jpg', 2, maxAnisotropy, false, disposables);
  const rockRough = loadPbrMap(texLoader, '/assets/pbr/rock_pitted_mossy_rough_1k.jpg', 2, maxAnisotropy, false, disposables);

  const barkDiff = loadPbrMap(texLoader, '/assets/pbr/pine_bark_diff_1k.jpg', 2, maxAnisotropy, true, disposables);
  const barkNorm = loadPbrMap(texLoader, '/assets/pbr/pine_bark_nor_gl_1k.jpg', 2, maxAnisotropy, false, disposables);

  // 1. Volumetric Golden-Hour Sky Dome
  const sky = createSkyDome();
  group.add(sky.mesh);
  disposables.push(sky.mesh.geometry, sky.material);

  // 2. Seamless Continuous PBR Terrain (Poly Haven aerial_grass_rock + smooth atmospheric scattering)
  const terrainGeo = new THREE.PlaneGeometry(540, 540, 112, 112);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const aStreamFactor = new Float32Array(tPos.count);

  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const z = tPos.getZ(i);
    tPos.setY(i, sampleMeadowHeight(x, z));
    aStreamFactor[i] = sampleStreamFactor(x, z);
  }
  terrainGeo.setAttribute('aStreamFactor', new THREE.BufferAttribute(aStreamFactor, 1));
  terrainGeo.computeVertexNormals();

  const terrainUniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uHorizonColor: { value: SCATTER_HORIZON_COLOR.clone() },
    uSunScatterColor: { value: SCATTER_SUN_COLOR.clone() },
  };

  const terrainMat = new THREE.MeshStandardMaterial({
    map: grassDiff,
    normalMap: grassNorm,
    normalScale: new THREE.Vector2(1.15, 1.15),
    roughnessMap: grassRough,
    roughness: 0.92,
    metalness: 0.02,
    fog: false,
  });
  terrainMat.onBeforeCompile = (shader) => {
    shader.uniforms.uSunDir = terrainUniforms.uSunDir;
    shader.uniforms.uHorizonColor = terrainUniforms.uHorizonColor;
    shader.uniforms.uSunScatterColor = terrainUniforms.uSunScatterColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aStreamFactor;
        varying float vStreamFactor;
        varying vec3 vTerrWorldPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vStreamFactor = aStreamFactor;
        vTerrWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uSunDir;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunScatterColor;
        varying float vStreamFactor;
        varying vec3 vTerrWorldPos;`,
      )
      .replace(
        '#include <dithering_fragment>',
        `
        // Rich cinema-grade lush meadow tinting harmonized continuously from foreground into misty forest hills
        vec3 wetSlate = vec3(0.18, 0.28, 0.25);
        vec3 brightMeadow = gl_FragColor.rgb * vec3(0.88, 1.28, 0.62);
        float radFromCenter = length(vTerrWorldPos.xz);
        float forestFloorMask = smoothstep(38.0, 90.0, radFromCenter);
        vec3 shadedForestFloor = gl_FragColor.rgb * vec3(0.56, 0.96, 0.44);
        vec3 baseGround = mix(brightMeadow, shadedForestFloor, forestFloorMask);
        gl_FragColor.rgb = mix(
          baseGround,
          wetSlate,
          smoothstep(0.18, 0.8, vStreamFactor)
        );
        float elev = clamp(
          (vTerrWorldPos.y + 4.0) / 24.0,
          0.0,
          1.0
        );
        gl_FragColor.rgb = mix(
          gl_FragColor.rgb,
          vec3(0.24, 0.56, 0.42),
          smoothstep(0.46, 0.96, elev)
        );

        float vDist = length(cameraPosition - vTerrWorldPos);
        vec3 viewDir = normalize(vTerrWorldPos - cameraPosition);
        float sunAlign = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 4.0);
        vec3 scatterCol = mix(uHorizonColor, uSunScatterColor, sunAlign * 0.24);
        float scatter = 1.0 - exp(-0.000038 * vDist * vDist);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, scatterCol, clamp(scatter, 0.0, 0.90));
        #include <dithering_fragment>`,
      );
  };
  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  disposables.push(terrainGeo, terrainMat);

  // 3. Organically Flowing Valley Water Body (Refraction, Caustics, Fresnel & Unified Wind Ripples)
  const waterGeo = new THREE.PlaneGeometry(140, 230, 80, 120);
  waterGeo.rotateX(-Math.PI / 2);
  const wPos = waterGeo.attributes.position;
  for (let i = 0; i < wPos.count; i++) {
    const z = wPos.getZ(i) - 122;
    const x = wPos.getX(i) + sampleStreamCenterX(z) * 0.42;
    wPos.setXYZ(i, x, WATER_LEVEL, z);
  }
  waterGeo.computeVertexNormals();

  const waterMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uWindDir: { value: WIND_DIR.clone() },
      uSunDir: { value: SUN_DIR.clone() },
      uCameraPos: { value: new THREE.Vector3() },
      uHorizonColor: { value: SCATTER_HORIZON_COLOR.clone() },
      uSunScatterColor: { value: SCATTER_SUN_COLOR.clone() },
    },
    vertexShader: `
      uniform float uTime;
      uniform vec2 uWindDir;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        float wave = sin(dot(wp.xz, uWindDir) * 0.65 - uTime * 1.1) * 0.024;
        wp.y += wave;
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec2 uWindDir;
      uniform vec3 uSunDir;
      uniform vec3 uCameraPos;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunScatterColor;

      varying vec3 vWorldPos;
      varying float vDist;

      float streamCenter(float z) {
        return -10.0 + sin(z * 0.026 + 0.5) * 22.0 + cos(z * 0.012) * 9.0;
      }

      void main() {
        float z = vWorldPos.z;
        if (z > -12.5) discard;
        float zFade = smoothstep(-12.5, -24.0, z);
        float centerX = streamCenter(z);
        float halfW = 5.4 + sin(z * 0.05) * 1.1;
        float distFromCenter = abs(vWorldPos.x - centerX);
        float depth = zFade * (1.0 - smoothstep(halfW * 0.3, halfW * 1.18, distFromCenter));
        if (depth <= 0.01) discard;

        vec2 flowUv = vWorldPos.xz * 0.55 + vec2(0.0, uTime * 0.42) + uWindDir * (uTime * 0.16);
        float r1 = sin(flowUv.x * 3.4 + flowUv.y * 2.1 + uTime * 1.35);
        float r2 = cos(flowUv.x * 2.7 - flowUv.y * 3.8 - uTime * 1.05);
        vec3 waterNormal = normalize(vec3((r1 + r2) * 0.09, 1.0, (r1 - r2) * 0.09));

        float caustic = pow(max(0.0, sin(flowUv.x * 4.5 + r1) * cos(flowUv.y * 4.2 + r2)), 3.0);
        vec3 deepAqua = vec3(0.08, 0.34, 0.36);
        vec3 shallowEmerald = vec3(0.25, 0.54, 0.47);
        vec3 baseWater = mix(shallowEmerald, deepAqua, smoothstep(0.15, 0.85, depth));
        baseWater += vec3(0.32, 0.42, 0.35) * caustic * 0.42;

        vec3 viewDir = normalize(uCameraPos - vWorldPos);
        float fresnel = pow(1.0 - max(dot(viewDir, waterNormal), 0.0), 3.4);
        vec3 skyRefl = mix(vec3(0.45, 0.72, 0.75), vec3(0.96, 0.85, 0.64), fresnel);

        vec3 sunHalf = normalize(normalize(vec3(-uSunDir.x, 0.42, -uSunDir.z)) + viewDir);
        float sunGlint = pow(max(dot(waterNormal, sunHalf), 0.0), 72.0) * 1.35;

        float foam = smoothstep(0.04, 0.16, depth) * (1.0 - smoothstep(0.16, 0.34, depth));
        foam *= 0.45 + 0.55 * sin(vWorldPos.z * 2.4 + uTime * 1.8);

        vec3 col = mix(baseWater, skyRefl, clamp(fresnel * 0.82, 0.1, 0.88));
        col += vec3(1.0, 0.94, 0.78) * sunGlint;
        col = mix(col, vec3(0.92, 0.96, 0.93), clamp(foam * 0.55, 0.0, 0.65));

        float sunAlign = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 4.0);
        vec3 scatterCol = mix(uHorizonColor, uSunScatterColor, sunAlign * 0.75);
        float scatter = 1.0 - exp(-0.000038 * vDist * vDist);
        col = mix(col, scatterCol, clamp(scatter, 0.0, 0.94));

        float alpha = smoothstep(0.01, 0.22, depth) * 0.88;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const waterMesh = new THREE.Mesh(waterGeo, waterMat);
  waterMesh.renderOrder = -5;
  disposables.push(waterGeo, waterMat);

  // 4. High-Detail Moss-Covered Boulders (Poly Haven rock_pitted_mossy PBR)
  const ROCK_COUNT = 72;
  const rockGeo = createHighDetailBoulderGeometry();
  const rockMat = new THREE.MeshStandardMaterial({
    map: rockDiff,
    normalMap: rockNorm,
    normalScale: new THREE.Vector2(1.25, 1.25),
    roughnessMap: rockRough,
    roughness: 0.86,
    metalness: 0.04,
    fog: false,
  });
  rockMat.onBeforeCompile = (shader) => {
    shader.uniforms.uHorizonColor = terrainUniforms.uHorizonColor;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRockWorldPos;')
      .replace(
        '#include <worldpos_vertex>',
        '#include <worldpos_vertex>\nvRockWorldPos = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uHorizonColor;\nvarying vec3 vRockWorldPos;')
      .replace(
        '#include <dithering_fragment>',
        `
        float vDist = length(cameraPosition - vRockWorldPos);
        float scatter = 1.0 - exp(-0.000038 * vDist * vDist);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uHorizonColor, clamp(scatter, 0.0, 0.92));
        #include <dithering_fragment>`,
      );
  };
  const rockInstanced = new THREE.InstancedMesh(rockGeo, rockMat, ROCK_COUNT);
  rockInstanced.frustumCulled = false;

  const dummy = new THREE.Object3D();
  let seed = 7711;
  const nextRand = () => {
    seed = (seed * 48271) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < ROCK_COUNT; i++) {
    let rx: number;
    let rz: number;
    if (i < 42) {
      rz = -18 - nextRand() * 92;
      const side = nextRand() > 0.5 ? 1 : -1;
      rx = sampleStreamCenterX(rz) + side * (4.2 + nextRand() * 3.8);
    } else {
      const rad = 22 + nextRand() * 68;
      const ang = nextRand() * Math.PI * 2;
      rx = Math.cos(ang) * rad;
      rz = Math.sin(ang) * rad;
    }
    const ry = sampleMeadowHeight(rx, rz) - 0.15;
    dummy.position.set(rx, ry, rz);
    dummy.rotation.set((nextRand() - 0.5) * 0.25, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.25);
    const s = 0.55 + nextRand() * 1.45;
    dummy.scale.set(s * (0.9 + nextRand() * 0.5), s * (0.65 + nextRand() * 0.35), s);
    dummy.updateMatrix();
    rockInstanced.setMatrixAt(i, dummy.matrix);
  }
  rockInstanced.instanceMatrix.needsUpdate = true;
  disposables.push(rockGeo, rockMat);

  // 5. High-Detail Botanical Trees (Gnarled PBR Bark Trunks + Layered Leaf-Sprig Foliage Cards)
  const TREE_COUNT = 34;
  const SPRIGS_PER_TREE = 36;
  const TOTAL_SPRIGS = TREE_COUNT * SPRIGS_PER_TREE;

  const trunkGeo = createGnarledTreeTrunkGeometry();
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkDiff,
    normalMap: barkNorm,
    normalScale: new THREE.Vector2(1.1, 1.1),
    roughness: 0.92,
  });
  const trunkInstanced = new THREE.InstancedMesh(trunkGeo, trunkMat, TREE_COUNT);
  trunkInstanced.frustumCulled = false;

  const leafTex = createBotanicalLeafClusterTexture();
  const sprigGeo = new THREE.PlaneGeometry(2.4, 2.4);
  const sprigMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWindDir: { value: WIND_DIR.clone() },
      uLeafMap: { value: leafTex },
      uSunDir: { value: SUN_DIR.clone() },
      uHorizonColor: { value: SCATTER_HORIZON_COLOR.clone() },
    },
    vertexShader: `
      attribute float aCrownShade;
      uniform float uTime;
      uniform vec2 uWindDir;
      varying vec2 vUv;
      varying float vCrownShade;
      varying float vDist;

      void main() {
        vUv = uv;
        vCrownShade = aCrownShade;

        vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // Unified global wind wave (zero chaotic jitter)
        float primaryWave = sin(dot(baseWorld.xz, uWindDir) * 0.12 - uTime * 0.85);
        float secondaryWave = sin(dot(baseWorld.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.18 - uTime * 0.6);
        float windAmt = (primaryWave + 0.35 * secondaryWave) * 0.22 * smoothstep(0.1, 0.9, uv.y);

        vec3 pos = position;
        pos.x += windAmt * uWindDir.x;
        pos.z += windAmt * uWindDir.y;

        vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uLeafMap;
      uniform vec3 uHorizonColor;
      varying vec2 vUv;
      varying float vCrownShade;
      varying float vDist;

      void main() {
        vec4 tex = texture2D(uLeafMap, vUv);
        if (tex.a < 0.38) discard;

        // Canopy ambient occlusion + warm golden-hour outer crown highlights
        vec3 col = tex.rgb * mix(vec3(0.55, 0.65, 0.56), vec3(1.12, 1.08, 0.86), vCrownShade);

        float scatter = 1.0 - exp(-0.000038 * vDist * vDist);
        col = mix(col, uHorizonColor, clamp(scatter, 0.0, 0.92));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const sprigInstanced = new THREE.InstancedMesh(sprigGeo, sprigMat, TOTAL_SPRIGS);
  sprigInstanced.frustumCulled = false;
  const aCrownShade = new Float32Array(TOTAL_SPRIGS);

  let placedTrees = 0;
  let sprigCursor = 0;
  let guard = 0;
  const crownTips = [
    new THREE.Vector3(0, 4.35, 0),
    new THREE.Vector3(-1.35, 4.05, 0.65),
    new THREE.Vector3(1.28, 4.15, -0.72),
    new THREE.Vector3(0.38, 4.35, 1.25),
  ];

  while (placedTrees < TREE_COUNT && guard < 750) {
    guard++;
    const ang = nextRand() * Math.PI * 2;
    const rad = 32 + nextRand() * 52;
    const tx = Math.cos(ang) * rad;
    const tz = Math.sin(ang) * rad;
    // Keep the entire foreground camera pan & ±45° orbit corridor completely clear of blocking trees
    if (tz > -10 && Math.abs(tx) < 56) continue;
    if (sampleStreamFactor(tx, tz) > 0.28) continue;

    const ty = sampleMeadowHeight(tx, tz) - 0.1;
    const ts = 0.85 + nextRand() * 0.7;
    const tRotY = nextRand() * Math.PI * 2;
    dummy.position.set(tx, ty, tz);
    dummy.rotation.set(0, tRotY, 0);
    dummy.scale.set(ts, ts * (0.92 + nextRand() * 0.2), ts);
    dummy.updateMatrix();
    trunkInstanced.setMatrixAt(placedTrees, dummy.matrix);

    const treeMat4 = dummy.matrix.clone();
    const localTip = new THREE.Vector3();
    for (let s = 0; s < SPRIGS_PER_TREE; s++) {
      const cluster = crownTips[s % crownTips.length];
      localTip.set(
        cluster.x + (nextRand() - 0.5) * 2.1,
        cluster.y + (nextRand() - 0.35) * 1.5,
        cluster.z + (nextRand() - 0.5) * 2.1,
      );
      localTip.applyMatrix4(treeMat4);

      dummy.position.copy(localTip);
      dummy.rotation.set(
        (nextRand() - 0.5) * 0.85,
        nextRand() * Math.PI * 2,
        (nextRand() - 0.5) * 0.85,
      );
      const cardScale = (0.85 + nextRand() * 0.65) * ts;
      dummy.scale.setScalar(cardScale);
      dummy.updateMatrix();
      sprigInstanced.setMatrixAt(sprigCursor, dummy.matrix);
      aCrownShade[sprigCursor] = THREE.MathUtils.clamp((localTip.y - ty) / (5.4 * ts), 0, 1);
      sprigCursor++;
    }

    placedTrees++;
  }
  trunkInstanced.count = placedTrees;
  trunkInstanced.instanceMatrix.needsUpdate = true;
  sprigInstanced.count = sprigCursor;
  sprigInstanced.instanceMatrix.needsUpdate = true;
  sprigGeo.setAttribute('aCrownShade', new THREE.InstancedBufferAttribute(aCrownShade, 1));
  disposables.push(trunkGeo, trunkMat, leafTex, sprigGeo, sprigMat);

  // 6. Adaptive Velvety Grass Blades (scales safely across mobile, laptop, and high-DPI desktops)
  const BLADE_COUNT = getAdaptiveGrassBladeCount();
  const bladeGeo = createCurvedGrassBladeGeometry();
  const aColorVar = new Float32Array(BLADE_COUNT);
  const aDewSeed = new Float32Array(BLADE_COUNT);

  const grassMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWindDir: { value: WIND_DIR.clone() },
      uCameraPos: { value: new THREE.Vector3() },
      uBaseColor: { value: new THREE.Color('#135424') },
      uMidColor: { value: new THREE.Color('#34AD44') },
      uTipColor: { value: new THREE.Color('#B8EE5C') },
      uSunDir: { value: SUN_DIR.clone() },
      uHorizonColor: { value: SCATTER_HORIZON_COLOR.clone() },
      uSunScatterColor: { value: SCATTER_SUN_COLOR.clone() },
    },
    vertexShader: `
      attribute float aColorVar;
      attribute float aDewSeed;

      uniform float uTime;
      uniform vec2 uWindDir;

      varying vec2 vUv;
      varying float vColorVar;
      varying float vDewSeed;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vUv = uv;
        vColorVar = aColorVar;
        vDewSeed = aDewSeed;

        vec4 worldBase = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        // Cohesive global wind wave synchronized identically with tree foliage & water ripples
        float primaryWave = sin(dot(worldBase.xz, uWindDir) * 0.12 - uTime * 0.85);
        float secondaryWave = sin(dot(worldBase.xz, vec2(-uWindDir.y, uWindDir.x)) * 0.18 - uTime * 0.6);
        float sway = (primaryWave + 0.35 * secondaryWave) * pow(uv.y, 1.75) * 0.25;

        vec3 displaced = position;
        displaced.x += sway * uWindDir.x;
        displaced.z += sway * uWindDir.y;

        vec4 worldPos = modelMatrix * instanceMatrix * vec4(displaced, 1.0);
        vWorldPos = worldPos.xyz;
        vec4 mvPosition = viewMatrix * worldPos;
        vDist = length(mvPosition.xyz);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      uniform vec3 uBaseColor;
      uniform vec3 uMidColor;
      uniform vec3 uTipColor;
      uniform vec3 uSunDir;
      uniform vec3 uCameraPos;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunScatterColor;

      varying vec2 vUv;
      varying float vColorVar;
      varying float vDewSeed;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vec3 col = mix(uBaseColor, uMidColor, smoothstep(0.0, 0.52, vUv.y));
        col = mix(col, uTipColor, smoothstep(0.45, 1.0, vUv.y));
        col *= 0.86 + vColorVar * 0.28;

        float vein = sin(vUv.x * 24.0) * 0.05 + (1.0 - abs(vUv.x - 0.5) * 2.0) * 0.08;
        col += vec3(vein * 0.45, vein * 0.72, vein * 0.22);

        vec3 viewDir = normalize(uCameraPos - vWorldPos);
        vec3 halfVec = normalize(normalize(vec3(-uSunDir.x, 0.42, -uSunDir.z)) + viewDir);
        float fresnel = pow(1.0 - max(dot(viewDir, vec3(0.0, 1.0, 0.0)), 0.0), 2.5);
        float dewMask = step(0.68, fract(vDewSeed * 19.37)) * smoothstep(0.32, 0.92, vUv.y);
        float dewSpot = smoothstep(0.84, 0.98, sin(vUv.y * 42.0 + vDewSeed * 31.0)) *
                        smoothstep(0.28, 0.95, abs(vUv.x - 0.5) * 2.0);
        float sparkle = pow(max(halfVec.y, 0.0), 10.0) * 0.9 + fresnel * 0.35;
        col += vec3(1.0, 0.97, 0.84) * dewMask * dewSpot * sparkle * 1.15;

        float sunAlign = pow(max(dot(-viewDir, normalize(uSunDir)), 0.0), 4.0);
        vec3 scatterCol = mix(uHorizonColor, uSunScatterColor, sunAlign * 0.75);
        float scatter = 1.0 - exp(-0.000038 * vDist * vDist);
        col = mix(col, scatterCol, clamp(scatter, 0.0, 0.94));

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const grassInstanced = new THREE.InstancedMesh(bladeGeo, grassMat, BLADE_COUNT);
  grassInstanced.frustumCulled = false;

  let placedBlades = 0;
  let bladeGuard = 0;
  while (placedBlades < BLADE_COUNT && bladeGuard < BLADE_COUNT * 2) {
    bladeGuard++;
    // Start from 0 so there is zero bare circular hole at the center, extending into distant treeline
    const radius = Math.pow(nextRand(), 0.56) * 86;
    const angle = nextRand() * Math.PI * 2;
    const gx = Math.cos(angle) * radius;
    const gz = Math.sin(angle) * radius;

    if (sampleStreamFactor(gx, gz) > 0.22) continue;

    const gy = sampleMeadowHeight(gx, gz) - 0.04;
    dummy.position.set(gx, gy, gz);
    dummy.rotation.set((nextRand() - 0.5) * 0.16, nextRand() * Math.PI * 2, (nextRand() - 0.5) * 0.14);
    const scaleY = 0.72 + nextRand() * 0.85;
    const scaleXZ = 0.85 + nextRand() * 0.7;
    dummy.scale.set(scaleXZ, scaleY, scaleXZ);
    dummy.updateMatrix();

    grassInstanced.setMatrixAt(placedBlades, dummy.matrix);
    aColorVar[placedBlades] = nextRand();
    aDewSeed[placedBlades] = nextRand();
    placedBlades++;
  }
  grassInstanced.count = placedBlades;
  grassInstanced.instanceMatrix.needsUpdate = true;
  bladeGeo.setAttribute('aColorVar', new THREE.InstancedBufferAttribute(aColorVar, 1));
  bladeGeo.setAttribute('aDewSeed', new THREE.InstancedBufferAttribute(aDewSeed, 1));
  disposables.push(bladeGeo, grassMat);

  // 6b. Optimized Single-Draw-Call Distant Forest Canopy Wall (bridges 3D forest to mountain foothills with zero lag)
  const FOREST_BACKDROP_COUNT = 170;
  const backdropTex = createForestBackdropTexture();
  // Wide card with submerged root skirt (-2.5 units below terrain sample) to prevent hillside gaps
  const backdropGeo = new THREE.PlaneGeometry(26, 15.0);
  backdropGeo.translate(0, 5.0, 0);
  const aForestTint = new Float32Array(FOREST_BACKDROP_COUNT);

  const backdropMat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uWindDir: { value: WIND_DIR.clone() },
      uBackdropMap: { value: backdropTex },
      uSunDir: { value: SUN_DIR.clone() },
      uHorizonColor: { value: SCATTER_HORIZON_COLOR.clone() },
      uSunScatterColor: { value: SCATTER_SUN_COLOR.clone() },
    },
    vertexShader: `
      attribute float aForestTint;
      uniform float uTime;
      uniform vec2 uWindDir;
      varying vec2 vUv;
      varying float vForestTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vUv = uv;
        vForestTint = aForestTint;
        vec4 baseWorld = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float sway = sin(dot(baseWorld.xz, uWindDir) * 0.08 - uTime * 0.7) * 0.16 * smoothstep(0.25, 1.0, uv.y);
        vec3 pos = position;
        pos.x += sway;
        vec4 wp = modelMatrix * instanceMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        vec4 mv = viewMatrix * wp;
        vDist = length(mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      uniform sampler2D uBackdropMap;
      uniform vec3 uSunDir;
      uniform vec3 uHorizonColor;
      uniform vec3 uSunScatterColor;
      varying vec2 vUv;
      varying float vForestTint;
      varying vec3 vWorldPos;
      varying float vDist;

      void main() {
        vec4 tex = texture2D(uBackdropMap, vUv);
        // Smooth horizontal edge feathering prevents straight vertical quad seams
        float sideFade = smoothstep(0.0, 0.09, vUv.x) * smoothstep(1.0, 0.91, vUv.x);
        if (tex.a * sideFade < 0.34) discard;

        // Ground-matched forest green gradient + subtle horizon atmospheric scattering
        float rootAo = mix(0.72, 1.0, smoothstep(0.0, 0.32, vUv.y));
        vec3 depthTint = mix(vec3(0.56, 0.86, 0.62), vec3(0.96, 1.08, 0.84), vForestTint);
        vec3 col = tex.rgb * depthTint * rootAo;

        vec3 viewDir = normalize(vWorldPos - cameraPosition);
        float sunAlign = pow(max(dot(viewDir, normalize(uSunDir)), 0.0), 4.0);
        vec3 scatterCol = mix(uHorizonColor, uSunScatterColor, sunAlign * 0.24);
        // Stronger atmospheric perspective for distant forest layers.
        float scatter = 1.0 - exp(-0.00005 * vDist * vDist);
        float fogAmount = clamp(scatter, 0.0, 0.92);
        col = mix(col, scatterCol, fogAmount);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const forestBackdropInstanced = new THREE.InstancedMesh(
    backdropGeo,
    backdropMat,
    FOREST_BACKDROP_COUNT,
  );
  forestBackdropInstanced.frustumCulled = false;

  // Stratified panoramic arc (+0.08π to -1.08π) across rear & flanks eliminates all horizon gaps
  let placedBackdrop = 0;
  const ringCapacity = Math.ceil(FOREST_BACKDROP_COUNT / 3);
  for (let i = 0; i < FOREST_BACKDROP_COUNT; i++) {
    const ring = i % 3;
    const slotInRing = Math.floor(i / 3);
    const tArc = (slotInRing + 0.15 + nextRand() * 0.7) / ringCapacity;
    const ang = 0.08 * Math.PI - tArc * (1.16 * Math.PI);
    const rad =
      ring === 0
        ? 76 + nextRand() * 24
        : ring === 1
          ? 106 + nextRand() * 28
          : 138 + nextRand() * 34;
    const fx = Math.cos(ang) * rad;
    const fz = Math.sin(ang) * rad;
    if (fz > -6 && Math.abs(fx) < 60) continue;

    const fy = sampleMeadowHeight(fx, fz);
    const yawToCenter = Math.atan2(-fx, -fz) + (nextRand() - 0.5) * 0.35;
    // More organic variation in tree silhouettes and canopy proportions.
    const wScale = (0.85 + nextRand() * 0.85) * (1 + ring * 0.18);
    const hScale = (0.85 + nextRand() * 0.75) * (1 + ring * 0.14);
    const flipX = nextRand() > 0.5 ? -1 : 1;

    dummy.position.set(fx, fy, fz);
    dummy.rotation.set(0, yawToCenter, 0);
    dummy.scale.set(wScale * flipX, hScale, 1);
    dummy.updateMatrix();
    forestBackdropInstanced.setMatrixAt(placedBackdrop, dummy.matrix);
    aForestTint[placedBackdrop] = ring === 0 ? 0.55 + nextRand() * 0.45 : ring === 1 ? 0.25 + nextRand() * 0.45 : nextRand() * 0.35;
    placedBackdrop++;
  }
  forestBackdropInstanced.count = placedBackdrop;
  forestBackdropInstanced.instanceMatrix.needsUpdate = true;
  backdropGeo.setAttribute('aForestTint', new THREE.InstancedBufferAttribute(aForestTint, 1));
  disposables.push(backdropTex, backdropGeo, backdropMat);

  const groundAnchor = new THREE.Group();
  groundAnchor.add(
    terrainMesh,
    waterMesh,
    rockInstanced,
    trunkInstanced,
    sprigInstanced,
    forestBackdropInstanced,
    grassInstanced,
  );
  group.add(groundAnchor);

  // 7. Volumetric Golden-Hour Light Shafts
  const beamTex = createVolumetricSunbeamTexture();
  const beamGeo = new THREE.PlaneGeometry(26, 68);
  const beamMat = new THREE.MeshBasicMaterial({
    map: beamTex,
    transparent: true,
    opacity: 0.085,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  disposables.push(beamTex, beamGeo, beamMat);

  const beamConfigs = [
    { x: -46, y: 18, z: -72, rz: -0.44, s: 1.1 },
    { x: -24, y: 20, z: -84, rz: -0.42, s: 1.3 },
    { x: -4, y: 21, z: -92, rz: -0.4, s: 1.2 },
  ];
  beamConfigs.forEach((cfg) => {
    const m = new THREE.Mesh(beamGeo, beamMat);
    m.position.set(cfg.x, cfg.y, cfg.z);
    m.rotation.z = cfg.rz;
    m.scale.setScalar(cfg.s);
    m.renderOrder = -8;
    group.add(m);
  });

  // 8. Dynamic Drifting Overhead Cumulus Clouds
  const cloudTex = createCloudTexture();
  const cloudGeo = new THREE.PlaneGeometry(38, 19);
  const cloudMat = new THREE.MeshBasicMaterial({
    map: cloudTex,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: false,
  });
  disposables.push(cloudTex, cloudGeo, cloudMat);

  const clouds: CloudInstance[] = [];
  const cloudSeeds = [
    { x: -78, y: 9.5, z: -116, s: 1.5, spd: 0.58 },
    { x: -26, y: 12.0, z: -132, s: 1.85, spd: 0.45 },
    { x: 32, y: 8.5, z: -108, s: 1.4, spd: 0.68 },
    { x: 86, y: 11.2, z: -126, s: 1.7, spd: 0.5 },
    { x: -104, y: 7.5, z: -96, s: 1.25, spd: 0.78 },
    { x: 64, y: 7.8, z: -100, s: 1.3, spd: 0.72 },
    { x: -48, y: 14.5, z: -148, s: 2.1, spd: 0.34 },
    { x: 52, y: 15.0, z: -154, s: 2.2, spd: 0.32 },
  ];

  cloudSeeds.forEach((cfg, idx) => {
    const mesh = new THREE.Mesh(cloudGeo, cloudMat);
    mesh.position.set(cfg.x, cfg.y, cfg.z);
    mesh.scale.setScalar(cfg.s);
    mesh.rotation.y = Math.atan2(-cfg.x, -cfg.z) * 0.22;
    mesh.renderOrder = -12;
    group.add(mesh);
    clouds.push({
      mesh,
      speed: cfg.spd,
      baseY: cfg.y,
      bobPhase: idx * 0.9,
      wrapLimit: 160,
    });
  });

  return {
    group,
    setBaseY(y: number) {
      groundAnchor.position.y = y - 1.2;
    },
    update(dt: number, elapsedSeconds: number, cameraPos: THREE.Vector3) {
      waterMat.uniforms.uTime.value = elapsedSeconds;
      waterMat.uniforms.uCameraPos.value.copy(cameraPos);
      sprigMat.uniforms.uTime.value = elapsedSeconds;
      backdropMat.uniforms.uTime.value = elapsedSeconds;
      grassMat.uniforms.uTime.value = elapsedSeconds;
      grassMat.uniforms.uCameraPos.value.copy(cameraPos);

      beamMat.opacity = 0.075 + Math.sin(elapsedSeconds * 0.45) * 0.015;

      for (const cloud of clouds) {
        cloud.mesh.position.x += cloud.speed * dt;
        cloud.mesh.position.y = cloud.baseY + Math.sin(elapsedSeconds * 0.22 + cloud.bobPhase) * 0.42;
        if (cloud.mesh.position.x > cloud.wrapLimit) {
          cloud.mesh.position.x = -cloud.wrapLimit;
        }
      }
    },
    dispose() {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
