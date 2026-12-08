const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

test('fork has a distinct Android package and app label', () => {
  const gradle = read('app/build.gradle');
  const manifest = read('app/src/main/AndroidManifest.xml');
  assert.match(gradle, /applicationId 'dev\.mobilecodex\.fork'/);
  assert.match(manifest, /android:label="Mobile Codex Fork"/);
  assert.doesNotMatch(gradle, /applicationId 'dev\.mobilecodex\.app'/);
});

test('fork updater has no upstream repository default', () => {
  const java = read('app/src/main/java/dev/mobilecodex/app/AppUpdates.java');
  const html = read('app/src/main/assets/web/index.html');
  assert.match(java, /prefs\.getString\("repository",""\)/);
  assert.match(html, /id="update-repository"[^>]*value=""/);
  assert.doesNotMatch(html, /id="update-repository"[^>]*value="nokryong\/mobile-codex"/);
});

test('fork does not reuse upstream diagnostic relay or signing identity', () => {
  const gradle = read('app/build.gradle');
  const policy = JSON.parse(read('tools/release-policy.json'));
  assert.match(gradle, /REPORT_RELAY_URL', '\"\"/);
  assert.equal(policy.applicationId, 'dev.mobilecodex.fork');
  assert.deepEqual(policy.signingCertificateSha256, []);
});
