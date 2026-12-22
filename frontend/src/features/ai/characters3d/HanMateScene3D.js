import * as THREE from 'three';

import { CHARACTERS, createHanMateFace } from './HanMateFace';

const IMAGE_WIDTH = 1536;
const IMAGE_HEIGHT = 1451;
const PORTRAIT_ASPECT = IMAGE_WIDTH / IMAGE_HEIGHT;
const CAMERA_DISTANCE = 4.35;
const CAMERA_FOV = 30;
// Tấm chân dung luôn phủ kín khung hình, chừa thêm biên để khi xoay/thở không lộ mép ảnh.
const COVER_MARGIN = 1.15;

// Biên độ nhỏ: ảnh chân dung là ảnh vẽ phẳng, xoay mạnh sẽ làm méo mặt.
const EMOTION_MOTION = {
  idle: { roll: 0, pitch: 0, yaw: 0, bob: 0.008 },
  happy: { roll: 0.012, pitch: -0.008, yaw: 0.012, bob: 0.01 },
  thinking: { roll: -0.016, pitch: 0.01, yaw: -0.03, bob: 0.006 },
  surprised: { roll: 0, pitch: -0.018, yaw: 0, bob: 0.012 },
  sad: { roll: 0.012, pitch: 0.025, yaw: -0.012, bob: 0.004 },
  encouraging: { roll: 0.008, pitch: -0.01, yaw: 0.015, bob: 0.01 },
  speaking: { roll: 0, pitch: -0.004, yaw: 0, bob: 0.008 },
  listening: { roll: 0.018, pitch: 0.006, yaw: 0.025, bob: 0.008 },
  waving: { roll: -0.01, pitch: -0.006, yaw: 0.015, bob: 0.01 },
};

const CHARACTER_BACKGROUND = {
  'wang-lin': 0x0d1526,
  'li-muwan': 0x10192b,
};

// Các biểu cảm có tư thế/bàn tay riêng trong bộ ảnh biểu cảm sẽ hiển thị đúng ảnh đó
// (tay vẫy, tay dưới cằm...) thay cho rig mặt của ảnh idle.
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

/**
 * Bề mặt chân dung cong nhẹ, liền mạch (không đắp thêm mũi/má/cằm):
 * chi tiết khuôn mặt đã có sẵn trong ảnh vẽ, chỉ cần độ cong tổng thể của khối đầu và vai
 * để khi xoay có chiều sâu mà không biến dạng nét mặt.
 */
