import * as THREE from 'three';

import { CHARACTERS, createHanMateFace } from './HanMateFace';

const PORTRAIT_ASPECT = 1536 / 1451;
const IMAGE_WIDTH = 1536;
const IMAGE_HEIGHT = 1451;

const EMOTION_MOTION = {
  idle: { roll: 0, pitch: 0, yaw: 0, bob: 0.014 },
  happy: { roll: 0.032, pitch: -0.02, yaw: 0.03, bob: 0.02 },
  thinking: { roll: -0.048, pitch: 0.025, yaw: -0.09, bob: 0.01 },
  surprised: { roll: 0, pitch: -0.055, yaw: 0, bob: 0.026 },
  sad: { roll: 0.035, pitch: 0.085, yaw: -0.03, bob: 0.006 },
  encouraging: { roll: 0.02, pitch: -0.028, yaw: 0.04, bob: 0.02 },
  speaking: { roll: 0, pitch: -0.01, yaw: 0, bob: 0.016 },
  listening: { roll: 0.055, pitch: 0.015, yaw: 0.075, bob: 0.015 },
  waving: { roll: -0.028, pitch: -0.018, yaw: 0.04, bob: 0.022 },
};

const CHARACTER_COLORS = {
  'wang-lin': {
    bg: 0x0d1526,
    fog: 0x101c33,
    rim: 0x7cb3ff,
    key: 0xffe9d2,
    particle: 0x9ec9ff,
    pedestal: 0x1d2b45,
  },
  'li-muwan': {
    bg: 0x10192b,
    fog: 0x16243d,
    rim: 0x9bd7ff,
    key: 0xfff0e4,
    particle: 0xd4ecff,
    pedestal: 0x263956,
  },
};

// Các biểu cảm có tư thế/bàn tay riêng biệt trong bộ ảnh 3D (expressions-3d)
// sẽ hiển thị đúng ảnh biểu cảm 3D trên lưới cong chiều sâu để không bị mất tay vẫy / tay dưới cằm.
const POSE_EXPRESSIONS = new Set([
  'happy',
  'thinking',
  'surprised',
  'sad',
  'encouraging',
  'listening',
  'waving',
]);

function gaussian(dx, dy, rx, ry) {
  const x = dx / rx;
  const y = dy / ry;
  return Math.exp(-(x * x + y * y));
}

