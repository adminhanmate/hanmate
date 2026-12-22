// Cloudflare Pages Function: proxy /api/* (cùng domain với frontend) sang backend Render.
//
// Vì sao cần: refresh token nằm trong cookie HttpOnly. Nếu trình duyệt gọi thẳng
// https://<backend>.onrender.com thì đó là cookie bên thứ ba; Safari/iOS (mọi trình duyệt
// trên iPhone) và chế độ ẩn danh chặn loại cookie này, nên tải lại trang là mất phiên đăng
// nhập. Đi qua proxy này thì cookie thuộc chính domain frontend (first-party).
//
// Đích proxy lấy từ biến môi trường của project Pages:
//   API_UPSTREAM_URL (nếu có) hoặc VITE_API_BASE_URL, ví dụ https://hanmate.onrender.com/api
// (Pages dùng chung biến môi trường cho cả lúc build và cho Functions.)

const HOP_BY_HOP_HEADERS = [
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
];

function upstreamBase(env) {
  const raw = env.API_UPSTREAM_URL || env.VITE_API_BASE_URL || '';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') return null;
    return url;
  } catch {
    return null;
  }
}

function jsonError(status, message) {
  return new Response(JSON.stringify({ success: false, message }), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequest({ request, env }) {
  const base = upstreamBase(env);
  const incoming = new URL(request.url);
  // Không tự proxy vòng về chính mình (cấu hình sai VITE_API_BASE_URL=/api...).
  if (!base || base.host === incoming.host) {
    return jsonError(502, 'Máy chủ API chưa được cấu hình.');
  }

  // /api/v1/auth/refresh → https://backend/api/v1/auth/refresh
  const target = new URL(base.toString());
  target.pathname = `${base.pathname.replace(/\/+$/, '')}${incoming.pathname.replace(/^\/api(?=\/|$)/, '')}`;
  target.search = incoming.search;

  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP_HEADERS) headers.delete(name);
  // Không tin header IP do client tự gửi; dùng IP thật Cloudflare nhìn thấy để backend
  // tính rate limit và hiển thị IP thiết bị đúng người dùng (không phải IP của Cloudflare).
  headers.delete('x-real-ip');
  headers.delete('x-forwarded-for');
  const clientIp = request.headers.get('cf-connecting-ip');
  if (clientIp) {
    headers.set('X-Real-IP', clientIp);
    headers.set('X-Forwarded-For', clientIp);
  }
  headers.set('X-Forwarded-Proto', 'https');

  const hasBody = request.method !== 'GET' && request.method !== 'HEAD';
  let upstream;
  try {
    upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: hasBody ? request.body : undefined,
      redirect: 'manual',
    });
  } catch {
    return jsonError(502, 'Không kết nối được máy chủ. Vui lòng thử lại sau ít phút.');
  }

  // Giữ nguyên status, body và mọi header (kể cả nhiều Set-Cookie).
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: new Headers(upstream.headers),
  });
}
