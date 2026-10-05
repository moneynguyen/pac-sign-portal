export interface IdleSnapshot {id:string;deadline:number}
interface IdleEnvironment {
  now:()=>number;
  schedule:(fn:()=>void,delay:number)=>number;
  cancel:(id:number)=>void;
  heartbeat:()=>Promise<IdleSnapshot|null>;
  expire:()=>void;
}
export class IdleSessionController {
  private snapshot:IdleSnapshot|null=null;
  private timer:number|undefined;
  private activityTimer:number|undefined;
  private stopped=false;
  private inFlight=false;
  private lastHeartbeat=-Infinity;
  private pendingActivity=false;
  private env:IdleEnvironment;
  constructor(env:IdleEnvironment){this.env=env;}
  update(snapshot:IdleSnapshot, allowSessionChange=false){
    if(this.stopped)return;
    if(this.snapshot && this.snapshot.id!==snapshot.id){
      if(!allowSessionChange)return;
      this.snapshot=null;this.lastHeartbeat=-Infinity;
    }
    this.snapshot={...snapshot,deadline:Math.max(this.snapshot?.deadline ?? 0,snapshot.deadline)};
    this.check();
  }
  check(){
    if(this.stopped || !this.snapshot)return;
    if(this.env.now()>=this.snapshot.deadline){this.stop();this.env.expire();return;}
    if(this.timer!==undefined)this.env.cancel(this.timer);
    this.timer=this.env.schedule(()=>this.check(),Math.min(10_000,this.snapshot.deadline-this.env.now()));
  }
  activity(){
    this.check();
    if(this.stopped || !this.snapshot)return;
    this.pendingActivity=true;
    this.sendActivity();
  }
  private sendActivity(){
    if(this.stopped || this.inFlight || !this.pendingActivity || !this.snapshot)return;
    this.check();if(this.stopped)return;
    const wait=5000-(this.env.now()-this.lastHeartbeat);
    if(wait>0 && this.snapshot.deadline-this.env.now()>wait){
      if(this.activityTimer===undefined)this.activityTimer=this.env.schedule(()=>{this.activityTimer=undefined;this.sendActivity();},wait);
      return;
    }
    this.pendingActivity=false;this.inFlight=true;this.lastHeartbeat=this.env.now();
    this.env.heartbeat().then(snapshot=>{if(snapshot)this.update(snapshot);}).catch(()=>{
      // Network errors never invent a newer deadline.
    }).finally(()=>{this.inFlight=false;if(this.pendingActivity)this.sendActivity();});
  }
  stop(){
    this.stopped=true;
    if(this.timer!==undefined)this.env.cancel(this.timer);
    if(this.activityTimer!==undefined)this.env.cancel(this.activityTimer);
  }
}
