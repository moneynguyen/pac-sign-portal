import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import net from 'node:net';
const testDbPath=path.join(process.cwd(),'data',`test-signing-access-${process.pid}.sqlite`);
process.env.DB_PATH=testDbPath;
process.env.PFX_MASTER_KEY=Buffer.alloc(32,51).toString('base64');
const [{db},service,mail,policy,templates]=await Promise.all([
  import('./src/db.js'),import('./src/services/signingAccessRequest.js'),import('./src/services/mailConfig.js'),import('./src/services/notificationPolicy.js'),import('./src/services/emailTemplates.js'),
]);
function create(id:string) {
  db.prepare(`INSERT INTO users (id,username,displayName,email,department,passwordHash,roles,createdAt) VALUES (?,?,'Nguyễn <An>','an@example.test','IT & HQ','unused','[]',?)`).run(id,id,new Date().toISOString());
}
test.before(() => {
  mail.saveMailSettings({host:'smtp.example.test',port:587,tlsMode:'starttls',username:'sender@example.test',password:'synthetic-secret',fromName:'Phú Hưng',fromEmail:'sender@example.test'});
  policy.saveNotificationPolicy({...policy.getNotificationPolicy(),recipients:['admin@example.test']});
});
test('sends configured template and recipient without enabling rights; enforces exact 24 hours across requests',async () => {
  create('cooldown-user');
  let now=Date.now(); let count=0;
  const sender=()=>({async sendMail(message:Record<string,unknown>) {
    count++; assert.deepEqual(message.to,['admin@example.test']);
    assert.match(message.subject as string,/cooldown-user/);
    assert.match(message.text as string,/an@example.test/);
    assert.match(message.html as string,/Nguyễn &lt;An&gt;/);
    assert.match(message.html as string,/IT &amp; HQ/);
    return {accepted:['admin@example.test']};
  }});
  const first=await service.requestSigningAccess('cooldown-user',sender,()=>now);
  assert.equal(first.sent,true); assert.equal(first.canRequest,false);
  assert.equal(first.nextAllowedAt,new Date(now+86_400_000).toISOString());
  now+=86_399_999;
  assert.equal((await service.requestSigningAccess('cooldown-user',sender,()=>now)).httpStatus,429);
  assert.equal(count,1);
  now++;
  assert.equal(service.getSigningAccessRequestStatus('cooldown-user',now).canRequest,true);
  assert.equal((await service.requestSigningAccess('cooldown-user',sender,()=>now)).sent,true);
  const user=db.prepare('SELECT roles,signingEnabled FROM users WHERE id=?').get('cooldown-user') as any;
  assert.equal(user.roles,'[]'); assert.equal(user.signingEnabled,0);
  assert.equal(count,2);
});
test('simultaneous sends use one lease and failed SMTP allows retry without waiting a day',async () => {
  create('race-user');
  let release!:()=>void; const pending=new Promise<void>(resolve=>release=resolve);
  let count=0; let now=Date.now();
  const sender=()=>({async sendMail(){count++;await pending;throw new Error('smtp secret');}});
  const first=service.requestSigningAccess('race-user',sender,()=>now);
  assert.equal(service.getSigningAccessRequestStatus('race-user',now).pending,true);
  assert.equal((await service.requestSigningAccess('race-user',sender,()=>now)).httpStatus,429);
  release(); const result=await first;
  assert.equal(count,1); assert.equal(result.sent,false); assert.equal(result.lastSentAt,null);
  assert.ok(!JSON.stringify(result).includes('smtp secret'));
  now+=60_000;
  assert.equal(service.getSigningAccessRequestStatus('race-user',now).canRequest,true);
});
test('enabled users cannot send and template changes apply to following requests',async () => {
  create('active-user'); db.prepare(`UPDATE users SET roles='["Signer"]',signingEnabled=1 WHERE id='active-user'`).run();
  assert.equal((await service.requestSigningAccess('active-user',()=>({async sendMail(){throw new Error('Must not send');}}))).httpStatus,409);
  create('text-user');
  templates.saveEmailTemplate('signingAccessRequest',{subject:'Request {{username}}',text:'{{username}} {{department}} {{userEmail}} {{requestedAt}}',html:'',format:'text'});
  const result=await service.requestSigningAccess('text-user',()=>({async sendMail(message:Record<string,unknown>){assert.equal(message.subject,'Request text-user');assert.ok(!message.html);return {accepted:['admin@example.test']};}}));
  assert.equal(result.sent,true);
});
test('a slow SMTP sender has a total deadline and its connection is closed',async()=>{
  const {sendEmail}=await import('./src/services/smtpTransport.js');
  let closed=false;
  const result=await sendEmail({to:['admin@example.test'],subject:'Test',text:'Test'},()=>({sendMail:()=>new Promise(()=>{}),close(){closed=true;}}),{timeoutMs:10});
  assert.equal(result.ok,false);assert.equal(result.safeCode,'SMTP_SEND_FAILED');assert.equal(closed,true);
});
test('lost lease ownership never reports success without a persisted cooldown',async()=>{
  create('lost-lease');
  let now=Date.now();let release!:()=>void;
  const pending=new Promise<void>(resolve=>release=resolve);
  const first=service.requestSigningAccess('lost-lease',()=>({async sendMail(){await pending;return {accepted:['admin@example.test']};}}),()=>now);
  now+=120_001;
  db.prepare('UPDATE signing_access_requests SET leaseToken=?,leaseUntil=? WHERE userId=?').run('new-owner',now+120_000,'lost-lease');
  release();const result=await first;
  assert.equal(result.sent,false);assert.equal(result.httpStatus,409);
  assert.equal((db.prepare('SELECT leaseToken FROM signing_access_requests WHERE userId=?').get('lost-lease') as any).leaseToken,'new-owner');
});
test('default deadline transport actually closes a stalled SMTP socket',async()=>{
  const {sendEmail}=await import('./src/services/smtpTransport.js');
  let socket:net.Socket|undefined;
  let connected!:()=>void; const connection=new Promise<void>(resolve=>connected=resolve);
  let closed!:()=>void; const closure=new Promise<void>(resolve=>closed=resolve);
  const smtp=net.createServer(client=>{socket=client;connected();client.on('close',closed);});
  await new Promise<void>(resolve=>smtp.listen(0,'127.0.0.1',resolve));
  mail.saveMailSettings({host:'127.0.0.1',port:(smtp.address() as net.AddressInfo).port,tlsMode:'starttls',username:'synthetic',password:'synthetic-secret',fromName:'Test',fromEmail:'sender@example.test'});
  try{
    const sending=sendEmail({to:['admin@example.test'],subject:'Test',text:'Test'},undefined,{timeoutMs:250});
    await connection;
    assert.equal((await sending).ok,false);
    let timer:ReturnType<typeof setTimeout>|undefined;
    try{await Promise.race([closure,new Promise<never>((_resolve,reject)=>{timer=setTimeout(()=>reject(new Error('SMTP socket was not closed')),1000);})]);}
    finally{if(timer)clearTimeout(timer);}
  }finally{socket?.destroy();await new Promise<void>(resolve=>smtp.close(()=>resolve()));}
});
test.after(()=>{db.close();for(const suffix of ['','-wal','-shm'])if(fs.existsSync(testDbPath+suffix))fs.unlinkSync(testDbPath+suffix);});
