'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {redact}=require('../app/src/main/assets/rooms/redact.cjs');

test('bearer tokens, API keys and Google access tokens are removed',()=>{
  const out=redact('Authorization: Bearer abcdefghijklmnop123 key sk-proj-ABCDEFGHIJKLMNOP1234 ya29.a0AfH6SMBxyz_long');
  assert.doesNotMatch(out,/abcdefghijklmnop123|sk-proj-ABCDEF|ya29\.a0/);
  assert.match(out,/\[REDACTED\]/);
});

test('JSON and key=value secrets are removed while the field name stays visible',()=>{
  const out=redact('{"access_token":"qwerty-123456","refresh_token": "rrr-999"} api_key=zzz-1234 id_token: "idt-42"');
  assert.doesNotMatch(out,/qwerty|rrr-999|zzz-1234|idt-42/);
  assert.match(out,/access_token/);
});

test('JWT values are removed',()=>{
  const jwt='eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c2VyIn0.c2lnbmF0dXJlMTIz';
  assert.equal(redact('token '+jwt),'token [REDACTED_JWT]');
});

test('OAuth code and state are removed from text while validated login links remain a separate channel',()=>{
  const url='https://accounts.example.test/oauth?client_id=abc&state=state-secret&code_challenge=cc1&code=one-time-code';
  const out=redact(url);
  assert.match(out,/client_id=abc/);
  assert.match(out,/state=\[REDACTED\]/);
  assert.match(out,/code=\[REDACTED\]/);
  assert.doesNotMatch(out,/state-secret|one-time-code/);
});

test('secret query parameters in URLs are removed',()=>{
  assert.equal(redact('https://x.test/cb?refresh_token=SECRETVAL&code=abc&state=xyz&ok=1'),'https://x.test/cb?refresh_token=[REDACTED]&code=[REDACTED]&state=[REDACTED]&ok=1');
});

test('ordinary text, code and model output pass through unchanged',()=>{
  const text='const sk = "not a key"; ask-user 2026-12-07 Bearer rolled';
  assert.equal(redact(text),text);
  assert.equal(redact(null),'');assert.equal(redact(42),'42');
});

test('GitHub personal, OAuth and fine-grained tokens are removed (Copilot sign-in output)',()=>{
  const secrets=['ghp_abcdefghijklmnopqrstuvwxyz0123456789','gho_abcdefghijklmnopqrstuvwxyz0123456789','ghu_abcdefghijklmnopqrstuvwxyz0123456789','ghs_abcdefghijklmnopqrstuvwxyz0123456789','ghr_abcdefghijklmnopqrstuvwxyz0123456789','github_pat_11ABCDEFG0123456789_abcdefghijklmnop'];
  for(const secret of secrets){
    const out=redact('device login token '+secret+' done');
    assert.doesNotMatch(out,new RegExp(secret.slice(0,12)),secret);
    assert.match(out,/\[REDACTED_TOKEN\]/);
  }
});

test('Groq API keys are removed',()=>{
  const out=redact('Groq key gsk_abcdefghijklmnopqrstuvwxyz0123 rejected');
  assert.doesNotMatch(out,/gsk_abcdef/);
  assert.match(out,/\[REDACTED_KEY\]/);
});

test('short or ordinary words that resemble token prefixes are not redacted',()=>{
  const text='ghp_short gho is a word, use ghu_ prefix, github_pat_ alone';
  assert.equal(redact(text),text);
});
