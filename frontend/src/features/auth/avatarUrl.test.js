import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveAvatarUrl } from './avatarUrl.js';

const RENDER_API = 'https://hanmate-backend.onrender.com/api';

test('gắn origin backend cho đường dẫn avatar tương đối', () => {
  assert.equal(
    resolveAvatarUrl('/api/v1/auth/avatar/u1?v=avatars%2Fu1%2Fa.webp', RENDER_API),
    'https://hanmate-backend.onrender.com/api/v1/auth/avatar/u1?v=avatars%2Fu1%2Fa.webp',
  );
});

test('giữ nguyên khi API base là đường dẫn tương đối (dev qua proxy)', () => {
  assert.equal(resolveAvatarUrl('/api/v1/auth/avatar/u1', '/api'), '/api/v1/auth/avatar/u1');
});

test('giữ nguyên URL tuyệt đối, data URL và giá trị rỗng', () => {
  assert.equal(resolveAvatarUrl('https://lh3.googleusercontent.com/a/x=s96-c', RENDER_API), 'https://lh3.googleusercontent.com/a/x=s96-c');
  assert.equal(resolveAvatarUrl('data:image/webp;base64,AAAA', RENDER_API), 'data:image/webp;base64,AAAA');
  assert.equal(resolveAvatarUrl('', RENDER_API), '');
  assert.equal(resolveAvatarUrl(null, RENDER_API), '');
});

test('áp dụng lại cho URL đã tuyệt đối không làm hỏng URL', () => {
  const once = resolveAvatarUrl('/api/v1/auth/avatar/u1', RENDER_API);
  assert.equal(resolveAvatarUrl(once, RENDER_API), once);
});