function createSculptedPortraitGeometry(width, height, characterId, segmentsX = 72, segmentsY = 68) {
  const geometry = new THREE.PlaneGeometry(width, height, segmentsX, segmentsY);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const c = CHARACTERS[characterId] || CHARACTERS['wang-lin'];

  // Chuyển tọa độ tâm mặt (pixel ảnh 1536x1451) sang UV (y hướng lên).
  const faceX = c.mid[0] / IMAGE_WIDTH;
  const faceY = 1 - c.mid[1] / IMAGE_HEIGHT;
  const cos = Math.cos(c.angle);
  const sin = Math.sin(c.angle);

  for (let i = 0; i < pos.count; i += 1) {
    const u = uv.getX(i);
    const v = uv.getY(i);

    // Tọa độ xoay theo trục nghiêng đầu của nhân vật để mũi/má/trán nổi đúng vị trí.
    const rawX = (u - faceX) * (IMAGE_WIDTH / c.dist);
    const rawY = ((1 - v) - (1 - faceY)) * (IMAGE_HEIGHT / c.dist);
    const lx = rawX * cos + rawY * sin;
    const ly = rawY * cos - rawX * sin;

    // Khối đầu 3D (hình cầu thuôn nhẹ ở cằm).
    const headDome = 0.56 * gaussian(lx, ly - 0.12, 0.92, 1.15);
    // Vùng trán hơi nhô.
    const forehead = 0.08 * gaussian(lx, ly + 0.56, 0.58, 0.42);
    // Sống mũi và chóp mũi nổi bật để ánh sáng & parallax 3D rõ nét.
    const noseBridge = 0.14 * gaussian(lx, ly - 0.22, 0.12, 0.34);
    const noseTip = 0.17 * gaussian(lx, ly - 0.54, 0.13, 0.14);
    // Gò má hai bên.
    const cheekL = 0.11 * gaussian(lx + 0.42, ly - 0.42, 0.32, 0.26);
    const cheekR = 0.11 * gaussian(lx - 0.42, ly - 0.42, 0.32, 0.26);
    // Hốc mắt lõm nhẹ tạo chiều sâu hốc mắt.
    const eyeSocketL = -0.055 * gaussian(lx + 0.46, ly - 0.04, 0.26, 0.18);
    const eyeSocketR = -0.055 * gaussian(lx - 0.46, ly - 0.04, 0.26, 0.18);
    // Vùng môi và cằm.
    const lips = 0.075 * gaussian(lx - c.mouth[0], ly - c.mouth[1], 0.28, 0.16);
    const chin = 0.095 * gaussian(lx, ly - 1.38, 0.32, 0.24);
    // Cổ lùi vào, vai cong tròn hai bên về phía trước.
    const neckRecess = -0.14 * gaussian(lx, ly - 1.85, 0.44, 0.48);
    const chestCurve = 0.34 * gaussian(u - 0.5, v - 0.04, 0.62, 0.24);
    // Độ cong tổng thể dạng tượng bán thân để khi xoay không bị phẳng như tờ giấy.
    const macroDome = 0.16 * (1 - Math.min(1, ((u - 0.5) * 1.65) ** 2 + ((v - 0.46) * 1.5) ** 2));

    const z = headDome + forehead + noseBridge + noseTip + cheekL + cheekR
      + eyeSocketL + eyeSocketR + lips + chin + neckRecess + chestCurve + macroDome - 0.28;

    pos.setZ(i, z);
  }

  geometry.computeVertexNormals();
  return geometry;
}

function createCurvedStageGeometry(width, height, segmentsX = 48, segmentsY = 44) {
  const geometry = new THREE.PlaneGeometry(width, height, segmentsX, segmentsY);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;

  for (let i = 0; i < pos.count; i += 1) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const nx = (u - 0.5) * 2;
    const ny = (v - 0.5) * 2;
    const r2 = nx * nx * 0.65 + ny * ny * 0.45;
    // Bề mặt cong lồi nhẹ ở trung tâm khuôn mặt để nhận ánh sáng 3D tự nhiên.
    const centerBulge = 0.24 * gaussian(nx, ny - 0.04, 0.78, 0.85);
    const z = centerBulge - r2 * 0.14;
    pos.setZ(i, z);
  }

  geometry.computeVertexNormals();
  return geometry;
}

function createSoftParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(
    size / 2,
    size / 2,
    0,
    size / 2,
    size / 2,
    size / 2,
  );
  gradient.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
  gradient.addColorStop(0.35, 'rgba(200, 230, 255, 0.5)');
  gradient.addColorStop(1, 'rgba(120, 175, 255, 0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createParticleLayer(count, spread, zMin, zMax, size, opacity, color, texture) {
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    positions[i * 3] = (Math.random() - 0.5) * spread.x;
    positions[i * 3 + 1] = (Math.random() - 0.5) * spread.y;
    positions[i * 3 + 2] = zMin + Math.random() * (zMax - zMin);
    phases[i] = Math.random() * Math.PI * 2;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const material = new THREE.PointsMaterial({
    color,
    size,
    map: texture,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });
  const points = new THREE.Points(geometry, material);
  points.userData = { basePositions: new Float32Array(positions), phases };
  return points;
}

