// Rig khuon mat 2.5D: bien dang 1 anh idle bang WebGL, khong doi anh.
// eyes: [x, y, nua rong, nua cao, goc nghieng] theo pixel anh 1536x1451
export const CHARACTERS = {
  'wang-lin': { mid: [866, 742], dist: 271, angle: 0.152, mouth: [-0.02, 1.06], eyes: [[738, 718, 56, 21, 0.15], [998, 765, 53, 20, -0.2]] },
  'li-muwan': { mid: [888, 703], dist: 276, angle: 0.116, mouth: [0.03, 0.99], eyes: [[760, 690, 63, 23, 0.12], [1025, 718, 56, 24, -0.2]] },
};
const BASE = { smile: 0, cheek: 0, open: 0, round: 0, lid: 0, wide: 0, brow: 0, inner: 0, asym: 0, roll: 0, nod: 0, yaw: 0, gx: 0, gy: 0 };
export const STATES = {
  idle: {},
  happy: { smile: 0.85, cheek: 1, brow: 0.012, roll: 0.025 },
  thinking: { smile: -0.1, lid: 0.12, asym: 0.05, roll: -0.04, yaw: -0.2, gx: 0.028, gy: -0.012 },
  surprised: { open: 0.55, round: 0.6, wide: 0.1, brow: 0.035, nod: -0.01 },
  sad: { smile: -0.6, lid: 0.2, inner: 0.055, brow: -0.012, roll: 0.025, nod: 0.04, gy: 0.012 },
  encouraging: { smile: 0.6, cheek: 0.65, brow: 0.025 },
  speaking: { smile: 0.15, brow: 0.01 },
  listening: { smile: 0.2, brow: 0.015, roll: 0.045, yaw: 0.15 },
  waving: { smile: 0.9, cheek: 0.9, brow: 0.03 },
};
// lon toc: [goc x,y, diem uon x,y, ngon x,y, so soi, do toa]
const STRANDS = {
  'wang-lin': [[470,330,250,520,90,860,12,70],[430,560,260,800,130,1120,11,80],[520,220,330,110,250,300,5,30],[1100,470,1250,640,1230,930,8,40],[1120,700,1100,950,1170,1200,7,45]],
  'li-muwan': [[500,520,380,760,250,1110,11,60],[480,760,390,1000,330,1300,9,55],[1120,520,1210,740,1190,1040,8,35],[640,400,590,560,610,820,4,18],[1060,420,1130,560,1100,760,4,18]],
};
const rnd = (n) => { const x = Math.sin(n * 91.7) * 43758.5453; return x - Math.floor(x); };
function drawStrands(ctx, c, who, p, t) {
  const cos = Math.cos(c.angle), sin = Math.sin(c.angle);
  // cung phep bien doi dau/co voi shader de goc toc dinh vao dau
  const attach = (x, y) => {
    const dx = (x - c.mid[0]) / c.dist, dy = (y - c.mid[1]) / c.dist;
    const px = dx * cos + dy * sin, py = dy * cos - dx * sin;
    const k = Math.min(1, Math.max(0, (py - 1.3) / 1.05)), w = 1 - k * k * (3 - 2 * k);
    const rx = px + p.yaw * 0.045 * w, ry = py + p.nod * w - 2, a = p.roll * w;
    const qx = rx * Math.cos(a) - ry * Math.sin(a), qy = rx * Math.sin(a) + ry * Math.cos(a) + 2;
    return [c.mid[0] + (qx * cos - qy * sin) * c.dist, c.mid[1] + (qx * sin + qy * cos) * c.dist];
  };
  ctx.save();
  ctx.scale(ctx.canvas.width / 1536, ctx.canvas.height / 1451);
  ctx.lineCap = 'round';
  STRANDS[who].forEach(([ax, ay, bx, by, ex, ey, count, spread], lock) => {
    for (let i = 0; i < count; i++) {
      const n = lock * 50 + i, r = (k) => rnd(n + k * 0.137) - 0.5;
      const wind = Math.sin(t * (1.1 + rnd(n) * 0.9) + n * 1.7) + 0.4 * Math.sin(t * 2.7 + n);
      const [x0, y0] = attach(ax + r(1) * spread * 0.5, ay + r(2) * spread * 0.5);
      const [x1, y1] = attach(bx + r(3) * spread, by + r(4) * spread);
      const [x2, y2] = attach(ex + r(5) * spread * 2, ey + r(6) * spread * 2);
      const tx = x2 + wind * 26, ty = y2 + wind * 8;
      const grad = ctx.createLinearGradient(x0, y0, tx, ty);
      const tone = rnd(n + 3) > 0.75 ? '62,68,98' : '14,13,22';
      grad.addColorStop(0, `rgba(${tone},0)`);
      grad.addColorStop(0.25, `rgba(${tone},0.8)`);
      grad.addColorStop(1, `rgba(${tone},0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 0.9 + rnd(n + 5) * 1.5;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.quadraticCurveTo(x1 + wind * 9, y1, tx, ty);
      ctx.stroke();
    }
  });
  ctx.restore();
}

// 1 = dung thang dau (hai mat ngang nhau), 0 = giu nghieng nhu anh goc
const LEVEL = 0.85;
const VS = 'attribute vec2 a;varying vec2 v;void main(){v=vec2(a.x+1.,1.-a.y)*.5;gl_Position=vec4(a,0,1);}';
const FS = `precision highp float;varying vec2 v;uniform sampler2D tex,mapTex,bgTex,lidTex,lashTex;
uniform vec2 mid,mouth;uniform float dist,angle,time,eyeRotL,eyeRotR;uniform vec4 eyeL,eyeR;
uniform float smile,cheek,open,round,lid,wide,brow,inner,asym,roll,nod,yaw,gx,gy,rigid;
const vec2 SIZE=vec2(1536.,1451.);
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
float g(vec2 d,vec2 r){d/=r;return exp(-dot(d,d));}
vec2 eye(vec2 q,vec4 E,float a,float side){
 vec2 c=E.xy;float hw=E.z,hh=E.w;
 vec2 b=q-c-vec2(0.,-.22);
 q.y+=(brow+(side>0.?asym:0.))*g(b,vec2(.29,b.y<0.?.2:.085));
 q.y+=inner*g(b-vec2(-side*.2,0.),vec2(.16,.1));
 vec2 e=rot(-a)*(q-c);
 e-=vec2(gx,gy)*g(e,vec2(hh*1.1,hh*.8));
 // mo to: chi mi tren nhich len
 e.y+=wide*hh*g(e-vec2(0.,-hh),vec2(hw*.8,hh*.7));
 return c+rot(a)*e;
}
void main(){
 vec2 p=rot(-angle)*((v*SIZE-mid)/dist);

 // tu cam tro len la mot khoi cung; co uon deu xuong vai
 float w=1.-smoothstep(1.3,2.35,p.y);
 vec2 pivot=vec2(0.,2.);
 vec2 q=rot(-roll*w)*(p-pivot)+pivot-vec2(yaw*.045,nod)*w;
 q=eye(q,eyeL,eyeRotL,-1.);
 q=eye(q,eyeR,eyeRotR,1.);
 // go ma nang khi cuoi
 q.y+=cheek*.035*(g(q-vec2(-.52,.55),vec2(.22,.18))+g(q-vec2(.52,.55),vec2(.22,.18)));
 // khoe mieng keo len va ra ngoai
 for(int i=0;i<2;i++){float s=i==0?-1.:1.;
  float k=g(q-mouth-vec2(s*.32,0.),vec2(.16,.13));
  q.y+=smile*.058*k;q.x-=s*max(smile,0.)*.04*k;}
 // moi thu tron, ham ha xuong
 vec2 m=q-mouth;
 q.x+=m.x*round*.2*g(m,vec2(.4,.22));
 m=q-mouth;float hx=max(0.,1.-pow(m.x/.3,2.));float gap=open*.11*pow(hx,.75);
 float inside=0.;
 if(m.y>0.){
  float jaw=open*.1*(1.-smoothstep(.3,.95,abs(m.x)));
  float move=mix(gap,jaw,smoothstep(.04,.3,m.y))*(1.-smoothstep(.42,.9,m.y));
  inside=(1.-smoothstep(gap-.01,gap+.004,m.y))*step(.004,gap);
  q.y-=min(move,m.y);}
 else q.y+=gap*.1*g(m,vec2(.25,.1));
 vec2 uv=(mid+rot(angle)*q*dist)/SIZE;
 vec3 M=texture2D(mapTex,uv).rgb; // r=vi tri trong mat, g=vung mi, b=nhan vat
 vec3 col=texture2D(tex,uv).rgb;
 // mi mat quet xuong, hang mi that di theo mep mi
 float shut=clamp(lid,0.,1.)*.84,t=M.r*2.-1.,on=smoothstep(0.,.08,shut);
 float over=max((1.-smoothstep(shut-.05,shut+.02,t))*on,smoothstep(1.-cheek*.16,1.04-cheek*.16,t)*step(.01,cheek));
 col=mix(col,texture2D(lidTex,uv).rgb,over*M.g);
 float h=texture2D(lashTex,uv).g*100.;
 if(h>1.&&on>0.){
  // mi cong len truot theo mep; gan nham thi chuyen dan sang mi ru xuong
  float f=smoothstep(.5,.8,shut);
  float ts=(t-shut)/mix(1.,.7,shut);
  vec2 src=uv+vec2(0.,(ts-t)*h/SIZE.y);
  float al=texture2D(lashTex,src).r*step(ts,0.)*step(-.85,ts)*step(t,.95)*smoothstep(0.,.5,M.g);
  col=mix(col,texture2D(tex,src).rgb*.85,al*on*(1.-.8*f));
  // soi mi ru xuong khi nham
  float d=t-shut;
  float spike=smoothstep(.45,.95,sin(uv.x*1536.*1.05-d*13.+sin(uv.x*610.)*2.))*smoothstep(0.,.03,d)*(1.-smoothstep(.07,.24,d));
  col=mix(col,vec3(.1,.055,.07),spike*f*smoothstep(.2,.8,M.g)*.85);
  float line=exp(-pow((t-shut)*h/(2.2+1.6*f),2.))*smoothstep(.15,.7,M.g)*on;
  col=mix(col,vec3(.09,.045,.055),line*(.75+.2*f));
 }
 vec3 cav=vec3(.17,.045,.06);
 float teeth=(1.-smoothstep(.022,.034,m.y))*smoothstep(.2,.7,hx)*smoothstep(.035,.07,gap);
 cav=mix(cav,vec3(.74,.68,.68),teeth*.85);
 cav=mix(cav,vec3(.42,.16,.18),smoothstep(.5,1.,m.y/max(gap,.001))*.6);
 col=mix(col,cav,inside*smoothstep(0.,.008,m.y));
 // nen dung yen tuyet doi. Dau co dinh (rigid): nen lay tu anh goc de mep toc khong lan
 // bong mo cua anh nen da va (bgTex chi can khi dau xoay lam lo phan phia sau).
 vec3 back=mix(texture2D(bgTex,v).rgb,texture2D(tex,v).rgb,rigid);
 gl_FragColor=vec4(mix(back,col,M.b),1.);
}`;

export function createHanMateFace(canvas, images, options = {}) {
  const {
    rigidHead = false,
    drawHairStrands = true,
    onReady,
    onError,
  } = options;
  const out = drawHairStrands ? canvas.getContext('2d') : null;
  const buffer = drawHairStrands ? document.createElement('canvas') : canvas;
  if (drawHairStrands) {
    buffer.width = canvas.width;
    buffer.height = canvas.height;
  }
  const gl = buffer.getContext('webgl', { antialias: true, preserveDrawingBuffer: true });
  if (!gl) throw new Error('Trình duyệt không hỗ trợ WebGL');
  const prog = gl.createProgram();
  const shaders = [];
  for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(s);
      gl.deleteShader(s);
      gl.deleteProgram(prog);
      throw new Error(msg);
    }
    gl.attachShader(prog, s);
    shaders.push(s);
  }
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(prog);
    shaders.forEach((s) => gl.deleteShader(s));
    gl.deleteProgram(prog);
    throw new Error(msg);
  }
  gl.useProgram(prog);
  const quadBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const U = (n) => gl.getUniformLocation(prog, n);
  const textures = {};
  let destroyed = false;
  const load = (url) => new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Không tải được ảnh: ${url}`));
    img.src = url;
  });
  for (const [id, urls] of Object.entries(images)) {
    Promise.all([urls.image, urls.map, urls.bg, urls.lid, urls.lash].map(load))
      .then((imgs) => {
        if (destroyed) return;
        textures[id] = imgs.map((img) => {
          const t = gl.createTexture();
          gl.activeTexture(gl.TEXTURE0);
          gl.bindTexture(gl.TEXTURE_2D, t);
          for (const [k, val] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]])
            gl.texParameteri(gl.TEXTURE_2D, k, val);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
          return t;
        });
        if (id === who) onReady?.(id);
      })
      .catch((err) => {
        if (!destroyed) onError?.(err, id);
      });
  }
  let who = 'wang-lin', state = 'idle', talking = false, raf = 0, last = 0, nextBlink = 2;
  const cur = { ...BASE };
  function renderFrame(ms) {
    if (destroyed) return false;
    const t = ms / 1000, dt = Math.min(Math.max(t - last, 0), 0.05); last = t;
    const target = { ...BASE, ...STATES[state] };
    const ease = 1 - Math.exp(-dt * 7);
    for (const k in BASE) cur[k] += (target[k] - cur[k]) * ease;
    const p = { ...cur };
    if (t > nextBlink + 0.3) nextBlink = t + 2.2 + Math.random() * 3.5;
    const bt = t - nextBlink;
    if (bt > 0) {
      const k = bt < 0.09 ? bt / 0.09 : bt < 0.13 ? 1 : Math.max(0, 1 - (bt - 0.13) / 0.17);
      p.lid += (1 - p.lid) * k * k * (3 - 2 * k);
    }
    if (talking || state === 'speaking') {
      p.open += Math.abs(Math.sin(t * 9) * Math.sin(t * 3.7 + 1)) * 0.55;
      p.round += Math.max(0, Math.sin(t * 4.3)) * 0.5;
      if (!rigidHead) p.nod += Math.sin(t * 3.1) * 0.008;
    }
    if (rigidHead) {
      // Để Three.js xử lý xoay/nghiêng/gật đầu cho cả tấm chân dung, rig chỉ cử động mắt và môi.
      p.roll = 0;
      p.nod = 0;
      p.yaw = 0;
    } else {
      if (state === 'listening' || state === 'encouraging') p.nod += Math.max(0, Math.sin(t * 2.4)) * 0.022;
      if (state === 'waving') p.roll += Math.sin(t * 3) * 0.035;
      p.yaw += Math.sin(t * 0.5) * 0.12;
      p.roll += Math.sin(t * 0.43 + 1) * 0.01;
      p.nod += Math.sin(t * 0.8) * 0.006;
    }
    if (!textures[who]) return false;
    if (!rigidHead) p.roll -= CHARACTERS[who].angle * LEVEL;
    gl.viewport(0, 0, buffer.width, buffer.height);
    textures[who].forEach((tex, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, tex); });
    ['tex', 'mapTex', 'bgTex', 'lidTex', 'lashTex'].forEach((n, i) => gl.uniform1i(U(n), i));
    const c = CHARACTERS[who];
    gl.uniform2fv(U('mid'), c.mid); gl.uniform2fv(U('mouth'), c.mouth);
    for (const k of ['dist', 'angle']) gl.uniform1f(U(k), c[k]);
    const cos = Math.cos(c.angle), sin = Math.sin(c.angle);
    c.eyes.forEach(([x, y, hw, hh, a], i) => {
      const dx = (x - c.mid[0]) / c.dist, dy = (y - c.mid[1]) / c.dist;
      gl.uniform4f(U(i ? 'eyeR' : 'eyeL'), dx * cos + dy * sin, dy * cos - dx * sin, hw / c.dist, hh / c.dist);
      gl.uniform1f(U(i ? 'eyeRotR' : 'eyeRotL'), a);
    });
    gl.uniform1f(U('time'), t);
    gl.uniform1f(U('rigid'), rigidHead ? 1 : 0);
    for (const k in BASE) gl.uniform1f(U(k), p[k]);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (drawHairStrands && out) {
      out.drawImage(buffer, 0, 0);
      drawStrands(out, c, who, p, t);
    }
    return true;
  }
  function frame(ms) {
    if (destroyed) return;
    raf = requestAnimationFrame(frame);
    renderFrame(ms);
  }
  if (!options.manualLoop) {
    raf = requestAnimationFrame(frame);
  }
  return {
    setCharacter: (id) => { if (CHARACTERS[id]) who = id; },
    setState: (s) => { if (STATES[s]) state = s; },
    setTalking: (v) => { talking = v; },
    isReady: (id = who) => Boolean(textures[id]),
    update: (ms) => renderFrame(ms),
    destroy: () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      Object.values(textures).forEach((list) => list.forEach((tex) => gl.deleteTexture(tex)));
      gl.deleteBuffer(quadBuffer);
      shaders.forEach((s) => gl.deleteShader(s));
      gl.deleteProgram(prog);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
    },
  };
}