function createPortraitGeometry(width, height, characterId, segmentsX = 64, segmentsY = 60) {
  const geometry = new THREE.PlaneGeometry(width, height, segmentsX, segmentsY);
  const pos = geometry.attributes.position;
  const uv = geometry.attributes.uv;
  const c = CHARACTERS[characterId] || CHARACTERS['wang-lin'];
  const faceX = c.mid[0] / IMAGE_WIDTH;
  const faceY = c.mid[1] / IMAGE_HEIGHT;

  for (let i = 0; i < pos.count; i += 1) {
    const u = uv.getX(i);
    const v = 1 - uv.getY(i);
    // Khoảng cách tới tâm mặt theo đơn vị "cỡ khuôn mặt" của từng nhân vật.
    const dx = (u - faceX) * (IMAGE_WIDTH / c.dist);
    const dy = (v - faceY) * (IMAGE_HEIGHT / c.dist);
    const head = 0.16 * gaussian(dx, dy - 0.2, 1.5, 1.9);
    const sideCurve = -0.09 * ((u - 0.5) * 2) ** 2;
    pos.setZ(i, head + sideCurve);
  }

  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Sân khấu nhân vật 3D WebGL (Three.js) cho HanMate AI:
 * - Chân dung đúng thiết kế (không đánh đèn, không tone-map, không cắt nền) trên bề mặt cong nhẹ.
 * - Rig mặt động HanMateFace: chớp mắt, cử động môi khi nói, biểu cảm nhẹ.
 * - Biểu cảm có động tác tay chuyển mờ sang ảnh biểu cảm gốc trên cùng bề mặt, cùng độ sâu
 *   để hai khuôn mặt trùng khít khi chuyển.
 * - Kéo chuột / vuốt để xoay nhẹ góc nhìn, parallax theo con trỏ.
 */
export function createHanMateScene3D(container, assets, options = {}) {
  const {
    onContextLost,
    onContextRestored,
    onError,
  } = options;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(CHARACTER_BACKGROUND['wang-lin']);

  const camera = new THREE.PerspectiveCamera(CAMERA_FOV, 1, 0.1, 30);
  camera.position.set(0, 0, CAMERA_DISTANCE);
  camera.lookAt(0, 0, 0);

  const renderer = new THREE.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: 'high-performance',
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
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

  // framing: phóng to vừa khung; pivot: xoay / nghiêng / thở.
  const framing = new THREE.Group();
  scene.add(framing);
  const characterPivot = new THREE.Group();
  framing.add(characterPivot);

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

  const portraitGeometries = {
    'wang-lin': createPortraitGeometry(portraitWidth, portraitHeight, 'wang-lin'),
    'li-muwan': createPortraitGeometry(portraitWidth, portraitHeight, 'li-muwan'),
  };

  // Ảnh hiển thị đúng màu thiết kế: không chịu ánh sáng, sương mù hay tone-mapping.
  const portraitMaterial = new THREE.MeshBasicMaterial({
    map: faceTexture,
    toneMapped: false,
    fog: false,
  });
  const portraitMesh = new THREE.Mesh(portraitGeometries['wang-lin'], portraitMaterial);
  portraitMesh.visible = false;
  characterPivot.add(portraitMesh);

  // Ảnh biểu cảm: cùng bề mặt và cùng vị trí với chân dung, phủ lên khi chuyển biểu cảm.
  const expressionMaterial = new THREE.MeshBasicMaterial({
    toneMapped: false,
    fog: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthFunc: THREE.LessEqualDepth,
  });
  const expressionMesh = new THREE.Mesh(portraitGeometries['wang-lin'], expressionMaterial);
  expressionMesh.renderOrder = 1;
  expressionMesh.visible = false;
  characterPivot.add(expressionMesh);

  const textureLoader = new THREE.TextureLoader();
  const expressionCache = new Map();
  let destroyed = false;

  let activeCharacter = 'wang-lin';
  let activeEmotion = 'idle';
  let talking = false;
  let wantExpressionOverlay = false;
  let overlayBlend = 0; // 0 = chân dung rig động, 1 = ảnh biểu cảm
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
      .catch((err) => {
        if (destroyed || reqId !== expressionRequestId) return;
        // Không tải được ảnh biểu cảm: giữ chân dung rig động.
        wantExpressionOverlay = false;
        onError?.(err);
      });
  }

  function setCharacter(id) {
    if (!portraitGeometries[id] || id === activeCharacter) return;
    activeCharacter = id;
    expressionCharacter = null;
    expressionMaterial.map = null;
    expressionMaterial.needsUpdate = true;
    expressionMesh.visible = false;
    overlayBlend = 0;
    faceRig.setCharacter(id);
    portraitMesh.geometry = portraitGeometries[id];
    expressionMesh.geometry = portraitGeometries[id];
    scene.background.setHex(CHARACTER_BACKGROUND[id] || CHARACTER_BACKGROUND['wang-lin']);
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

  // Tương tác kéo xoay & parallax con trỏ (biên độ nhỏ để không méo mặt)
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
      hoverYaw = THREE.MathUtils.clamp(nx * 0.05, -0.05, 0.05);
      hoverPitch = THREE.MathUtils.clamp(ny * 0.03, -0.03, 0.03);
    }
    if (!dragging) return;
    dragYaw = THREE.MathUtils.clamp(dragYaw + (event.clientX - lastX) * 0.003, -0.16, 0.16);
    dragPitch = THREE.MathUtils.clamp(dragPitch + (event.clientY - lastY) * 0.002, -0.08, 0.08);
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
    camera.updateProjectionMatrix();
    // Phóng tấm chân dung vừa phủ kín khung (như object-fit: cover) ở mọi tỉ lệ khung.
    const visibleHeight = 2 * CAMERA_DISTANCE * Math.tan(THREE.MathUtils.degToRad(CAMERA_FOV / 2));
    const visibleWidth = visibleHeight * camera.aspect;
    const cover = Math.max(visibleHeight / portraitHeight, visibleWidth / portraitWidth) * COVER_MARGIN;
    framing.scale.setScalar(cover);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(container);
  resize();

  let rafId = 0;
  let lastMs = performance.now();

  function animate(now) {
    if (destroyed) return;
    rafId = requestAnimationFrame(animate);

    const t = now * 0.001;
    const dt = Math.min(Math.max((now - lastMs) * 0.001, 0), 0.05);
    lastMs = now;

    // Cập nhật rig khuôn mặt (chớp mắt + môi nói) khi chân dung còn hiển thị.
    if (overlayBlend < 0.98) {
      const updated = faceRig.update(now);
      if (updated) faceTexture.needsUpdate = true;
    }

    // Chuyển mờ giữa chân dung rig động và ảnh biểu cảm (ảnh biểu cảm phủ lên trên).
    const hasValidOverlay = Boolean(
      expressionMaterial.map && expressionCharacter === activeCharacter,
    );
    const targetBlend = wantExpressionOverlay && hasValidOverlay ? 1 : 0;
    // Ảnh biểu cảm có vị trí đầu hơi khác ảnh gốc: chuyển nhanh để không thấy bóng mặt kép.
    const blendEase = 1 - Math.exp(-dt * 18);
    overlayBlend += (targetBlend - overlayBlend) * blendEase;

    portraitMesh.visible = faceRig.isReady(activeCharacter) && overlayBlend < 0.995;
    expressionMesh.visible = hasValidOverlay && overlayBlend > 0.005;
    expressionMaterial.opacity = overlayBlend;

    // Đàn hồi nhẹ khi thả kéo chuột.
    if (!dragging) {
      const returnEase = 1 - Math.exp(-dt * 2.2);
      dragYaw += (0 - dragYaw) * returnEase;
      dragPitch += (0 - dragPitch) * returnEase;
    }

    const motion = EMOTION_MOTION[activeEmotion] || EMOTION_MOTION.idle;
    const animScale = reduceMotion ? 0 : 1;
    const breath = Math.sin(t * 1.35) * motion.bob * animScale;
    const idleYaw = Math.sin(t * 0.55) * 0.02 * animScale;
    const idlePitch = Math.sin(t * 0.85) * 0.008 * animScale;
    // Gật đầu khi nói: chậm, biên độ nhỏ (không rung giật).
    const talkNod = talking && !reduceMotion ? Math.sin(t * 2.6) * 0.008 : 0;
    const listenNod = activeEmotion === 'listening' && !reduceMotion
      ? Math.max(0, Math.sin(t * 2.2)) * 0.012
      : 0;
    const waveSway = activeEmotion === 'waving' && !reduceMotion
      ? Math.sin(t * 3.1) * 0.01
      : 0;

    const targetYaw = dragYaw + hoverYaw + idleYaw + motion.yaw * animScale;
    const targetPitch = dragPitch + hoverPitch + idlePitch + motion.pitch * animScale + talkNod + listenNod;
    const targetRoll = (motion.roll * animScale) + waveSway;

    const rotEase = 1 - Math.exp(-dt * 6);
    curYaw += (targetYaw - curYaw) * rotEase;
    curPitch += (targetPitch - curPitch) * rotEase;
    curRoll += (targetRoll - curRoll) * rotEase;

    characterPivot.rotation.y = curYaw;
    characterPivot.rotation.x = curPitch;
    characterPivot.rotation.z = curRoll;
    characterPivot.position.y = breath;
    const breathScale = 1 + breath * 0.4;
    characterPivot.scale.set(breathScale, breathScale, 1);

    renderer.render(scene, camera);
  }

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

      Object.values(portraitGeometries).forEach((g) => g.dispose());
      expressionCache.forEach((tex) => tex.dispose());
      expressionCache.clear();

      portraitMaterial.dispose();
      expressionMaterial.dispose();

      renderer.dispose();
      renderer.domElement.remove();
    },
  };
}
