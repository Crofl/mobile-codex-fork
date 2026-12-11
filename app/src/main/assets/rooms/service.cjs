'use strict';
// Runs invited agent turns for the Engine. The Engine owns the conversation, its order and its
// history; this process only drives the provider CLIs. Providers come from provider-registry.cjs
// and are reached through provider-router.cjs, so adding one does not change this file's flow.
const {CliProvider,lines,turnImages}=require('./providers.cjs');
const {OpenCodeProvider}=require('./opencode-provider.cjs');
const {CopilotProvider}=require('./copilot-provider.cjs');
const {ModelApiProvider}=require('./model-api-provider.cjs');
const {TaskStore}=require('./task-store.cjs');
const {ProviderRouter}=require('./provider-router.cjs');
const {redact}=require('./redact.cjs');
const path=require('node:path');
const {ModelBackendManager,FileProfileStore,BACKENDS}=require('./model-backends.cjs');
const pending=new Map();let seq=0,closed=false;
const write=value=>{if(!closed)process.stdout.write(JSON.stringify(value)+'\n');};
const emit=(method,params)=>write({method,params});
const host=(method,params)=>new Promise((resolve,reject)=>{
  if(closed){reject(new Error('Android 연결이 종료되었습니다.'));return;}
  const id='host-'+(++seq);const timer=setTimeout(()=>{pending.delete(id);reject(new Error('Android 연결 응답 시간이 초과됐습니다.'));},method==='approve'?600000:240000);
  pending.set(id,{resolve:v=>{clearTimeout(timer);resolve(v);},reject:e=>{clearTimeout(timer);reject(e);}});
  write({id,method:'host.'+method,params});
});
const root=process.argv[2];
const taskStore=new TaskStore(path.join(root,'agent-tasks','tasks.json'));
const modelBackends=new ModelBackendManager({
  secretStore:{
    put:async(name,value)=>(await host('secret',{operation:'put',name,value})).ref,
    get:async(ref)=>(await host('secret',{operation:'get',ref})).value,
    delete:async(ref)=>host('secret',{operation:'delete',ref}),
  },
  profileStore:new FileProfileStore(path.join(root,'model-backends','profiles.json')),
});
const router=new ProviderRouter({create:descriptor=>{
  if(descriptor.adapter==='cli')return new CliProvider(descriptor.id,{root,host,emit});
  if(descriptor.adapter==='acp'&&descriptor.id==='opencode')return new OpenCodeProvider({root,host,emit});
  if(descriptor.adapter==='acp'&&descriptor.id==='copilot')return new CopilotProvider({root,host,emit});
  if(descriptor.adapter==='model-api')return new ModelApiProvider({manager:modelBackends,emit});
  throw new Error('지원하지 않는 연결 방식입니다.');
}});
const runs=new Map(),runProviders=new Map();
let providerChecks=Promise.resolve();

function resolveRunner(id){
  try{return router.resolve(id);}
  catch(error){if(error.code==='provider-unknown')throw new Error('지원하지 않는 에이전트입니다.');throw error;}
}

