import base64, io, re
from PIL import Image
def uri(path, fmt):
    buf = io.BytesIO()
    im = Image.open(path).convert('RGB')
    if fmt == 'JPEG': im = im.resize((1152,1088), 1)
    im.save(buf, fmt, quality=90)
    return f'data:image/{fmt.lower()};base64,' + base64.b64encode(buf.getvalue()).decode()
js = re.sub(r'^export ', '', open('rig/HanMateFace.js').read(), flags=re.M)
imgs = ','.join(f"'{c}':{{image:'{uri(f'expressions-3d/{c}-idle.jpg','JPEG')}',map:'{uri(f'rig/{c}-map.png','PNG')}',bg:'{uri(f'rig/{c}-bg.jpg','JPEG')}',lid:'{uri(f'rig/{c}-lid.jpg','JPEG')}',lash:'{uri(f'rig/{c}-lash.png','PNG')}'}}" for c in ['wang-lin','li-muwan'])
html = '''<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>HanMate — Biểu cảm nhân vật</title>
<style>body{margin:0;background:#101522;color:#f5f1e9;font:15px system-ui;display:grid;justify-items:center;padding:16px;gap:12px}
canvas,div,textarea{width:min(620px,100%)}canvas{border-radius:18px}div{display:flex;flex-wrap:wrap;gap:8px;justify-content:center}
button{background:#202d46;color:inherit;border:1px solid #344158;border-radius:99px;padding:7px 13px;cursor:pointer}button.on{border-color:#e6c78b;background:#4a5674}
textarea{box-sizing:border-box;background:#182235;color:inherit;border-radius:12px;padding:10px}</style>
<canvas id="c" width="1152" height="1088"></canvas><div id="who"></div><div id="st"></div>
<textarea id="tx">Xin chào! Rất vui được gặp bạn.</textarea><div><button id="say">Đọc</button><button id="stop">Dừng</button></div>
<script>
''' + js + '''
const face = createHanMateFace(document.getElementById('c'), {''' + imgs + '''});
function group(id, items, fn) {
  items.forEach(([key, label], i) => {
    const b = document.createElement('button'); b.textContent = label; b.dataset.k = key; if (!i) b.className = 'on';
    b.onclick = () => { fn(key); for (const x of b.parentNode.children) x.className = x === b ? 'on' : ''; };
    document.getElementById(id).appendChild(b);
  });
}
group('who', [['wang-lin','Vương Lâm'],['li-muwan','Lý Mộ Uyển']], face.setCharacter);
group('st', [['idle','Bình thường'],['happy','Vui vẻ'],['thinking','Suy nghĩ'],['surprised','Ngạc nhiên'],['sad','Buồn'],['encouraging','Động viên'],['speaking','Đang nói'],['listening','Lắng nghe'],['waving','Chào']], face.setState);
document.getElementById('say').onclick = () => {
  if (!window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(document.getElementById('tx').value);
  u.lang = /[\\u3400-\\u9fff]/.test(u.text) ? 'zh-CN' : 'vi-VN';
  u.onstart = () => face.setTalking(true);
  u.onend = u.onerror = () => face.setTalking(false);
  speechSynthesis.speak(u);
};
document.getElementById('stop').onclick = () => { speechSynthesis.cancel(); face.setTalking(false); };
</script></html>'''
open('preview.html','w').write(html)
