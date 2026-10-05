import assert from 'node:assert/strict';
import {createServer} from 'vite';
const vite=await createServer({server:{middlewareMode:true},appType:'custom'});
const originalFetch=globalThis.fetch;
const windowTarget=new EventTarget();
globalThis.window=windowTarget;
const entries=new Map();
globalThis.localStorage={setItem:(key,value)=>entries.set(key,value),getItem:key=>entries.get(key)??null};
try{
  const module=await vite.ssrLoadModule('/src/services/idleSession.ts');
  let expired=0;
  windowTarget.addEventListener(module.SESSION_EXPIRED_EVENT,()=>expired++);
  function reply(id,deadline){return new Response('{}',{status:200,headers:{'X-Session-Id':id,'X-Session-Idle-Expires-At':String(deadline)}});}
  globalThis.fetch=async()=>reply('old',1000);
  await module.sessionFetch('/api/auth/login');
  let resolveOld;
  globalThis.fetch=()=>new Promise(resolve=>resolveOld=resolve);
  const old401=module.sessionFetch('/api/admin/users');
  module.clearIdleSession();
  globalThis.fetch=async()=>reply('new',9000);
  await module.sessionFetch('/api/auth/login');
  resolveOld(new Response('{}',{status:401}));await assert.rejects(old401,/Phiên đăng nhập/);
  assert.equal(expired,0,'Old 401 cannot log out the new session');
  globalThis.fetch=()=>new Promise(resolve=>resolveOld=resolve);
  const old200=module.sessionFetch('/api/admin/users');
  module.clearIdleSession();
  globalThis.fetch=async()=>reply('mfa',12000);
  await module.sessionFetch('/api/auth/mfa/enroll/confirm');
  resolveOld(reply('old',1000));await assert.rejects(old200,/Phiên đăng nhập/);
  assert.equal(JSON.parse(entries.get('pac-session-idle')).id,'mfa','Old 200 cannot overwrite new session metadata');
  globalThis.fetch=async()=>new Response('{}',{status:401});
  await module.sessionFetch('/api/auth/login');assert.equal(expired,0,'Wrong password is not session expiry');
  await module.sessionFetch('/api/admin/users');assert.equal(expired,1,'Current protected 401 expires current session');
  let crossTabReloads=0;windowTarget.location={reload:()=>crossTabReloads++};
  for(const status of [401,200]){
    module.clearIdleSession();globalThis.fetch=async()=>reply('tab-a',1000);
    await module.sessionFetch('/api/auth/login');
    globalThis.fetch=()=>new Promise(resolve=>resolveOld=resolve);
    const pending=module.sessionFetch('/api/admin/users');
    entries.set('pac-session-idle',JSON.stringify({id:'tab-b',deadline:15000}));
    resolveOld(status===401?new Response('{}',{status:401}):reply('tab-a',1000));
    await assert.rejects(pending,/tab khác/);
    assert.equal(expired,1,'Delayed storage event must not revoke the new cookie');
    assert.equal(JSON.parse(entries.get('pac-session-idle')).id,'tab-b');
  }
  assert.equal(crossTabReloads,2);
  module.clearIdleSession();globalThis.fetch=async()=>reply('same',1000);
  await module.sessionFetch('/api/auth/login');
  globalThis.fetch=()=>new Promise(resolve=>resolveOld=resolve);
  const oldDeadline=module.sessionFetch('/api/admin/users');
  entries.set('pac-session-idle',JSON.stringify({id:'same',deadline:15000}));
  resolveOld(reply('same',1000));await oldDeadline;
  assert.equal(JSON.parse(entries.get('pac-session-idle')).deadline,15000,'A passive response cannot shorten a newer shared heartbeat deadline');
  const originalNow=Date.now;
  let clock=0, reloads=0, monitorExpired=0;
  Date.now=()=>clock;
  windowTarget.setTimeout=()=>1;windowTarget.clearTimeout=()=>{};
  windowTarget.location={reload:()=>reloads++};
  globalThis.document=new EventTarget();
  try{
    module.clearIdleSession();globalThis.fetch=async()=>reply('shared',1_800_000);
    await module.sessionFetch('/api/auth/login');
    const stop=module.startIdleSessionMonitor(async()=>{throw new Error('No background keepalive');},()=>monitorExpired++);
    // A frozen tab did not receive storage events, but another tab extended its cookie session.
    entries.set('pac-session-idle',JSON.stringify({id:'shared',deadline:3_600_000}));
    clock=1_900_000;windowTarget.dispatchEvent(new Event('focus'));
    assert.equal(monitorExpired,0,'Resume reconciles shared storage before checking old deadline');
    entries.set('pac-session-idle',JSON.stringify({id:'replacement',deadline:4_000_000}));
    windowTarget.dispatchEvent(new Event('focus'));
    assert.equal(reloads,1,'A login in another tab restores the actual new account');
    assert.equal(monitorExpired,0,'Do not revoke the replacement cookie');stop();
  }finally{Date.now=originalNow;delete globalThis.document;}
  console.log('PASS: stale session responses are ignored and current expiry is delivered');
}finally{
  globalThis.fetch=originalFetch;delete globalThis.window;delete globalThis.localStorage;await vite.close();
}
