import test from 'node:test';
import assert from 'node:assert/strict';
import { getReplyBadge, getReplyConfidence } from './replyConfidence.js';

test('đổi độ tin cậy 0–1 thành phần trăm và mức', () => {
  assert.deepEqual(getReplyConfidence({ metadata: { confidence: 0.8734 } }), { percent: 87, level: 'high' });
  assert.deepEqual(getReplyConfidence({ metadata: { confidence: 0.65 } }), { percent: 65, level: 'medium' });
  assert.deepEqual(getReplyConfidence({ metadata: { confidence: 0.42 } }), { percent: 42, level: 'low' });
});

test('ranh giới mức: 80% là cao, 60% là trung bình', () => {
  assert.equal(getReplyConfidence({ metadata: { confidence: 0.8 } }).level, 'high');
  assert.equal(getReplyConfidence({ metadata: { confidence: 0.6 } }).level, 'medium');
  assert.equal(getReplyConfidence({ metadata: { confidence: 0.5949 } }).level, 'low');
});

test('giới hạn trong 0–100%', () => {
  assert.equal(getReplyConfidence({ metadata: { confidence: 1.3 } }).percent, 100);
  assert.equal(getReplyConfidence({ metadata: { confidence: -0.2 } }).percent, 0);
});

test('không có độ tin cậy (câu soạn sẵn, tin cũ, bản nháp đang stream) → null', () => {
  assert.equal(getReplyConfidence({ metadata: { model: 'qwen' } }), null);
  assert.equal(getReplyConfidence({ metadata: null }), null);
  assert.equal(getReplyConfidence({}), null);
  assert.equal(getReplyConfidence(undefined), null);
  assert.equal(getReplyConfidence({ metadata: { confidence: 'cao' } }), null);
  assert.equal(getReplyConfidence({ metadata: { confidence: Number.NaN } }), null);
});

test('nhãn theo nguồn câu trả lời', () => {
  assert.deepEqual(
    getReplyBadge({ metadata: { source: 'model', confidence: 0.654 } }),
    { kind: 'medium', label: 'Độ tin cậy 65%', help: getReplyBadge({ metadata: { confidence: 0.5 } }).help },
  );
  assert.equal(getReplyBadge({ metadata: { source: 'template' } }).label, 'Câu mẫu');
  assert.equal(getReplyBadge({ metadata: { source: 'moderation' } }).kind, 'moderation');
  // tin nhắn cũ chưa lưu nguồn, bản nháp đang stream
  assert.equal(getReplyBadge({ metadata: { model: 'qwen' } }), null);
  assert.equal(getReplyBadge({ id: 'streaming-1', content: '' }), null);
});
