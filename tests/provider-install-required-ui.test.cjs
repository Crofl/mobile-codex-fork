const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const root=path.join(__dirname,'../app/src/main/assets/web');

test('provider account cards render normalized states and gate login until CLI installation',t=>{
 const dom=new JSDOM(fs.readFileSync(path.join(root,'index.html'),'utf8'),{runScripts:'outside-only'});
 t.after(()=>dom.window.close());const w=dom.window,d=w.document;
 const state={agents:[],agentProviders:[
  {id:'claude',state:'install_required'},
  {id:'agy',state:'unavailable'},
  {id:'opencode',state:'unsupported'},
 ]};
 w.eval(fs.readFileSync(path.join(root,'agents-ui.js'),'utf8'));
 w.MobileCodexAgents.init({
  getState:()=>state,call:async()=>({}),toast:()=>{},show:()=>{},close:()=>{},
  closeAddMenu:()=>{},closeFilePanel:()=>{},openAccounts:()=>{},openLinuxSettings:()=>{},
  usageGauge:()=>d.createElement('div'),usageTime:()=>'',getCharacters:()=>({packs:[]}),
  characterIcon:()=>'',agentAvatar:()=>d.createElement('span'),
 });
 const label=id=>d.querySelector('#account-'+id+'-status').textContent;
 assert.match(label('claude'),/CLI 설치 필요/);
 assert.equal(d.querySelector('#account-claude-login').disabled,true,'Login must stay disabled until the CLI is installed');
 assert.equal(d.querySelector('#account-claude-install').disabled,false,'Install must remain available');
 assert.match(label('agy'),/실행 확인 필요/,'unavailable must not fall back to the unchecked label');
 assert.match(label('opencode'),/업데이트 필요/,'unsupported must not fall back to the unchecked label');
});
