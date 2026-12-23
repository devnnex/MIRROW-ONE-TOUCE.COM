import test from "node:test";
import { strict as assert } from "node:assert";
import { createPublicKey, verify, randomBytes, createHash } from "node:crypto";
import { createApp } from "../server/app.js";
import { settings, sha256, checkout } from "../server/wompi.js";
import { addMonths, plans } from "../shared/plans.js";
import { isSkipLabel, oncePerAppearance, createAdVolume } from "../shared/detector.js";

const origin = "http://127.0.0.1:48743";
const env = { APP_ORIGIN: origin, DATA_DIR: ":memory:", WOMPI_ENV: "test",
  WOMPI_PUBLIC_KEY:"pub_test_fake", WOMPI_PRIVATE_KEY:"prv_test_credential",
  WOMPI_INTEGRITY_SECRET:"test_integrity_dummy", WOMPI_EVENTS_SECRET:"test_events_dummy" };

test("Saltos de anuncios en español e inglés, sin cuenta atrás",()=>{
  for (const name of ["SALTAR","  Saltar  anuncio ","Saltar los anuncios","Saltar\u00a0publicidad","Omitir anuncio","Skip","SKIP AD","Skip ads, button","Skip advertisement"]) assert.ok(isSkipLabel(name));
  for (const name of ["Ir a Saltar","Saltar al contenido","Saltar en 3","Saltar pista","saltarina","Skip intro","Skip to next song","Skip in 5","Skip ad in 2","",null]) assert.ok(!isSkipLabel(name));
});

test("Volumen reducido una sola vez, restauración por video y control manual",()=>{
  const audio=createAdVolume();
  const media=volume=>Object.assign(new EventTarget(),{volume,muted:false});
  const first=media(0.75),second=media(0.4);
  for (let i=0;i<10;i++) audio.update(first);
  assert.ok(Math.abs(first.volume-0.15)<1e-8);
  assert.equal(audio.reduced,true);
  audio.update(second);
  assert.equal(first.volume,0.75);
  assert.ok(Math.abs(second.volume-0.08)<1e-8);
  second.volume=0.52;
  second.dispatchEvent(new Event("volumechange"));
  assert.equal(audio.reduced,false);
  audio.update(second);
  audio.update(null);
  assert.equal(second.volume,0.52);
  first.muted=true;
  audio.update(first);
  assert.equal(first.volume,0.75);
  audio.update(null);
  assert.equal(first.muted,true);
  const silent=media(0);
  audio.update(silent);
  audio.update(null);
  assert.equal(silent.volume,0);
  const fixed=Object.defineProperty(media(1),"volume",{get:()=>1,set:()=>{throw Error("fixed")}});
  audio.update(fixed);
  assert.equal(audio.reduced,false);
  audio.update(null);
});

test("Un clic hasta observar una ausencia estable",()=>{
  const attempt=oncePerAppearance();
  assert.equal(attempt(true,false,0),false);
  assert.equal(attempt(true,true,1),true);
  assert.equal(attempt(true,true,10000),false);
  attempt(false,false,11000);
  assert.equal(attempt(true,true,11050),false);
  attempt(false,false,12000);
  assert.equal(attempt(true,true,12500),true);
});

test("Precios de los planes y meses de calendario",()=>{
  assert.equal(plans.mensual.pesos,20000);
  assert.equal(plans.anual.pesos/12,15000);
  assert.equal(addMonths(Date.UTC(2028,0,31),1),Date.UTC(2028,1,29));
  assert.equal(addMonths(Date.UTC(2028,1,29),12),Date.UTC(2029,1,28));
});

