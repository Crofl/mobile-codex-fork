'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');


test('Engine secret RPC does not log or attach secret values to diagnostic reports', () => {
  const root = path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app');
  const engine = fs.readFileSync(path.join(root, 'Engine.java'), 'utf8');
  const diagnostic = fs.readFileSync(path.join(root, 'core/DiagnosticFailure.java'), 'utf8');
  const start = engine.indexOf('case "host.secret" -> {');
  const end = engine.indexOf('case "host.tools" -> {', start);
  assert.ok(start >= 0 && end > start, 'Engine secret RPC case must exist');
  const secretCase = engine.slice(start, end);
  assert.match(secretCase, /vault\.put\(p\.getString\("name"\), p\.getString\("value"\)\)/);
  assert.match(secretCase, /vault\.get\(p\.getString\("ref"\)\)/);
  assert.doesNotMatch(secretCase, /Log\s*\.|printStackTrace|publishDiagnostic|ErrorReports/);
  assert.match(diagnostic, /return generic\("operation_failed"\)/);
  const snapshotStart = diagnostic.indexOf('public static JSONObject snapshot(');
  const snapshotEnd = diagnostic.indexOf('private static JSONObject generic(', snapshotStart);
  assert.ok(snapshotStart >= 0 && snapshotEnd > snapshotStart);
  assert.equal(diagnostic.slice(snapshotStart, snapshotEnd).includes('getMessage('), false);
  const javaTest = fs.readFileSync(path.join(__dirname, '../app/src/test/java/dev/mobilecodex/app/core/DiagnosticFailureTest.java'), 'utf8');
  assert.match(javaTest, /classifiesErrorsWithoutSerializingTheirMessagesOrRemoteData/);
});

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
  const javaTest = fs.readFileSync(path.join(__dirname, '../app/src/test/java/dev/mobilecodex/app/SecretVaultTest.java'), 'utf8');
  assert.match(javaTest, /oversizedCiphertextIsRejectedByFileSizeGuardBeforeRead/);
  assert.match(javaTest, /Stored secret size is invalid/);
});
