import { IdleSessionController, type IdleSnapshot } from './idleSessionController';

let current:IdleSnapshot|null=null;
let generation=0;
const UPDATE_EVENT='pac-session-update';
export const SESSION_EXPIRED_EVENT='pac-session-expired';
const STORAGE_KEY='pac-session-idle';
const REPLACED_EVENT='pac-session-replaced';
function storedSnapshot():IdleSnapshot|null{
  try{
    const value=JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as IdleSnapshot|null;
    return value && typeof value.id==='string' && Number.isFinite(value.deadline) ? value : null;
  }catch{return null;}
}

function publish(snapshot:IdleSnapshot){
  if(current?.id!==snapshot.id)generation++;
  if(current?.id===snapshot.id && current.deadline>snapshot.deadline)snapshot=current;
  current=snapshot;
  window.dispatchEvent(new CustomEvent(UPDATE_EVENT,{detail:snapshot}));
  try{localStorage.setItem(STORAGE_KEY,JSON.stringify(snapshot));}catch{/* Storage may be unavailable. */}
}
export function clearIdleSession(){current=null;generation++;}
export async function sessionFetch(input:RequestInfo|URL,init?:RequestInit):Promise<Response>{
  const requestedGeneration=generation;
  const requestedSharedId=storedSnapshot()?.id;
  const response=await globalThis.fetch(input,init);
  // A response from before login/logout/token rotation cannot expire a newer session.
  if(requestedGeneration!==generation)throw new Error('Phiên đăng nhập đã thay đổi. Vui lòng thực hiện lại thao tác.');
  const shared=storedSnapshot();
  if(shared && shared.id!==requestedSharedId){
    clearIdleSession();window.dispatchEvent(new Event(REPLACED_EVENT));window.location.reload();
    throw new Error('Phiên đăng nhập đã thay đổi ở tab khác.');
  }
  const id=response.headers.get('X-Session-Id');
  let deadline=Number(response.headers.get('X-Session-Idle-Expires-At'));
  if(shared?.id===id && Number.isFinite(deadline) && deadline>0)deadline=Math.max(deadline,shared.deadline);
  if(response.ok && id && Number.isFinite(deadline) && deadline>0)publish({id,deadline});
  const path=String(input).split('?')[0];
  if(response.status===401 && !/\/auth\/(login|mfa\/verify|logout)$/.test(path)){
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }
  return response;
}
export function startIdleSessionMonitor(heartbeat:()=>Promise<void>,onExpired:()=>void):()=>void {
  const reconcileStorage=()=>{
    try{
      const raw=localStorage.getItem(STORAGE_KEY);
      if(!raw || !current)return;
      const snapshot=JSON.parse(raw) as IdleSnapshot;
      if(typeof snapshot.id!=='string' || !Number.isFinite(snapshot.deadline))return;
      if(snapshot.id!==current.id){
        // Cookies are shared: another tab changed login. Restore its actual user too.
        clearIdleSession();controller.stop();window.location.reload();return;
      }
      if(snapshot.deadline>current.deadline){current=snapshot;controller.update(snapshot);}
    }catch{/* Storage may be unavailable. */}
  };
  const controller=new IdleSessionController({now:Date.now,
    schedule:(fn,delay)=>window.setTimeout(()=>{reconcileStorage();fn();},delay),cancel:id=>window.clearTimeout(id),
    heartbeat:async()=>{await heartbeat();return current;},expire:onExpired,
  });
  if(current)controller.update(current);
  const update=(event:Event)=>controller.update((event as CustomEvent<IdleSnapshot>).detail,true);
  const activity=(event:Event)=>{if(event.isTrusted){reconcileStorage();controller.activity();}};
  const check=()=>{reconcileStorage();controller.check();};
  const storage=(event:StorageEvent)=>{
    if(event.key!==STORAGE_KEY || !event.newValue)return;
    reconcileStorage();
  };
  const events=['pointerdown','pointermove','keydown','wheel','touchstart'];
  events.forEach(name=>window.addEventListener(name,activity,{passive:true}));
  window.addEventListener(UPDATE_EVENT,update);
  const replaced=()=>controller.stop();
  window.addEventListener(REPLACED_EVENT,replaced);
  window.addEventListener('storage',storage);
  window.addEventListener('focus',check);
  document.addEventListener('visibilitychange',check);
  return ()=>{
    controller.stop();events.forEach(name=>window.removeEventListener(name,activity));
    window.removeEventListener(UPDATE_EVENT,update);window.removeEventListener('storage',storage);
    window.removeEventListener(REPLACED_EVENT,replaced);
    window.removeEventListener('focus',check);document.removeEventListener('visibilitychange',check);
  };
}
