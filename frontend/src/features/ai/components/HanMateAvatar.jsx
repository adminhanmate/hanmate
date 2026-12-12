import { useEffect, useRef, useState } from 'react';

import { createHanMateFace } from '../characters3d/HanMateFace';
import wangImage from '../characters3d/assets/wang-lin-idle.jpg';
import wangMap from '../characters3d/assets/wang-lin-map.png';
import wangBg from '../characters3d/assets/wang-lin-bg.jpg';
import wangLid from '../characters3d/assets/wang-lin-lid.jpg';
import wangLash from '../characters3d/assets/wang-lin-lash.png';
import liImage from '../characters3d/assets/li-muwan-idle.jpg';
import liMap from '../characters3d/assets/li-muwan-map.png';
import liBg from '../characters3d/assets/li-muwan-bg.jpg';
import liLid from '../characters3d/assets/li-muwan-lid.jpg';
import liLash from '../characters3d/assets/li-muwan-lash.png';

const CHARACTER_ASSETS = {
  'wang-lin': { image: wangImage, map: wangMap, bg: wangBg, lid: wangLid, lash: wangLash },
  'li-muwan': { image: liImage, map: liMap, bg: liBg, lid: liLid, lash: liLash },
};

/**
 * Nhân vật chuyển động từ rig khuôn mặt 2.5D (WebGL) trong hanmate-3d/rig:
 * chớp mắt, thở, nghiêng/gật đầu, tóc lay theo gió và miệng chuyển động khi nói.
 */
export default function HanMateAvatar({ character = 'wang-lin', emotion = 'idle', talking = false }) {
  const canvasRef = useRef(null);
  const faceRef = useRef(null);
  const [webglFailed, setWebglFailed] = useState(
    () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
  );

  useEffect(() => {
    if (webglFailed || !canvasRef.current) return undefined;
    try {
      faceRef.current = createHanMateFace(canvasRef.current, CHARACTER_ASSETS);
    } catch {
      setWebglFailed(true);
      return undefined;
    }
    return () => {
      faceRef.current?.destroy();
      faceRef.current = null;
    };
  }, [webglFailed]);

  useEffect(() => {
    if (!faceRef.current) return;
    faceRef.current.setCharacter(character);
    faceRef.current.setState(emotion);
    faceRef.current.setTalking(talking);
  }, [character, emotion, talking]);

  if (webglFailed) {
    // Không có WebGL (hoặc giảm chuyển động): dùng ảnh biểu cảm 3D tương ứng trong hanmate-3d.
    return (
      <img
        className="hanmate-avatar-canvas"
        src={`/characters/expressions/${character}-${emotion}.jpg`}
        alt=""
      />
    );
  }

  return (
    <canvas
      ref={canvasRef}
      className="hanmate-avatar-canvas"
      width={1152}
      height={1088}
      aria-hidden="true"
    />
  );
}
