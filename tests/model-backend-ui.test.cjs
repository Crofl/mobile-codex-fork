'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '../app/src/main/assets');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

test('model backend UI is wired to the native RPC surface and has complete English translations', () => {
  const html = read('web/index.html');
  const app = read('web/app.js');
  const ui = read('web/models-ui.js');
  const json = JSON.parse(read('translations-en.json'));
  const jsSource = read('web/translations.js');
  const start = jsSource.indexOf('window.MobileCodexEnglish');
  const open = jsSource.indexOf('{', start), close = jsSource.lastIndexOf('}');
  const js = JSON.parse(jsSource.slice(open, close + 1));
  assert.deepEqual(js, json);
  assert.ok(html.includes('data-settings-tab="models"'));
  assert.ok(html.includes('data-settings-panel="models"'));
  assert.ok(html.includes('models-ui.js'));
  assert.ok(app.includes("window.MobileCodexModels?.init"));
  assert.ok(app.includes("if (name === 'models') modelsUi?.load()"));
  const keys = [...ui.matchAll(/\bt\('((?:\\.|[^'])*)'/g)].map(match => match[1]);
  for (const key of keys) assert.ok(json[key], 'Missing English translation: ' + key);
  assert.ok(!ui.includes('localStorage'));
  assert.ok(!ui.includes('sessionStorage'));
  assert.ok(ui.includes("call('models.profile.enable'"));
  assert.ok(ui.includes("profile.enabled === false ? '사용' : '비활성화'"));
});

test('model API key field is password-masked and not included in saved browser state', () => {
  const html = read('web/index.html');
  const ui = read('web/models-ui.js');
  assert.match(html, /id="model-profile-key"[^>]*type="password"/);
  assert.ok(ui.includes("apiKey: apiKey || undefined"));
  assert.ok(ui.includes("$('model-profile-key').value = ''"));
  assert.ok(!ui.includes('JSON.stringify'));
});
