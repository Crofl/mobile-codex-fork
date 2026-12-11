'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

test('Android packages model backend runtime and routes secrets through native Keystore vault', () => {
  const root = path.join(__dirname, '../app/src/main');
  const bridge = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/AgentBridge.java'), 'utf8');
  const engine = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/Engine.java'), 'utf8');
  const vault = fs.readFileSync(path.join(root, 'java/dev/mobilecodex/app/SecretVault.java'), 'utf8');
  const service = fs.readFileSync(path.join(root, 'assets/rooms/service.cjs'), 'utf8');
  assert.ok(bridge.includes('"model-backends.cjs"'));
  assert.ok(engine.includes('"host.secret"'));
  assert.ok(engine.includes('models.profile.create'));
  assert.ok(vault.includes('AndroidKeyStore'));
  assert.ok(vault.includes('AES/GCM/NoPadding'));
  assert.ok(vault.includes('updateAAD'));
  assert.ok(service.includes('new ModelBackendManager'));
  assert.ok(service.includes("host('secret'"));
});

test('Codex saved profiles use the Keystore vault instead of plaintext auth.json snapshots', () => {
  const root = path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app');
  const profiles = fs.readFileSync(path.join(root, 'AccountProfiles.java'), 'utf8');
  const vault = fs.readFileSync(path.join(root, 'SecretVault.java'), 'utf8');
  assert.ok(profiles.includes('new VaultStore(new SecretVault(filesDir))'));
  assert.ok(profiles.includes('secrets.put("codex-profile:"'));
  assert.ok(profiles.includes('secrets.get(secretRef)'));
  assert.ok(profiles.includes('"secretRef", secretRef'));
  assert.ok(!profiles.includes('copyAtomic(source, new File(directory, AUTH))'));
  assert.ok(profiles.includes('migrateLegacyProfiles()'));
  assert.ok(profiles.includes('Files.deleteIfExists(legacyAuth.toPath())'));
  assert.ok(profiles.includes('"schemaVersion", 1'));
  assert.ok(vault.includes('mobile-codex-account-secrets-v1'));
  assert.ok(vault.includes('AES/GCM/NoPadding'));
});

test('model backend management RPCs are allowlisted but secret reads are not WebView actions', () => {
  const engine = fs.readFileSync(path.join(__dirname, '../app/src/main/java/dev/mobilecodex/app/Engine.java'), 'utf8');
  for (const action of ['models.backends','models.profiles.list','models.profile.create','models.profile.delete','models.catalog'])
    assert.ok(engine.includes(action), action);
  assert.ok(engine.includes('case "host.secret"'));
  assert.ok(!engine.includes('"models.secret.get"'));
});
