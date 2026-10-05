import assert from 'node:assert/strict';
import test from 'node:test';
import { IdleSessionController } from '../src/services/idleSessionController.ts';

function fixture() {
  let now=0, expired=0, heartbeat=0;
  const tasks=new Map<number,{at:number;fn:()=>void}>(); let next=0;
  const controller=new IdleSessionController({now:()=>now,
    schedule:(fn,delay)=>{tasks.set(++next,{at:now+delay,fn});return next;},
    cancel:id=>{tasks.delete(id);},
    heartbeat:async()=>{heartbeat++;return {id:'session',deadline:now+1_800_000};},
    expire:()=>{expired++;},
  });
  const advance=(time:number)=>{now=time;for(const [id,task] of [...tasks]) if(task.at<=now){tasks.delete(id);task.fn();}};
  controller.update({id:'session',deadline:1_800_000});
  return {controller,advance,counts:()=>({expired,heartbeat})};
}
test('background deadline checks expire without silently sending keepalive',()=>{
  const f=fixture(); f.advance(1_799_999); assert.equal(f.counts().expired,0);
  f.advance(1_800_000); assert.deepEqual(f.counts(),{expired:1,heartbeat:0});
  f.controller.activity(); assert.equal(f.counts().heartbeat,0,'An interaction after expiry cannot revive the session');
});
test('real activity renews from the server result and delayed old responses cannot shorten it',async()=>{
  const f=fixture();f.advance(1_000_000);f.controller.activity();
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(f.counts().heartbeat,1);
  f.controller.update({id:'session',deadline:1_800_000});
  f.advance(1_800_000);assert.equal(f.counts().expired,0);
  f.advance(2_800_000);assert.equal(f.counts().expired,1);
});
test('sleep or a background tab checks expiry before considering new activity',()=>{
  const f=fixture();f.advance(7_000_000); f.controller.activity();
  assert.deepEqual(f.counts(),{expired:1,heartbeat:0});
});
test('another tab can extend the same session; a different session cannot revive it',()=>{
  const f=fixture();f.controller.update({id:'other',deadline:9_000_000});
  f.advance(1_800_000); assert.equal(f.counts().expired,1);
  const second=fixture();second.controller.update({id:'session',deadline:3_000_000});
  second.advance(1_800_000);assert.equal(second.counts().expired,0);
  second.controller.stop();second.advance(3_000_000);assert.equal(second.counts().expired,0);
});
test('a server-issued replacement session after MFA resets the monitor deadline',()=>{
  const f=fixture();f.advance(1_000_000);
  f.controller.update({id:'mfa-session',deadline:2_800_000},true);
  f.advance(1_800_000);assert.equal(f.counts().expired,0);
  f.advance(2_800_000);assert.equal(f.counts().expired,1);
});
