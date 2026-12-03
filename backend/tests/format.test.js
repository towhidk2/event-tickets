import assert from 'node:assert/strict';
import { test } from 'node:test';
import { maskEmail } from '../src/format.js';

test('maskEmail keeps just enough to recognise the address', () => {
  assert.equal(maskEmail('towhidk2@gmail.com'), 'to***@gmail.com');
  assert.equal(maskEmail('abc@x.io'), 'a***@x.io');
  assert.equal(maskEmail('a@x.io'), 'a***@x.io');
  assert.equal(maskEmail('not-an-email'), '***');
});
