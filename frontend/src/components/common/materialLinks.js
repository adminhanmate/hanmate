// Nhận diện và dựng link nhúng cho tài liệu dạng link (YouTube / Google Drive).
// Backend đã chuẩn hoá link khi lưu (xem MaterialLinks.java) nên ở đây chỉ
// cần đọc lại ID từ dạng chuẩn; vẫn chấp nhận vài dạng phổ biến để kiểm tra
// sớm ngay trên form trước khi gửi.

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const DRIVE_ID = /^[A-Za-z0-9_-]{10,}$/;

function parseUrl(raw) {
  if (!raw) return null;
  try {
    const text = raw.trim();
    return new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return null;
  }
}

export function youTubeId(raw) {
  const url = parseUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  let id = null;
  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1];
  } else if (host === 'youtube.com' || host === 'youtube-nocookie.com' || host === 'music.youtube.com') {
    if (url.pathname === '/watch') {
      id = url.searchParams.get('v');
    } else {
      const match = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      id = match?.[1] || null;
    }
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

// Trả về { kind: 'file' | 'document' | 'presentation' | 'spreadsheets', id } hoặc null.
export function driveTarget(raw) {
  const url = parseUrl(raw);
  if (!url) return null;
  const host = url.hostname.toLowerCase();
  if (host === 'drive.google.com') {
    const match = url.pathname.match(/^\/(?:a\/[^/]+\/)?file\/d\/([^/]+)/);
    const id = match?.[1]
      || (url.pathname === '/open' || url.pathname === '/uc' ? url.searchParams.get('id') : null);
    return id && DRIVE_ID.test(id) ? { kind: 'file', id } : null;
  }
  if (host === 'docs.google.com') {
    const match = url.pathname.match(
      /^\/(?:a\/[^/]+\/)?(document|presentation|spreadsheets|file)\/(?:u\/\d+\/)?d\/([^/]+)/,
    );
    return match && DRIVE_ID.test(match[2]) ? { kind: match[1], id: match[2] } : null;
  }
  return null;
}

export function youTubeEmbedUrl(raw) {
  const id = youTubeId(raw);
  return id ? `https://www.youtube-nocookie.com/embed/${id}?rel=0` : null;
}

export function driveEmbedUrl(raw) {
  const target = driveTarget(raw);
  if (!target) return null;
  if (target.kind === 'file') return `https://drive.google.com/file/d/${target.id}/preview`;
  return `https://docs.google.com/${target.kind}/d/${target.id}/preview`;
}

export function isLinkMaterial(material) {
  return material?.sourceType === 'YOUTUBE' || material?.sourceType === 'DRIVE';
}

export function linkEmbedUrl(material) {
  if (material?.sourceType === 'YOUTUBE') return youTubeEmbedUrl(material.fileUrl);
  if (material?.sourceType === 'DRIVE') return driveEmbedUrl(material.fileUrl);
  return null;
}

export function isValidLink(sourceType, raw) {
  if (sourceType === 'YOUTUBE') return Boolean(youTubeId(raw));
  if (sourceType === 'DRIVE') return Boolean(driveTarget(raw));
  return false;
}
