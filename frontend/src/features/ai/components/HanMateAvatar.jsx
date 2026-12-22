import { useEffect, useRef, useState } from 'react';

import { createHanMateScene3D } from '../characters3d/HanMateScene3D';
import wangImage from '../characters3d/assets/wang-lin-idle.jpg';
import wangMap from '../characters3d/assets/wang-lin-map.png';
import wangBg from '../characters3d/assets/wang-lin-bg.jpg';
import wangLid from '../characters3d/assets/wang-lin-lid.jpg';
import wangLash from '../characters3d/assets/wang-lin-lash.png';
import wangMatte from '../characters3d/assets/wang-lin-matte.png';
import liImage from '../characters3d/assets/li-muwan-idle.jpg';
import liMap from '../characters3d/assets/li-muwan-map.png';
import liBg from '../characters3d/assets/li-muwan-bg.jpg';
import liLid from '../characters3d/assets/li-muwan-lid.jpg';
import liLash from '../characters3d/assets/li-muwan-lash.png';
import liMatte from '../characters3d/assets/li-muwan-matte.png';

const CHARACTER_ASSETS = {
  'wang-lin': {
    image: wangImage,
    map: wangMap,
    bg: wangBg,
    lid: wangLid,
    lash: wangLash,
    matte: wangMatte,
  },
  'li-muwan': {
    image: liImage,
    map: liMap,
    bg: liBg,
    lid: liLid,
    lash: liLash,
    matte: liMatte,
  },
};

function isWebGLSupported() {
  if (typeof document === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') || canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/**
 * Nhân vật AI 3D hiển thị bằng Three.js (WebGL):
 * không gian phối cảnh 3D, ánh sáng 3 điểm, tượng bán thân nổi khối với rig mặt động
 * (chớp mắt, cử động môi khi nói), chuyển mượt giữa 9 biểu cảm 3D và xoay góc nhìn bằng chuột.
 */
export default function HanMateAvatar({ character = 'wang-lin', emotion = 'idle', talking = false }) {
  const stageRef = useRef(null);
  const sceneRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(() => !isWebGLSupported());

  useEffect(() => {
    if (webglFailed || !stageRef.current) return undefined;
    try {
      sceneRef.current = createHanMateScene3D(stageRef.current, CHARACTER_ASSETS, {
        onContextLost: () => setWebglFailed(true),
      });
    } catch {
      queueMicrotask(() => setWebglFailed(true));
      return undefined;
    }
    return () => {
      sceneRef.current?.destroy();
      sceneRef.current = null;
    };
  }, [webglFailed]);

  useEffect(() => {
    if (!sceneRef.current) return;
    sceneRef.current.setCharacter(character);
    sceneRef.current.setState(emotion);
    sceneRef.current.setTalking(talking);
  }, [character, emotion, talking]);

  if (webglFailed) {
    // Chỉ fallback ảnh tĩnh khi trình duyệt thực sự không hỗ trợ hoặc mất ngữ cảnh WebGL.
    return (
      <img
        className="hanmate-avatar-canvas"
        src={`/characters/expressions/${character}-${emotion}.jpg`}
        alt=""
      />
    );
  }

  return (
    <div
      ref={stageRef}
      className="hanmate-avatar-stage"
      data-renderer="three-3d"
      title="Kéo chuột để xoay góc nhìn 3D"
      aria-hidden="true"
    />
  );
}