async function start(p) {
  const provider=resolveRunner(p.provider);
  const runId=String(p.runId||'');if(!/^[A-Za-z0-9-]{1,64}$/.test(runId)||runs.has(runId))throw new Error('에이전트 실행 ID가 올바르지 않습니다.');
  if(!/^[A-Za-z0-9_-]{1,80}$/.test(String(p.sessionId||'')))throw new Error('대화 ID가 올바르지 않습니다.');
  const prompt=String(p.prompt||'');if(!prompt||prompt.length>200000)throw new Error('에이전트에게 보낼 문맥이 비어 있거나 너무 깁니다.');
  const images=turnImages(p.images);
  const room={id:p.sessionId,runId,mode:p.mode||'chat',projectKey:p.projectKey||''};
  const member={id:p.memberId,model:String(p.model||''),effort:String(p.effort||''),approvalMode:p.approvalMode||'ask',session:{id:String(p.nativeSession||'')}};
  const controller=new AbortController(),signal=controller.signal;let text='';
  const send=(kind,data={})=>emit('agents.event',{runId,kind,...data});
  await taskStore.create({runId,sessionId:room.id,provider:p.provider,memberId:member.id,projectKey:room.projectKey,mode:room.mode,nativeSession:member.session.id,resumeSupported:provider.cap?.resume===true});
  send('state',{state:'queued'});
  runs.set(runId,controller);runProviders.set(runId,p.provider);
  (async()=>{
    await taskStore.transition(runId,'analyzing');
    send('state',{state:'analyzing'});
    await provider.validate(member);
    if(signal.aborted)throw new Error('발언이 중지되었습니다.');
    await taskStore.transition(runId,'running');
    send('state',{state:'running'});
    const result=await provider.run({room,member,prompt,images,signal,
      approve:async(title,detail)=>{
        if(signal.aborted)return false;
        await taskStore.transition(runId,'awaiting_approval');
        send('state',{state:'awaiting_approval'});
        await taskStore.appendEvent(runId,'approval');
        const decision=await host('approve',{runId,sessionId:room.id,memberId:member.id,title,detail});
        if(decision.allow===true){
          await taskStore.transition(runId,'running');
          send('state',{state:'running'});
          return true;
        }
        // A rejected ACP permission may let the agent continue with a safe alternative.
        // MCP relay callers turn false into a failed tool call; do not mark the whole task
        // cancelled before the provider has actually stopped.
        await taskStore.transition(runId,'running');
        send('state',{state:'running'});
        return false;
      },
      event:e=>{
        if(signal.aborted)return;
        if(e.kind==='session'){
          taskStore.updateSession(runId,String(e.id||'')).catch(()=>{});
          taskStore.appendEvent(runId,'session').catch(()=>{});
          send('session',{id:e.id});
        }
        if(e.kind==='delta'){const delta=String(e.text||'');if(text.length+delta.length>1000000){controller.abort();return;}text+=delta;send('delta',{text:delta});}
        if(e.kind==='tool'){taskStore.appendEvent(runId,'tool').catch(()=>{});send('tool',{name:e.name||'tool'});}
        if(e.kind==='status'){taskStore.appendEvent(runId,'status').catch(()=>{});send('status',{status:e.status||'working'});}
      }});
    if(signal.aborted)throw new Error('발언이 중지되었습니다.');
    const final=String(result.text||text);
    if(final.length>1000000)throw new Error('응답이 1,000,000자 제한을 초과했습니다.');
    if(!result.sessionId)throw new Error('공급자가 세션 ID를 반환하지 않았습니다.');
    await taskStore.transition(runId,'completed',{nativeSession:String(result.sessionId)});
    send('state',{state:'completed'});
    send('final',{text:final,sessionId:result.sessionId});
  })().catch(async error=>{
    const current=taskStore.get(runId);
    if(current && !['completed','failed','cancelled'].includes(current.state)){
      const next=signal.aborted?'cancelled':'failed';
      try{await taskStore.transition(runId,next,{error:String(error?.message||error)});send('state',{state:next});}catch{}
    }
    send('error',{message:redact(String(error?.message||error)).slice(0,1000),interrupted:signal.aborted,terminationConfirmed:error?.terminationConfirmed===true});
  }).finally(()=>{runs.delete(runId);runProviders.delete(runId);});
  return {ok:true};
}
async function stop(runId){
  const id=String(runId||''),controller=runs.get(id);
  if(controller){
    const current=taskStore.get(id);
    if(current && !['completed','failed','cancelled','cancelling'].includes(current.state))
      await taskStore.transition(id,'cancelling');
    controller.abort();
  }
  return {ok:true};
}
async function action(method,p={}) {
  if(shuttingDown)throw new Error('에이전트 연결을 종료하고 있습니다.');
  const provider=()=>{
    try{return router.resolve(p.provider);}
    catch(error){if(error.code==='provider-unknown')throw new Error('에이전트를 선택해 주세요.');throw error;}
  };
  switch(method) {
    case 'agents.provider.enable': {
      const id = String(p.provider || '');
      if (!['opencode','copilot'].includes(id)) throw new Error('명시적 실험 활성화가 허용되지 않는 공급자입니다.');
      if (typeof p.enabled !== 'boolean') throw new Error('활성화 값이 올바르지 않습니다.');
      if (!p.enabled && [...runProviders.values()].includes(id))
        throw new Error(id === 'copilot' ? 'GitHub Copilot 작업이 실행 중입니다. 작업을 중지한 뒤 비활성화해 주세요.' : 'OpenCode 작업이 실행 중입니다. 작업을 중지한 뒤 비활성화해 주세요.');
      const provider = await router.setEnabled(id, p.enabled);
      emit('agents.providers', {providers:[provider]});
      return {provider};
    }
    case 'models.backends':return {backends:BACKENDS.map(item=>({...item}))};
    case 'models.profiles.list':return {profiles:await modelBackends.listProfiles()};
    case 'models.profile.create': {
      const profile = await modelBackends.createProfile(p);
      const provider = await router.setEnabled('model-api', true);
      const adapter = router.resolve('model-api');
      await adapter.check({force:true});
      emit('agents.providers', {providers:[adapter.cap]});
      return {profile, provider};
    }
    case 'models.profile.enable': {
      if (typeof p.enabled !== 'boolean') throw new Error('A model profile enabled value must be boolean.');
      if ([...runProviders.values()].includes('model-api'))
        throw new Error('A Model API task is running. Stop it before changing model profile availability.');
      const profile = await modelBackends.setProfileEnabled(String(p.id || ''), p.enabled);
      const enabled = (await modelBackends.listProfiles()).some(item => item.enabled !== false);
      if (!enabled) {
        await router.setEnabled('model-api', false);
        emit('agents.providers', {providers:[router.describe().find(item=>item.id==='model-api')]});
      } else {
        const provider = await router.setEnabled('model-api', true);
        const adapter = router.resolve('model-api');
        await adapter.check({force:true});
        emit('agents.providers', {providers:[adapter.cap]});
        return {profile, provider};
      }
      return {profile};
    }
    case 'models.profile.delete': {
      const profiles = await modelBackends.listProfiles();
      const id = String(p.id || '');
      if ([...runProviders.values()].includes('model-api'))
        throw new Error('A Model API task is running. Stop it before deleting a model profile.');
      const result = await modelBackends.removeProfile(id);
      const remaining = await modelBackends.listProfiles();
      if (!remaining.length) {
        await router.setEnabled('model-api', false);
        emit('agents.providers', {providers:[router.describe().find(item=>item.id==='model-api')]});
      } else if (remaining.length) {
        const adapter = router.resolve('model-api');
        await adapter.check({force:true});
        emit('agents.providers', {providers:[adapter.cap]});
      }
      return result;
    }
    case 'models.catalog':return {models:await modelBackends.listModels(String(p.profileId||''),{force:p.force===true})};
    case 'agents.tasks.list':return {tasks:taskStore.list({limit:p.limit}),warning:taskStore.recoveryWarning||''};
    case 'agents.tasks.get':return {task:taskStore.get(String(p.runId||''))};
    case 'agents.providers':return {providers:router.active().map(a=>a.cap),registry:router.describe()};
    case 'agents.providers.check': {
      // One at a time: PRoot CLIs started together slow each other past their time limits.
      const selected=p.provider?[provider()]:router.active();
      const task=providerChecks.then(async()=>{
        const checked=[];for(const item of selected)checked.push(await item.check({force:p.force===true}));
        return {providers:checked};
      });
      providerChecks=task.catch(()=>{});return task;
    }
    case 'agents.run':return start(p);
    case 'agents.stop':return stop(p.runId);
    case 'agents.stopAll':await Promise.all([...runs.keys()].map(stop));return {ok:true};
    case 'agents.shutdown':await shutdown();setTimeout(()=>process.exit(),20);return {ok:true};
    case 'agents.provider.install':return provider().setupStart('install');
    case 'agents.provider.login':return provider().setupStart('login');
    case 'agents.provider.input':return provider().setupInput(p.text);
    case 'agents.provider.stop':return provider().setupStop();
    default:throw new Error('지원하지 않는 에이전트 요청입니다.');
  }
}
lines(process.stdin,async message=>{
  if(!message.method){const callback=pending.get(message.id);if(callback){pending.delete(message.id);message.error?callback.reject(new Error(message.error.message)):callback.resolve(message.result||{});}return;}
  try {const result=await action(message.method,message.params);if(message.id!=null)write({id:message.id,result});}
  catch(error){const text=redact(String(error?.message||error));if(message.id!=null)write({id:message.id,error:{code:-32000,message:text}});else emit('agents.error',{message:text});}
},error=>{emit('agents.error',{message:redact(error.message)});detach();});
let shuttingDown=false,shutdownTask;
function shutdown(detached=false){
  if(detached){closed=true;for(const callback of pending.values())callback.reject(new Error('Android 연결이 종료되었습니다.'));pending.clear();}
  if(shutdownTask)return shutdownTask;
  shuttingDown=true;for(const controller of runs.values())controller.abort();
  shutdownTask=router.disposeAll();return shutdownTask;
}
const detach=()=>shutdown(true).finally(()=>process.exit());
process.stdin.once('end',detach);process.once('SIGTERM',detach);process.once('SIGINT',detach);
