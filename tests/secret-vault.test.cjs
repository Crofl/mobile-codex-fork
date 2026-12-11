'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Android secret vault bounds ciphertext size before allocating file contents', () => {
  const source = fs.readFileSync(path.join(__dirname,
    '../app/src/main/java/dev/mobilecodex/app/SecretVault.java'), 'utf8');
  assert.match(source, /MAX_VALUE_BYTES\s*=\s*1024\s*\*\s*1024/);
  assert.match(source, /MAX_ENCODED_BYTES\s*=\s*2\s*\+\s*IV_LENGTH\s*\+\s*16\s*\+\s*MAX_VALUE_BYTES/);
  const sizeGuard = source.indexOf('Files.size(source.toPath()) > MAX_ENCODED_BYTES');
  const allocation = source.indexOf('Files.readAllBytes(source.toPath())');
  assert.ok(sizeGuard >= 0 && allocation > sizeGuard,
    'file size must be checked before readAllBytes allocates the ciphertext');
  assert.match(source, /encoded\.length > MAX_ENCODED_BYTES/);
});
