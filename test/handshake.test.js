const path=require('path').join(__dirname,'..','lib','cjs')+'/';
const {WebSocketServer}=require('ws');
const D=require(path+'Defaults');
const C=require(path+'Utils/crypto');
const {proto}=require('../lib/WAProto/index.cjs');
const WB=require(path+'WABinary');
const crypto=require('crypto');
const root=C.Curve.generateKeyPair();
D.WA_CERT_DETAILS.PUBLIC_KEY=root.public;
const SERIAL=D.WA_CERT_DETAILS.SERIAL;
const inter=C.Curve.generateKeyPair();
const interDetails=proto.CertChain.NoiseCertificate.Details.encode({serial:SERIAL+1,issuerSerial:SERIAL,key:inter.public,notBefore:0,notAfter:0}).finish();
const staticKp=C.Curve.generateKeyPair();
const leafDetails=proto.CertChain.NoiseCertificate.Details.encode({serial:SERIAL+2,issuerSerial:SERIAL+1,key:staticKp.public,notBefore:0,notAfter:0}).finish();
const chain=proto.CertChain.encode({intermediate:{details:interDetails,signature:C.Curve.sign(root.private,interDetails)},leaf:{details:leafDetails,signature:C.Curve.sign(inter.private,leafDetails)}}).finish();
const iv=(n)=>{const b=Buffer.alloc(12);b.writeUInt32BE(n,8);return b};
const frame=(b)=>Buffer.concat([Buffer.from([(b.length>>16)&255,(b.length>>8)&255,b.length&255]),b]);
function run(log){return new Promise((resolve,reject)=>{
const wss=new WebSocketServer({port:0});
const port=wss.address().port;
wss.on('connection',ws=>{
 let stage=0,buf=Buffer.alloc(0),hash=Buffer.from(D.NOISE_MODE),salt=hash,key=hash,ctr=0,serverEph,tr=null,rc=0,wc=0;
 const auth=d=>{hash=C.sha256(Buffer.concat([hash,d]))};
 const enc=p=>{const r=C.aesEncryptGCM(p,key,iv(ctr++),hash);auth(r);return r};
 const dec=p=>{const r=C.aesDecryptGCM(p,key,iv(ctr++),hash);auth(p);return r};
 const mix=d=>{const k=C.hkdf(d,64,{salt,info:''});salt=k.subarray(0,32);key=k.subarray(32);ctr=0};
 ws.on('message',async data=>{
  buf=Buffer.concat([buf,data]);
  if(stage===0){
   const hdr=D.NOISE_WA_HEADER.length; if(buf.length<hdr+3)return;
   const body=buf.subarray(hdr);const len=(body[0]<<16)|(body[1]<<8)|body[2];if(body.length<len+3)return;
   const hello=proto.HandshakeMessage.decode(body.subarray(3,3+len));buf=Buffer.alloc(0);
   auth(D.NOISE_WA_HEADER);auth(hello.clientHello.ephemeral);
   serverEph=C.Curve.generateKeyPair();auth(serverEph.public);
   mix(C.Curve.sharedKey(serverEph.private,hello.clientHello.ephemeral));
   const st=enc(staticKp.public);
   mix(C.Curve.sharedKey(staticKp.private,hello.clientHello.ephemeral));
   const pl=enc(chain);
   ws.send(frame(proto.HandshakeMessage.encode({serverHello:{ephemeral:serverEph.public,static:st,payload:pl}}).finish()));
   stage=1;log('serverHello sent');return;
  }
  while(buf.length>=3){
   const len=(buf[0]<<16)|(buf[1]<<8)|buf[2];if(buf.length<len+3)return;
   const body=buf.subarray(3,3+len);buf=buf.subarray(3+len);
   if(stage===1){
    const fin=proto.HandshakeMessage.decode(body).clientFinish;
    const cpub=dec(fin.static);mix(C.Curve.sharedKey(serverEph.private,cpub));
    const payload=proto.ClientPayload.decode(dec(fin.payload));
    log('clientFinish ok; payload registration='+!!payload.devicePairingData+' login='+!!payload.username);
    const k=C.hkdf(Buffer.alloc(0),64,{salt,info:''});
    tr={r:k.subarray(0,32),w:k.subarray(32)};stage=2;
    const send=n=>{const e=C.aesEncryptGCM(WB.encodeBinaryNode(n),tr.w,iv(wc++),Buffer.alloc(0));ws.send(frame(e))};
    send({tag:'success',attrs:{}});continue;
   }
   const plain=C.aesDecryptGCM(body,tr.r,iv(rc++),Buffer.alloc(0));
   const node=await WB.decodeBinaryNode(plain);
   log('node '+node.tag+' '+JSON.stringify(node.attrs));
   if(node.tag==='iq'&&node.content?.[0]?.tag==='link_code_companion_reg'){log('PAIRING_REQUEST_RECEIVED');resolve({port,wss});}
  }
 });
});

const {initAuthCreds}=require(path+'Utils/auth-utils');
const creds=initAuthCreds();
const auth={creds,keys:{get:async()=>({}),set:async()=>{}}};
const sock=require('..').default({auth,waWebSocketUrl:'ws://127.0.0.1:'+port,logger:require('pino')({level:'silent'}),printQRInTerminal:false,browser:['Ubuntu','Chrome','20.0.04']});
sock.ev.on('connection.update',u=>log('conn '+JSON.stringify({c:u.connection,e:u.lastDisconnect?.error?.message})));
setTimeout(async()=>{try{const code=await sock.pairingCodeRequest('628976386328','12345678');log('code='+code)}catch(e){log('pairing err '+e.message+'\n'+e.stack.split('\n').slice(0,4).join('\n'))}},1500);
setTimeout(()=>reject(new Error('timeout')),20000);
});}
run(()=>{}).then(()=>{console.log('✓ handshake (noise XX + registration + pairing request via mock WA server)');process.exit(0)}).catch(e=>{console.error('HANDSHAKE TEST FAILED:',e.message);process.exit(1)});
