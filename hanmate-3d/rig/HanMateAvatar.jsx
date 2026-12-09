import { useEffect, useRef } from 'react';
import { createHanMateFace } from './HanMateFace';
import wangImage from '../expressions-3d/wang-lin-idle.jpg';
import wangMap from './wang-lin-map.png';
import wangBg from './wang-lin-bg.jpg';
import wangLid from './wang-lin-lid.jpg';
import wangLash from './wang-lin-lash.png';
import liImage from '../expressions-3d/li-muwan-idle.jpg';
import liMap from './li-muwan-map.png';
import liBg from './li-muwan-bg.jpg';
import liLid from './li-muwan-lid.jpg';
import liLash from './li-muwan-lash.png';

export default function HanMateAvatar({ character = 'wang-lin', emotion = 'idle', talking = false }) {
  const canvas = useRef(null);
  const face = useRef(null);
  useEffect(() => {
    face.current = createHanMateFace(canvas.current, {
      'wang-lin': { image: wangImage, map: wangMap, bg: wangBg, lid: wangLid, lash: wangLash },
      'li-muwan': { image: liImage, map: liMap, bg: liBg, lid: liLid, lash: liLash },
    });
    return () => face.current.destroy();
  }, []);
  useEffect(() => {
    face.current.setCharacter(character);
    face.current.setState(emotion);
    face.current.setTalking(talking);
  }, [character, emotion, talking]);
  return <canvas ref={canvas} width={1152} height={1088} style={{ width: '100%', borderRadius: 16 }} />;
}