test("Android requiere pago aprobado y canje de un solo uso ligado al teléfono", async t=>{
  const site="http://127.0.0.1:48751";
  const now=Date.now();
  t.mock.timers.enable({apis:["Date"],now});
  const {app,db}=createApp({...env,APP_ORIGIN:site},async()=>Response.json({}, {status:403}));
  const server=app.listen(48751,"127.0.0.1");
  t.after(()=>{server.close();db.close()});
  let cookie="";
  const call=async(path,data,status=200,token)=>{
    const headers={"Content-Type":"application/json"};
    if (token) headers.Authorization="Bearer "+token;
    else if (path!=="android/exchange") Object.assign(headers,{Cookie:cookie,Origin:site});
    const r=await fetch(site+"/api/"+path,{method:data?"POST":"GET",headers,body:data && JSON.stringify(data)});
    assert.equal(r.status,status,path);
    if(r.headers.has("set-cookie")) cookie=r.headers.get("set-cookie").split(";")[0];
    return r.headers.get("content-type").includes("application/json") ? r.json() : null;
  };
  const verifier=randomBytes(32).toString("base64url");
  const challenge=createHash("sha256").update(verifier).digest("base64url");
  await call("android/authorize",{challenge},401);
  await call("register",{email:"telefono@example.org",password:"test-android-access"});
  const credentials={email:"telefono@example.org",password:"test-android-access"};
  const beforeLogin=cookie;
  await call("android/login",{...credentials,password:"wrong-password"},401);
  const unpaid=await call("android/login",credentials);
  assert.equal(cookie,beforeLogin);
  assert.equal(unpaid.plus,false);
  assert.equal(unpaid.ticket,null);
  await call("android/logout",{},200,unpaid.token);
  await call("android/status",undefined,401,unpaid.token);
  const {widget}=await call("checkout",{plan:"mensual"});
  await call("android/authorize",{challenge},403);
  const tx={reference:widget.reference,amount_in_cents:widget.amountInCents,currency:"COP",id:"test-mobile-01",status:"APPROVED"};
  const event={event:"transaction.updated",environment:"test",data:{transaction:tx},timestamp:Math.floor(now/1000),
    signature:{properties:["transaction.id","transaction.status","transaction.amount_in_cents"]}};
  const send=async()=>{
    event.signature.checksum=sha256(tx.id+tx.status+tx.amount_in_cents+event.timestamp+env.WOMPI_EVENTS_SECRET);
    await call("wompi/events",event);
  };
  await send();
  await send();
  assert.equal((await call("payment",{id:tx.id})).status,"APPROVED");
  const direct=await call("android/login",credentials);
  const ios=await call("ios/login",credentials);
  assert.equal(ios.plus,true);
  assert.equal(ios.email,direct.email);
  assert.equal(ios.validUntil,now+300000);
  assert.equal(ios.until,direct.until);
  assert.equal(ios.ticket,undefined);
  assert.equal(db.account(ios.token),null);
  await call("ios/status",undefined,401,direct.token);
  await call("android/status",undefined,401,ios.token);
  assert.equal((await call("ios/status",undefined,200,ios.token)).plus,true);
  assert.equal(direct.plus,true);
  assert.equal(direct.email,credentials.email);
  assert.equal(direct.until,addMonths(now,1));
  assert.ok(direct.ticket);
  assert.equal(db.account(direct.token),null);
  assert.equal(cookie,beforeLogin);
  const {code}=await call("android/authorize",{challenge});
  await call("android/exchange",{code,verifier:randomBytes(32).toString("base64url")},401);
  const session=await call("android/exchange",{code,verifier});
  assert.equal(session.plus,true);
  assert.equal(session.email,"telefono@example.org");
  assert.equal(session.until,addMonths(now,1));
  const [claim,sig]=session.ticket.split(".");
  const key=createPublicKey({key:Buffer.from(db.publicKey,"base64"),format:"der",type:"spki"});
  assert.ok(verify("sha256",Buffer.from(claim),key,Buffer.from(sig,"base64url")));
  const grant=JSON.parse(Buffer.from(claim,"base64url"));
  assert.equal(grant.device,sha256(session.token));
  assert.equal(grant.until,now+86400000);
  await call("android/exchange",{code,verifier},401);
  await call("android/status",undefined,401);
  await call("android/status",undefined,401,cookie.split("=")[1]);
  assert.equal((await call("android/status",undefined,200,session.token)).plus,true);
  const later=await call("android/authorize",{challenge});
  t.mock.timers.setTime(now+120001);
  await call("android/exchange",{code:later.code,verifier},401);
  tx.status="VOIDED";
  await send();
  const revoked=await call("android/status",undefined,200,session.token);
  const iosRevoked=await call("ios/status",undefined,200,ios.token);
  assert.equal(iosRevoked.plus,false);
  assert.ok(iosRevoked.validUntil<=Date.now());
  await call("ios/logout",{},200,ios.token);
  await call("ios/status",undefined,401,ios.token);
  assert.equal((await call("android/status",undefined,200,direct.token)).ticket,null);
  assert.equal(revoked.plus,false);
  assert.equal(revoked.ticket,null);
  await call("android/logout",{},200,session.token);
  await call("android/status",undefined,401,session.token);
});

