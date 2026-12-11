const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.join(__dirname,'../app/src/main/assets/web');

test('provider account UI renders normalized states and gates login until CLI installation',t=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only'});
 t.after(()=>dom.window.close());
 const w=dom.window,d=w.document;
 const state={agents:[],agentProviders:[
  {id:'claude',state:'install_required',enabled:true},
  {id:'agy',state:'unavailable',enabled:true},
  {id:'opencode',state:'unsupported',enabled:true}
 ]};
 w.eval(fs.readFileSync(path.join(root,'agents-ui.js'),'utf8'));
 w.MobileCodexAgents.init({getState:()=>state,call:async()=>({}),
  agentAvatar:(id,name)=>{const avatar=d.createElement('span');avatar.textContent=name;return avatar;},
  getCharacters:()=>({packs:[]}),closeFilePanel:()=>{},usageGauge:()=>d.createElement('div')});
 const status=id=>d.querySelector('#account-'+id+'-status').textContent;
 assert.match(status('claude'),/CLI 설치 필요/);
 assert.equal(d.querySelector('#account-claude-login').disabled,true);
 assert.equal(d.querySelector('#account-claude-install').disabled,false);
 assert.match(status('agy'),/실행 확인 필요/);
 assert.doesNotMatch(status('agy'),/확인 전/);
 assert.match(status('opencode'),/업데이트 필요/);
 assert.doesNotMatch(status('opencode'),/확인 전/);
});
