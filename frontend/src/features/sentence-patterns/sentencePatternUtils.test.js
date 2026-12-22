import test from 'node:test';
import assert from 'node:assert/strict';
import { patternErrorMessage, tokenSubject } from './sentencePatternUtils.js';

function token(claims) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  return `${encode({ alg: 'HS256' })}.${encode(claims)}.sig`;
}

test('lấy sub từ access token', () => {
  assert.equal(tokenSubject(token({ sub: 'teacher-1', roles: ['TEACHER'] })), 'teacher-1');
});

test('token hỏng hoặc thiếu → null', () => {
  assert.equal(tokenSubject(undefined), null);
  assert.equal(tokenSubject('abc'), null);
  assert.equal(tokenSubject('a.%%%.c'), null);
});

test('lỗi kiểm tra 422 của pydantic → câu tiếng Việt không có tiền tố "Value error"', () => {
  const error = { status: 422, detail: [{ msg: 'Value error, Mẫu cần ít nhất một từ cố định bằng chữ Hán.' }] };
  assert.equal(patternErrorMessage(error, 'x'), 'Mẫu cần ít nhất một từ cố định bằng chữ Hán.');
});

test('detail dạng chuỗi, message, rồi thông báo mặc định', () => {
  assert.equal(patternErrorMessage({ status: 403, detail: 'Giáo viên chỉ sửa được cấu trúc của mình.' }, 'x'), 'Giáo viên chỉ sửa được cấu trúc của mình.');
  assert.equal(
    patternErrorMessage({ status: 503, detail: 'AI MySQL database is unavailable', message: 'AI tạm thời không phản hồi.' }, 'x'),
    'AI tạm thời không phản hồi.',
  );
  assert.equal(patternErrorMessage({ message: 'Mất kết nối' }, 'x'), 'Mất kết nối');
  assert.equal(patternErrorMessage(null, 'Không lưu được'), 'Không lưu được');
});