test("Wompi rechaza mezcla de ambientes y firma un checkout HTTPS",()=>{
  assert.throws(()=>settings({...env,WOMPI_ENV:"prod"}));
  assert.throws(()=>settings({...env,WOMPI_PRIVATE_KEY:""}));
  const {url}=checkout(settings(env),{amount:2000000,reference:"abc"},"https://app.example.com");
  const q=new URL(url).searchParams;
  assert.equal(q.get("redirect-url"),"https://app.example.com/pago");
  assert.equal(q.get("signature:integrity"),sha256("abc2000000COP"+env.WOMPI_INTEGRITY_SECRET));
  for (const secret of [env.WOMPI_PRIVATE_KEY,env.WOMPI_EVENTS_SECRET,env.WOMPI_INTEGRITY_SECRET]) assert.ok(!url.includes(secret));
});

test("La referencia recupera el recibo con la cuenta correcta y el vencimiento impide emitir licencias",async t=>{
  const site = "http://127.0.0.1:48747";
  const created = Date.UTC(2026,11,12,15,0);
  t.mock.timers.enable({apis:["Date"],now:created});
  let tx, visible=false, queries=0;
  const {app,db}=createApp({...env,APP_ORIGIN:site},async(url,options)=>{
    queries++;
    assert.equal(options.headers.Authorization,"Bearer "+env.WOMPI_PRIVATE_KEY);
    if(url.endsWith("?reference="+tx.reference)) return Response.json({data:visible?[tx]:[]});
    assert.ok(url.endsWith("/transactions/"+tx.id));
    return Response.json({data:tx});
  });
  const server=app.listen(48747,"127.0.0.1");
  t.after(()=>{server.close();db.close()});
  const call=async(path,cookie="",data,status=200)=>{
    const res=await fetch(site+"/api/"+path,{method:data?"POST":"GET",headers:{
      "Content-Type":"application/json",Origin:site,Cookie:cookie
    },body:data && JSON.stringify(data)});
    assert.equal(res.status,status,path);
    if(path==="register" || path==="login")return res.headers.get("set-cookie").split(";")[0];
    return res.json();
  };
  const user={email:"one@example.com",password:"testing-one-2026"};
  const cookie=await call("register","",user);
  const other=await call("register","",{...user,email:"two@example.com"});
  const {widget}=await call("checkout",cookie,{plan:"mensual"});
  const reference=widget.reference;
  tx={reference,id:"sandbox-01",amount_in_cents:widget.amountInCents,currency:"COP",status:"APPROVED",
    finalized_at:new Date(created+1000).toISOString()};
  assert.equal((await call("me",cookie)).pending,reference);
  await call("payment","",{reference},401);
  await call("payment",other,{reference},404);
  await call("payment/seen",cookie,{reference},409);
  assert.equal(queries,0);
  assert.equal((await call("payment",cookie,{reference})).status,"PENDING");
  visible=true;
  t.mock.timers.setTime(created+90000);
  assert.equal((await call("payment",cookie,{reference})).status,"APPROVED");
  const active=await call("me",cookie);
  assert.ok(active.plus);
  assert.equal(active.plan,"mensual");
  assert.equal(active.confirmation,reference);
  assert.equal(active.until,addMonths(created+1000,1));
  await call("payment",cookie,{reference});
  assert.equal(queries,3);
  await call("payment/seen",other,{reference},404);
  await call("payment/seen",cookie,{reference});
  assert.equal((await call("me",cookie)).confirmation,null);
  t.mock.timers.setTime(active.until-1);
  const renewedSession=await call("login","",user);
  assert.equal((await call("license",renewedSession,{})).until,active.until);
  t.mock.timers.setTime(active.until);
  assert.equal((await call("me",renewedSession)).plus,false);
  await call("license",renewedSession,{},403);
  await call("license",renewedSession,{platform:"android"},403);
});