function createBackdropTexture(img) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  // Làm mờ nhẹ nền inpaint để khi nhìn góc nghiêng 3D trông như độ sâu trường ảnh (DoF).
  ctx.filter = 'blur(12px) saturate(1.08) brightness(0.9)';
  ctx.drawImage(img, -24, -24, 560, 560);
  ctx.filter = 'none';
  const vignette = ctx.createRadialGradient(256, 230, 80, 256, 256, 360);
  vignette.addColorStop(0, 'rgba(130, 175, 235, 0.08)');
  vignette.addColorStop(1, 'rgba(8, 14, 28, 0.48)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, 512, 512);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * Sân khấu nhân vật 3D WebGL bằng Three.js cho HanMate AI:
 * - Không gian 3D có camera phối cảnh, sương mù chiều sâu, ánh sáng 3 điểm & rim light động.
 * - Tượng bán thân 3D (sculpted relief mesh) tách nền bằng matte.png kết hợp rig mặt động
 *   (chớp mắt, cử động môi khi nói, lông mày, ánh nhìn) từ HanMateFace.
 * - Chuyển mượt sang lưới cong 3D hiển thị đúng ảnh biểu cảm gốc (expressions-3d) đối với các
 *   tư thế có động tác tay (vẫy tay, suy nghĩ, động viên, vui vẻ, buồn, ngạc nhiên, lắng nghe).
 * - Kéo chuột / vuốt chạm để xoay góc nhìn 3D, parallax theo con trỏ chuột và hạt linh khí 3D.
 */
export function createHanMateScene3D(container, assets, options = {}) {
  const {
    onContextLost,
    onContextRestored,
    onError,
  } = options;

  const scene = new THREE.Scene();
  const initialPalette = CHARACTER_COLORS['wang-lin'];
  scene.background = new THREE.Color(initialPalette.bg);
  scene.fog = new THREE.FogExp2(initialPalette.fog, 0.075);

  const camera = new THREE.PerspectiveCamera(31, 1, 0.1, 30);
  camera.position.set(0, 0, 4.35);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.domElement.className = 'hanmate-avatar-canvas';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  container.appendChild(renderer.domElement);

  const handleContextLost = (event) => {
    event.preventDefault();
    onContextLost?.();
  };
  const handleContextRestored = () => {
    onContextRestored?.();
  };
  renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
  renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

  // Hệ thống ánh sáng 3 điểm
  const hemiLight = new THREE.HemisphereLight(0xdceaff, 0x162238, 1.15);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(initialPalette.key, 0.95);
  keyLight.position.set(-2.2, 2.4, 3.6);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0x88b4ef, 0.42);
  fillLight.position.set(2.4, 0.6, 2.2);
  scene.add(fillLight);

  const rimLight = new THREE.PointLight(initialPalette.rim, 4.2, 12, 1.5);
  rimLight.position.set(1.6, 1.35, 1.65);
  scene.add(rimLight);

  // Nhóm nền núi sương mù 3D phía sau tạo parallax sâu
  const backdropGroup = new THREE.Group();
  backdropGroup.position.set(0, 0, -1.9);
  scene.add(backdropGroup);

  const backdropGeo = new THREE.PlaneGeometry(6.8, 6.4, 24, 20);
  const bPos = backdropGeo.attributes.position;
  for (let i = 0; i < bPos.count; i += 1) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    bPos.setZ(i, -(x * x + y * y) * 0.035);
  }
  backdropGeo.computeVertexNormals();

  const backdropMat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    fog: true,
  });
  const backdropMesh = new THREE.Mesh(backdropGeo, backdropMat);
  backdropGroup.add(backdropMesh);

  // Nhóm nhân vật 3D có thể xoay / nghiêng / thở
  const characterPivot = new THREE.Group();
  scene.add(characterPivot);

  const portraitHeight = 2.46;
  const portraitWidth = portraitHeight * PORTRAIT_ASPECT;

  // Canvas offscreen cho rig mặt động HanMateFace (chớp mắt + mở miệng nói thời gian thực)
  const faceCanvas = document.createElement('canvas');
  faceCanvas.width = 1024;
  faceCanvas.height = Math.round(1024 / PORTRAIT_ASPECT);

  const faceTexture = new THREE.CanvasTexture(faceCanvas);
  faceTexture.colorSpace = THREE.SRGBColorSpace;
  faceTexture.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);

  const faceRig = createHanMateFace(faceCanvas, assets, {
    rigidHead: true,
    drawHairStrands: false,
    manualLoop: true,
    onError: (err) => onError?.(err),
  });

  // Lưới 3D bán thân riêng cho từng nhân vật (mũi, mắt, gò má, vai đúng tỉ lệ từng người)
  const bustGeometries = {
    'wang-lin': createSculptedPortraitGeometry(portraitWidth, portraitHeight, 'wang-lin'),
    'li-muwan': createSculptedPortraitGeometry(portraitWidth, portraitHeight, 'li-muwan'),
  };

  const bustMaterial = new THREE.MeshStandardMaterial({
    map: faceTexture,
    roughness: 0.72,
    metalness: 0.06,
    transparent: true,
    alphaTest: 0.05,
    side: THREE.FrontSide,
    depthWrite: true,
    opacity: 1,
  });

  const bustMesh = new THREE.Mesh(bustGeometries['wang-lin'], bustMaterial);
  bustMesh.position.set(0, -0.02, 0.14);
  characterPivot.add(bustMesh);

  // Lưới 3D cong hiển thị đúng ảnh biểu cảm gốc (giữ bàn tay vẫy, tay dưới cằm...)
  const expressionGeo = createCurvedStageGeometry(portraitWidth * 1.01, portraitHeight * 1.01);
  const expressionMaterial = new THREE.MeshStandardMaterial({
    roughness: 0.74,
    metalness: 0.04,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const expressionMesh = new THREE.Mesh(expressionGeo, expressionMaterial);
  expressionMesh.position.set(0, -0.02, 0.02);
  expressionMesh.visible = false;
  characterPivot.add(expressionMesh);

  // Khung hào quang tinh tế phía sau nhân vật (chỉ hiện nhẹ khi ở chế độ tượng bán thân 3D)
  const haloGeo = new THREE.RingGeometry(1.06, 1.38, 64);
  const haloMat = new THREE.MeshBasicMaterial({
    color: initialPalette.rim,
    transparent: true,
    opacity: 0.08,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.position.set(0, 0.08, -0.55);
  characterPivot.add(haloMesh);

  // Hai lớp hạt linh khí 3D (xa & gần) tạo cảm giác chiều sâu rõ ràng
  const particleTexture = createSoftParticleTexture();
  const backParticles = createParticleLayer(
    42,
    { x: 5.2, y: 4.4 },
    -1.5,
    -0.3,
    0.095,
    0.45,
    initialPalette.particle,
    particleTexture,
  );
  const frontParticles = createParticleLayer(
    18,
    { x: 3.4, y: 3.1 },
    0.55,
    1.35,
    0.065,
    0.32,
    0xffffff,
    particleTexture,
  );
  scene.add(backParticles);
  scene.add(frontParticles);

  // Nạp matte alphaMap & backdrop mờ cho cả 2 nhân vật
  const textureLoader = new THREE.TextureLoader();
  const matteTextures = {};
  const backdropTextures = {};
  const expressionCache = new Map();
  let destroyed = false;

  const loadImage = (url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không tải được ảnh: ${url}`));
    img.src = url;
  });

  Object.entries(assets).forEach(([id, urls]) => {
    textureLoader.load(
      urls.matte,
      (tex) => {
        if (destroyed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.NoColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        matteTextures[id] = tex;
        if (id === activeCharacter) {
          bustMaterial.alphaMap = tex;
          bustMaterial.needsUpdate = true;
        }
      },
      undefined,
      (err) => {
        if (!destroyed) onError?.(err);
      },
    );

    loadImage(urls.bg)
      .then((img) => {
        if (destroyed) return;
        const tex = createBackdropTexture(img);
        backdropTextures[id] = tex;
        if (id === activeCharacter) {
          backdropMat.map = tex;
          backdropMat.needsUpdate = true;
        }
      })
      .catch((err) => {
        if (!destroyed) onError?.(err);
      });
  });

  let activeCharacter = 'wang-lin';
  let activeEmotion = 'idle';
  let talking = false;
  let wantExpressionOverlay = false;
  let overlayBlend = 0; // 0 = tượng bán thân 3D rig động, 1 = ảnh biểu cảm 3D trên lưới cong
  let expressionRequestId = 0;
  let expressionCharacter = null;

  function loadExpressionTexture(characterId, emotion) {
    const url = `/characters/expressions/${characterId}-${emotion}.jpg`;
    const cached = expressionCache.get(url);
    if (cached) return Promise.resolve(cached);

    return new Promise((resolve, reject) => {
      textureLoader.load(
        url,
        (tex) => {
          if (destroyed) {
            tex.dispose();
            reject(new Error('disposed'));
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
          expressionCache.set(url, tex);
          resolve(tex);
        },
        undefined,
        reject,
      );
    });
  }

  function applyPalette(characterId) {
    const palette = CHARACTER_COLORS[characterId] || CHARACTER_COLORS['wang-lin'];
    scene.background.setHex(palette.bg);
    scene.fog.color.setHex(palette.fog);
    keyLight.color.setHex(palette.key);
    rimLight.color.setHex(palette.rim);
    haloMat.color.setHex(palette.rim);
    backParticles.material.color.setHex(palette.particle);
  }

  function syncMode() {
    const usePoseOverlay = !talking && POSE_EXPRESSIONS.has(activeEmotion);
    wantExpressionOverlay = usePoseOverlay;

    if (!usePoseOverlay) return;

    const reqId = ++expressionRequestId;
    const requestedCharacter = activeCharacter;
    loadExpressionTexture(requestedCharacter, activeEmotion)
      .then((tex) => {
        if (destroyed || reqId !== expressionRequestId) return;
        expressionMaterial.map = tex;
        expressionMaterial.needsUpdate = true;
        expressionCharacter = requestedCharacter;
      })
      .catch(() => {
        if (destroyed || reqId !== expressionRequestId) return;
        // Nếu tải ảnh biểu cảm riêng thất bại, giữ nguyên tượng bán thân 3D rig động.
        wantExpressionOverlay = false;
      });
  }

  function setCharacter(id) {
    if (!bustGeometries[id] || id === activeCharacter) return;
    activeCharacter = id;
    expressionCharacter = null;
    expressionMaterial.map = null;
    expressionMaterial.needsUpdate = true;
    expressionMesh.visible = false;
    overlayBlend = 0;
    faceRig.setCharacter(id);
    bustMesh.geometry = bustGeometries[id];
    bustMaterial.alphaMap = matteTextures[id] || null;
    bustMaterial.needsUpdate = true;
    if (backdropTextures[id]) {
      backdropMat.map = backdropTextures[id];
      backdropMat.needsUpdate = true;
    }
    applyPalette(id);
    syncMode();
  }

  function setState(emotion) {
    const normalized = EMOTION_MOTION[emotion] ? emotion : 'idle';
    if (normalized === activeEmotion) return;
    activeEmotion = normalized;
    faceRig.setState(normalized);
    syncMode();
  }

  function setTalking(value) {
    const next = Boolean(value);
    if (next === talking) return;
    talking = next;
    faceRig.setTalking(next);
    syncMode();
  }

  // Tương tác kéo xoay 3D & parallax con trỏ
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let dragYaw = 0;
  let dragPitch = 0;
  let hoverYaw = 0;
  let hoverPitch = 0;
  let curYaw = 0;
  let curPitch = 0;
  let curRoll = 0;

  const reduceMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
  let reduceMotion = Boolean(reduceMotionQuery?.matches);
  const handleMotionChange = (event) => {
    reduceMotion = event.matches;
  };
  reduceMotionQuery?.addEventListener?.('change', handleMotionChange);

  const onPointerDown = (event) => {
    dragging = true;
    lastX = event.clientX;
    lastY = event.clientY;
    renderer.domElement.setPointerCapture?.(event.pointerId);
    renderer.domElement.style.cursor = 'grabbing';
  };
  const onPointerMove = (event) => {
    const rect = renderer.domElement.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const nx = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      const ny = ((event.clientY - rect.top) / rect.height - 0.5) * 2;
      hoverYaw = THREE.MathUtils.clamp(nx * 0.14, -0.14, 0.14);
      hoverPitch = THREE.MathUtils.clamp(ny * 0.08, -0.08, 0.08);
    }
    if (!dragging) return;
    dragYaw = THREE.MathUtils.clamp(dragYaw + (event.clientX - lastX) * 0.0065, -0.34, 0.34);
    dragPitch = THREE.MathUtils.clamp(dragPitch + (event.clientY - lastY) * 0.0045, -0.18, 0.18);
    lastX = event.clientX;
    lastY = event.clientY;
  };
  const onPointerUp = () => {
    dragging = false;
    renderer.domElement.style.cursor = 'grab';
  };
  const onPointerLeave = () => {
    hoverYaw = 0;
    hoverPitch = 0;
  };

  renderer.domElement.style.cursor = 'grab';
  renderer.domElement.addEventListener('pointerdown', onPointerDown);
  renderer.domElement.addEventListener('pointermove', onPointerMove);
  renderer.domElement.addEventListener('pointerup', onPointerUp);
  renderer.domElement.addEventListener('pointercancel', onPointerUp);
  renderer.domElement.addEventListener('pointerleave', onPointerLeave);

  function resize() {
    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const dpr = width < 100 ? Math.min(window.devicePixelRatio || 1, 1.5) : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Giữ khung hình đẹp trên cả ô vuông và khung chữ nhật.
    const targetFov = camera.aspect < 0.9 ? 36 : 31;
    camera.fov = targetFov;
    camera.updateProjectionMatrix();
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  function updateParticles(points, time, speed, driftX) {
    if (reduceMotion) return;
    const attr = points.geometry.attributes.position;
    const { basePositions, phases } = points.userData;
    for (let i = 0; i < phases.length; i += 1) {
      const idx = i * 3;
      const p = phases[i];
      attr.array[idx] = basePositions[idx] + Math.sin(time * speed * 0.7 + p) * driftX;
      attr.array[idx + 1] = ((basePositions[idx + 1] + time * speed * 0.22 + 2.2) % 4.4) - 2.2;
    }
    attr.needsUpdate = true;
  }

  let rafId = 0;
  let lastMs = performance.now();

  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    const t = now * 0.001;
    const dt = Math.min(Math.max((now - lastMs) * 0.001, 0), 0.05);
    lastMs = now;

    // Cập nhật rig khuôn mặt động (chớp mắt + môi nói) khi tượng bán thân hiển thị.
    if (overlayBlend < 0.98) {
      const updated = faceRig.update(now);
      if (updated) faceTexture.needsUpdate = true;
    }

    // Chuyển mờ mượt giữa tượng bán thân 3D rig động và lưới cong ảnh biểu cảm 3D.
    const hasValidOverlay = Boolean(
      expressionMaterial.map && expressionCharacter === activeCharacter,
    );
    const targetBlend = wantExpressionOverlay && hasValidOverlay ? 1 : 0;
    const blendEase = 1 - Math.exp(-dt * 8);
    overlayBlend += (targetBlend - overlayBlend) * blendEase;

    const bustOpacity = Math.max(0, 1 - overlayBlend);
    const hasAlphaMap = Boolean(bustMaterial.alphaMap);
    bustMesh.visible = hasAlphaMap && faceRig.isReady(activeCharacter) && bustOpacity > 0.01;
    bustMaterial.opacity = bustOpacity;
    bustMaterial.depthWrite = bustOpacity > 0.5;

    expressionMesh.visible = hasValidOverlay && overlayBlend > 0.01;
    expressionMaterial.opacity = overlayBlend;
    haloMesh.material.opacity = 0.085 * bustOpacity;

    // Đàn hồi nhẹ khi thả kéo chuột.
    if (!dragging) {
      const returnEase = 1 - Math.exp(-dt * 2.2);
      dragYaw += (0 - dragYaw) * returnEase;
      dragPitch += (0 - dragPitch) * returnEase;
    }

    const motion = EMOTION_MOTION[activeEmotion] || EMOTION_MOTION.idle;
    const animScale = reduceMotion ? 0 : 1;
    const breath = Math.sin(t * 1.35) * motion.bob * animScale;
    const idleYaw = Math.sin(t * 0.55) * 0.04 * animScale;
    const idlePitch = Math.sin(t * 0.85) * 0.014 * animScale;
    const talkNod = talking && !reduceMotion ? Math.sin(t * 7.2) * 0.022 : 0;
    const talkBob = talking && !reduceMotion ? Math.abs(Math.sin(t * 4.5)) * 0.012 : 0;
    const listenNod = activeEmotion === 'listening' && !reduceMotion
      ? Math.max(0, Math.sin(t * 2.2)) * 0.028
      : 0;
    const waveSway = activeEmotion === 'waving' && !reduceMotion
      ? Math.sin(t * 3.1) * 0.026
      : 0;

    const targetYaw = dragYaw + hoverYaw + idleYaw + motion.yaw * animScale;
    const targetPitch = dragPitch + hoverPitch + idlePitch + motion.pitch * animScale + talkNod + listenNod;
    const targetRoll = (motion.roll * animScale) + waveSway;

    const rotEase = 1 - Math.exp(-dt * 7.5);
    curYaw += (targetYaw - curYaw) * rotEase;
    curPitch += (targetPitch - curPitch) * rotEase;
    curRoll += (targetRoll - curRoll) * rotEase;

    characterPivot.rotation.y = curYaw;
    characterPivot.rotation.x = curPitch;
    characterPivot.rotation.z = curRoll;
    characterPivot.position.y = breath + talkBob;
    const breathScale = 1 + breath * 0.55;
    characterPivot.scale.set(breathScale, breathScale, 1);

    // Nền núi sương mù dịch chuyển ngược chiều tạo hiệu ứng parallax chiều sâu 3D.
    backdropGroup.position.x = -curYaw * 0.72;
    backdropGroup.position.y = curPitch * 0.48;
    backdropGroup.rotation.y = curYaw * 0.14;
    backdropMesh.visible = true;

    // Ánh sáng rim di chuyển theo góc nhìn giúp nổi khối mũi, gò má và vai.
    rimLight.position.x = 1.5 - curYaw * 3.2;
    rimLight.position.y = 1.2 - curPitch * 2.1;

    updateParticles(backParticles, t, 0.35, 0.16);
    updateParticles(frontParticles, t, 0.52, 0.12);

    renderer.render(scene, camera);
  }

  // Khởi tạo chế độ ban đầu
  applyPalette(activeCharacter);
  syncMode();
  rafId = requestAnimationFrame(animate);

  return {
    setCharacter,
    setState,
    setTalking,
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      reduceMotionQuery?.removeEventListener?.('change', handleMotionChange);
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('pointerleave', onPointerLeave);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      faceRig.destroy();
      faceTexture.dispose();

      Object.values(bustGeometries).forEach((g) => g.dispose());
      Object.values(matteTextures).forEach((t) => t.dispose());
      Object.values(backdropTextures).forEach((t) => t.dispose());
      expressionCache.forEach((t) => t.dispose());
      expressionCache.clear();

      bustMaterial.dispose();
      expressionGeo.dispose();
      expressionMaterial.dispose();
      backdropGeo.dispose();
      backdropMat.dispose();
      haloGeo.dispose();
      haloMat.dispose();
      backParticles.geometry.dispose();
      backParticles.material.dispose();
      frontParticles.geometry.dispose();
      frontParticles.material.dispose();
      particleTexture.dispose();

      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