test("Cuentas, firma de eventos, confirmación privada, renovación, reembolso y licencias",async t=>{
  let tx;
  const {app,db}=createApp(env,async (url,options)=>{
    assert.equal(url,"https://sandbox.wompi.co/v1/transactions/"+tx.id);
    assert.equal(options.headers.Authorization,"Bearer "+env.WOMPI_PRIVATE_KEY);
    return Response.json({data:tx});
  });
  const server=app.listen(48743,"127.0.0.1");
  t.after(()=>{server.close();db.close()});
  let cookie="";
  const post=async (route,payload={},status=200,source=origin)=>{
    const res=await fetch(origin+"/api/"+route,{method:"POST",body:JSON.stringify(payload),headers:{
      "Content-Type":"application/json",Origin:source,Cookie:cookie
    }});
    assert.equal(res.status,status,route);
    if(res.headers.get("set-cookie"))cookie=res.headers.get("set-cookie").split(";")[0];
    return res.headers.get("content-type")?.includes("json")?res.json():null;
  };
  const me=async()=> (await fetch(origin+"/api/me",{headers:{Cookie:cookie}})).json();
  const credentials={email:"user@example.com",password:"secret-for-test-account"};
  await post("checkout",{plan:"mensual"},401);
  await post("register",credentials,403,"https://other.example");
  await post("register",credentials);
  await post("license",{},403);
  await post("checkout",{plan:"constructor"},400);
  const {widget}=await post("checkout",{plan:"mensual",amount:1});
  assert.equal(widget.amountInCents,2000000);
  tx={reference:widget.reference,amount_in_cents:1,id:"abc-01",currency:"COP",status:"APPROVED"};
  await post("payment",{id:tx.id,status:"APPROVED"},409);
  assert.equal((await me()).until,0);
  tx.amount_in_cents=widget.amountInCents;
  tx.currency="USD";
  await post("payment",{id:tx.id},409);
  tx.currency="COP";
  tx.status="PENDING";
  await post("payment",{id:tx.id,status:"APPROVED"});
  assert.equal((await me()).until,0);
  const event={event:"transaction.updated",environment:"test",data:{transaction:tx},timestamp:1770000000,
    signature:{properties:["transaction.status","transaction.id","transaction.amount_in_cents"],checksum:"0".repeat(64)}};
  tx.status="APPROVED";
  await post("wompi/events",event,401);
  event.signature.checksum=sha256(tx.status+tx.id+tx.amount_in_cents+event.timestamp+env.WOMPI_EVENTS_SECRET).toUpperCase();
  await post("wompi/events",event);
  const first=(await me()).until;
  assert.ok(first>Date.now());
  await post("wompi/events",event);
  await post("payment",{id:tx.id});
  assert.equal((await me()).until,first);
  await post("license",{platform:"android"},410);
  {
    const {ticket}=await post("license",{platform:"web"});
    const [data,sig]=ticket.split(".");
    const key=createPublicKey({key:Buffer.from(db.publicKey,"base64"),format:"der",type:"spki"});
    assert.ok(verify("sha256",Buffer.from(data),{key,dsaEncoding:"ieee-p1363"},Buffer.from(sig,"base64url")));
    const grant=JSON.parse(Buffer.from(data,"base64url"));
    assert.equal(grant.until,first);
    assert.equal(grant.platform,"web");
  }
  const renewal=await post("checkout",{plan:"anual"});
  assert.equal(renewal.widget.amountInCents,18000000);
  tx={...tx,reference:renewal.widget.reference,id:"abc-02",amount_in_cents:18000000};
  await post("payment",{id:tx.id});
  assert.equal((await me()).until,addMonths(first,12));
  tx.status="VOIDED";
  await post("payment",{id:tx.id});
  tx.status="APPROVED";
  await post("payment",{id:tx.id});
  assert.equal((await me()).until,first);
  await post("logout");
  await post("license",{},401);
  await post("register",{...credentials,email:"other@example.com"});
  await post("payment",{id:tx.id},404);
  await post("logout");
  await post("login",credentials);
  assert.equal((await me()).until,first);
  for (const file of ["/.env","/.data/mirrow.sqlite","/server/app.js","/client.js","/android/activation.properties"])
    assert.equal((await fetch(origin+file)).status,404);
});
