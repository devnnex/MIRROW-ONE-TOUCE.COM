import { chromium, webkit, firefox } from "playwright";
import { strict as assert } from "node:assert";
import { resolve } from "node:path";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { createApp } from "../server/app.js";

const origin = "http://127.0.0.1:48742";
const { app, db } = createApp({ DATA_DIR: ":memory:", APP_ORIGIN: origin, LOCAL_PREVIEW: "1" });
const server = app.listen(48742, "127.0.0.1");
const folder = resolve("test-output/extension");
mkdirSync(folder, {recursive:true});
const zip = await (await fetch(origin + "/mirrow.zip")).arrayBuffer();
for (const [file, data] of Object.entries(unzipSync(new Uint8Array(zip)))) writeFileSync(resolve(folder,file),data);
const fixture = `<!doctype html><meta name="viewport" content="width=device-width"><title>MirrowTestPlayer</title>
<style>body{margin:0}video{width:100%;height:100%}#movie_player{position:relative;height:300px;background:#112}
#skip{position:absolute;bottom:40px;right:42px;padding:9px 15px;font:22px Arial;color:white;background:#333;border:0}
#overlay{z-index:5;position:absolute;inset:0;background:black}</style>
<div id="movie_player"><video muted playsinline></video><button id="skip" class="ytp-skip-ad-button" disabled>Saltar</button><div hidden id="overlay"></div></div>
<button id="other">Saltar</button><span>Saltar</span>
<script>
window.hits=0;window.errors=0;
const video=document.querySelector("video");
if(location.hostname.startsWith('www.')) {
  const surface=document.createElement('canvas');
  const c=surface.getContext('2d');
  c.fillStyle='#123';
  setInterval(()=>c.fillRect(0,0,300,150),120);
  video.srcObject=surface.captureStream(6);
  Object.defineProperty(window,'playing',{set:play=>play?video.play():video.pause()});
}else{
  window.playing=false;
  Object.defineProperty(video,'readyState',{get:()=>4});
  Object.defineProperty(video,'paused',{get:()=>!window.playing});
}
document.querySelector("#skip").onclick=()=>window.hits++;
document.querySelector("#other").onclick=()=>window.errors++;
</script>`;

async function player(ctx, subdomain) {
  const yt=await ctx.newPage();
  await yt.route("https://"+ subdomain + ".youtube.com/**",route=>route.fulfill({contentType:"text/html",body:fixture}));
  await yt.goto("https://"+ subdomain + ".youtube.com/watch?v=mirrow");
  return yt;
}

async function connected(panel) {
  await panel.goto(origin+"/app");
  await panel.waitForFunction(()=>document.querySelector("#connect-info").textContent.includes("Conectado"),null,{timeout:9000});
  await panel.click("#power");
  await panel.waitForSelector('#power[aria-pressed=true]',{timeout:5000});
}

async function exercise(page) {
  await page.evaluate(()=>{playing=true});
  await page.waitForTimeout(550);
  assert.equal(await page.evaluate(()=>hits),0);
  await page.evaluate(()=>{skip.disabled=false;playing=false});
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(()=>hits),0);
  await page.evaluate(()=>{skip.textContent="Saltar en 5";playing=true});
  await page.waitForTimeout(900);
  assert.equal(await page.evaluate(()=>hits),0);
  await page.evaluate(()=>{skip.textContent="Saltar";overlay.hidden=false});
  await page.waitForTimeout(420);
  assert.equal(await page.evaluate(()=>hits),0);
  await page.evaluate(()=>overlay.hidden=true);
  await page.waitForFunction(()=>hits===1,null,{timeout:5300});
  await page.evaluate(()=>{skip.classList.add("x");skip.textContent="Saltar anuncio"});
  await page.waitForTimeout(1200);
  assert.equal(await page.evaluate(()=>hits),1);
  await page.evaluate(()=>skip.hidden=true);
  await page.waitForTimeout(800);
  await page.evaluate(()=>skip.hidden=false);
  await page.waitForFunction(()=>hits===2,null,{timeout:5000});
  assert.equal(await page.evaluate(()=>errors),0);
}

async function audioExercise(page,script) {
  const timer=script ? setInterval(()=>page.evaluate(script).catch(()=>{}),120) : null;
  const level=expected=>page.waitForFunction(n=>Math.abs(document.querySelector("video").volume-n)<0.00001,
    expected,{timeout:4500});
  try {
    await page.bringToFront();
    await page.evaluate(()=>{
      skip.hidden=true;
      video.muted=false;
      video.volume=0.8;
      playing=true;
    });
    await page.waitForTimeout(600);
    await level(0.8);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.add("ad-showing"));
    await level(0.16);
    await page.evaluate(()=>{
      skip.hidden=false;
      skip.textContent="Skip ad in 3";
      skip.setAttribute("aria-label","Skip ad");
      skip.disabled=false;
    });
    await page.waitForTimeout(470);
    assert.equal(await page.evaluate(()=>hits),0);
    await page.evaluate(()=>{skip.textContent="Skip ad"});
    await page.waitForFunction(()=>hits===1,null,{timeout:4000});
    await page.waitForTimeout(400);
    await level(0.16);
    await page.evaluate(()=>{skip.hidden=true});
    await page.waitForTimeout(420);
    await level(0.16);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.remove("ad-showing"));
    await level(0.8);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.add("ad-interrupting"));
    await level(0.16);
    await page.evaluate(()=>{video.volume=0.55});
    await page.waitForTimeout(450);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.remove("ad-interrupting"));
    await page.waitForTimeout(500);
    await level(0.55);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.add("ad-showing"));
    await level(0.11);
    await page.evaluate(()=>{playing=false});
    await level(0.55);
    await page.evaluate(()=>{playing=true});
    await level(0.11);
    await page.evaluate(()=>document.querySelector("#movie_player").classList.remove("ad-showing"));
    await level(0.55);
    assert.equal(await page.evaluate(()=>hits),1);
    assert.equal(await page.evaluate(()=>video.muted),false);
    console.log("OK · "+(script?"APK":"Extensión")+" · Skip ad, volumen, clic ignorado, pausa, cambio manual y anuncio sin botón");
  } finally { if (timer) clearInterval(timer); }
}

async function visual(panel, yt) {
  await yt.evaluate(()=>{
    skip.hidden=true;
    skip.innerHTML='<canvas id="raster" width="115" height="34"></canvas>';
    const c=raster.getContext("2d");
    c.fillStyle="white";c.font="bold 26px Arial";c.fillText("Saltar",18,26);
  });
  await panel.bringToFront();
  await panel.click("#share");
  await panel.waitForFunction(()=>document.querySelector("#scan-status").textContent.includes("Buscando"),null,{timeout:15000}).catch(async err=>{
    console.log("Lector", await panel.locator("#scan-status").textContent(),await panel.locator(".toast").textContent());
    throw err;
  });
  await yt.evaluate(()=>skip.hidden=false);
  await yt.waitForFunction(()=>hits===3,null,{timeout:8500});
  await panel.waitForTimeout(1100);
  assert.equal(await yt.evaluate(()=>hits),3);
  await yt.evaluate(()=>{
    skip.hidden=true;
    const c=raster.getContext("2d");
    c.clearRect(0,0,115,34);
    c.fillText("Skip ad",8,26);
  });
  await yt.waitForTimeout(850);
  await yt.evaluate(()=>skip.hidden=false);
  await yt.waitForFunction(()=>hits===4,null,{timeout:8500});
  await panel.screenshot({path:"test-output/lector.png", fullPage:true});
  await panel.click("#share");
  assert.equal(await panel.evaluate(()=>document.querySelector("#capture").srcObject),null);
  console.log("OK · Pestaña compartida, OCR de Saltar y Skip ad sobre canvas, clic único y fin de la captura");
}

async function popupAndConfirmedSkip(ctx,yt) {
  const popup=await ctx.newPage();
  await popup.goto("chrome://extensions/");
  const id=await popup.locator("extensions-item").filter({hasText:"Mirrow"}).first().getAttribute("id");
  assert.ok(id);
  await popup.setViewportSize({width:342,height:420});
  await popup.goto("chrome-extension://"+id+"/popup.html");
  await popup.waitForSelector("body.on");
  assert.equal(await popup.evaluate(()=>chrome.runtime.getManifest().action.default_popup),"popup.html");
  await popup.evaluate(()=>chrome.storage.local.set({stats:{count:57,last:Date.now()}}));
  assert.equal(await popup.locator("#count").textContent(),"0");
  const pages=ctx.pages().length;
  const original=yt.url();
  await popup.click("#toggle");
  await popup.waitForSelector('#toggle[aria-pressed=false]:enabled');
  await yt.evaluate(()=>{skip.hidden=true;});
  await popup.click("#toggle");
  await popup.waitForSelector("body.on");
  await yt.bringToFront();
  await yt.waitForTimeout(420);
  await yt.evaluate(()=>{
    const root=document.querySelector("#movie_player");
    root.className="html5-video-player ad-showing";
    skip.className="ytp-skip-ad-button ytp-ad-component--clickable";
    skip.innerHTML='<span class="ytp-skip-ad-button__text">Saltar</span><svg width="20" height="16" aria-hidden="true"><path fill="white" d="M2 2L16 8L2 14Z"/></svg>';
    skip.hidden=false;
    skip.onclick=()=>{window.hits++;};
  });
  await yt.waitForFunction(()=>hits===5,null,{timeout:2000});
  await yt.waitForTimeout(700);
  assert.equal(await yt.evaluate(()=>hits),5);
  assert.equal(await popup.locator("#count").textContent(),"0");
  await yt.evaluate(()=>{skip.hidden=true;});
  await yt.waitForTimeout(600);
  assert.equal(await popup.locator("#count").textContent(),"0");
  await yt.evaluate(()=>{
    skip.onclick=()=>{
      window.hits++;
      skip.hidden=true;
      document.querySelector("#movie_player").classList.remove("ad-showing");
    };
    skip.hidden=false;
  });
  await yt.waitForFunction(()=>hits===6,null,{timeout:2000});
  await popup.bringToFront();
  await popup.waitForFunction(()=>document.querySelector("#count").textContent==="1",null,{timeout:4500});
  assert.equal(ctx.pages().length,pages);
  assert.equal(yt.url(),original);
  assert.equal(await popup.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
  await popup.locator("body").screenshot({path:"test-output/popup.png"});
  await popup.close();
  console.log("OK · Panel emergente, pausa, reactivación y un salto confirmado frente a intentos ignorados");
}

async function desktop() {
  const ctx=await chromium.launchPersistentContext("", {
    executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(),
    headless:true, viewport:{width:1366,height:800},
    args:["--disable-extensions-except="+folder,"--load-extension="+folder,
      "--auto-select-tab-capture-source-by-title=MirrowTestPlayer"]
  });
  try {
    const page=await ctx.newPage();
    const errors=[];
    page.on("pageerror",err=>{errors.push(err.message);console.log(err.message)});
    page.on("console",m=>{if(m.type()==="error"&&m.text().includes("Error"))console.log(m.text().slice(0,150))});
    await page.goto(origin);
    await page.evaluate(()=>navigator.serviceWorker.ready);
    await page.screenshot({path:"test-output/inicio.png",fullPage:true});
    await page.click("#try");
    await page.waitForSelector("#demo-result:not([hidden])",{timeout:7000});
    await page.click("[data-plan=anual]");
    await page.waitForSelector("dialog[open]");
    assert.match(await page.locator("dialog").innerText(),/180.000/);
    await page.keyboard.press("Escape");
    console.log("OK · Demo, plan anual y service worker");
    await connected(page);
    await page.screenshot({path:"test-output/panel.png",fullPage:true});
    const yt=await player(ctx,"www");
    await exercise(yt);
    console.log("OK · Extensión Chromium, reproducción, botón tapado, cuenta atrás y reaparición");
    await visual(page,yt);
    await popupAndConfirmedSkip(ctx,yt);
    const audio=await player(ctx,"www");
    await audioExercise(audio);
    await audio.evaluate(()=>document.querySelector("#movie_player").classList.add("ad-showing"));
    await audio.waitForFunction(()=>Math.abs(video.volume-0.11)<0.00001,null,{timeout:4500});
    await page.click("#power");
    await audio.waitForFunction(()=>Math.abs(video.volume-0.55)<0.00001,null,{timeout:4500});
    await audio.close();
    await yt.evaluate(()=>{skip.innerText="Saltar";skip.hidden=true});
    await page.waitForTimeout(800);
    await yt.evaluate(()=>skip.hidden=false);
    await page.waitForTimeout(800);
    assert.equal(await yt.evaluate(()=>hits),6);
    await ctx.setOffline(true);
    await page.goto(origin);
    assert.equal(await page.locator("#try").isVisible(), true);
    await ctx.setOffline(false);
    assert.deepEqual(errors,[]);
    console.log("OK · Pausa del detector y shell sin conexión");
  } finally {await ctx.close()}
}

async function mobile(engine, name, executablePath) {
  const browser = await engine.launch({executablePath});
  const store = new Map();
  const ctx = await browser.newContext({viewport:{width:390,height:844},hasTouch:true,
    userAgent:name==="iphone"?"Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1":
      "Mozilla/5.0 (Android 14; Mobile; rv:132.0) Gecko/132.0 Firefox/132.0"});
  try {
    const code=await (await fetch(origin+"/mirrow.user.js")).text();
    await ctx.exposeBinding("getSaved",(_,key)=>store.get(key)??null);
    await ctx.exposeBinding("setSaved",(_,key,value)=>{store.set(key,value)});
    await ctx.addInitScript({content:"window.GM={getValue:getSaved,setValue:setSaved};document.addEventListener('DOMContentLoaded',()=>{\n"+code+"\n})"});
    const page=await ctx.newPage();
    page.on("pageerror",e=>console.log(name,e.message));
    await page.goto(origin);
    for(const width of [320,390,430,768]){
      await page.setViewportSize({width,height:844});
      await page.waitForSelector("#try");
      await page.waitForTimeout(200);
      assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true);
      if(width===390) await page.screenshot({path:"test-output/"+name+".png",fullPage:true});
    }
    await page.setViewportSize({width:390,height:844});
    await page.click("#menu");
    await page.getByRole("navigation").getByRole("link", { name:"Planes", exact:true }).click();
    await page.waitForURL(origin+"/#planes");
    await page.waitForSelector("#plan-list button");
    await connected(page);
    assert.equal(await page.locator("#scan-row").isVisible(),false);
    await page.screenshot({path:"test-output/panel-"+name+".png",fullPage:true});
    const yt=await player(ctx,"m");
    await exercise(yt);
    console.log("OK · "+name+" emulado, ancho 320–768, menú y script con almacenamiento GM simulado");
  } finally {await browser.close()}
}
async function androidPlayer() {
  await import("../scripts/android-player.js");
  const script=readFileSync("android/app/build/generated/mirrow/player.js","utf8");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
  try {
    const ctx=await browser.newContext({viewport:{width:360,height:780},isMobile:true,hasTouch:true});
    const page=await player(ctx,"m");
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const timer=setInterval(()=>page.evaluate(script).catch(e=>errors.push(e.message)),300);
    try { await exercise(page); } finally { clearInterval(timer); }
    await page.evaluate(()=>{skip.hidden=true});
    await page.evaluate(script);
    await page.waitForTimeout(400);
    await page.evaluate(()=>{
      skip.textContent="Omitir anuncio";skip.hidden=false;
      document.querySelector("#movie_player").className="ad-showing";
    });
    const idle={skipped:false,reduced:false};
    assert.deepEqual(await page.evaluate(script),idle);
    assert.deepEqual(await page.evaluate(script),idle);
    assert.equal(await page.evaluate(()=>hits),3);
    await page.evaluate(()=>{skip.hidden=true;document.querySelector("#movie_player").className=""});
    assert.deepEqual(await page.evaluate(script),{skipped:true,reduced:false});
    assert.deepEqual(await page.evaluate(script),idle);
    await page.route("https://example.org/**",route=>route.fulfill({contentType:"text/html",body:fixture}));
    await page.goto("https://example.org/");
    await page.evaluate(()=>{playing=true;skip.disabled=false;});
    assert.deepEqual(await page.evaluate(script),idle);
    assert.equal(await page.evaluate(()=>hits),0);
    assert.deepEqual(errors,[]);
    const audio=await player(ctx,"m");
    await audioExercise(audio,script);
    await audio.close();
    // El mismo detector reduce el volumen, espera al botón habilitado,
    // confirma el salto y restaura el nivel sin otro toque de la persona.
    const auto=await player(ctx,"m");
    await auto.evaluate(()=>{
      video.muted=false; video.volume=0.65; playing=true;
      movie_player.className="ad-showing";
      skip.textContent="Saltar";
      skip.onclick=()=>{
        hits++;
        skip.hidden=true;
        movie_player.className="";
      };
    });
    const reduced={skipped:false,reduced:true};
    assert.deepEqual(await auto.evaluate(script),reduced);
    assert.equal(await auto.evaluate(()=>video.volume),0.13);
    assert.equal(await auto.evaluate(()=>hits),0);
    await auto.evaluate(()=>skip.disabled=false);
    assert.deepEqual(await auto.evaluate(script),reduced);
    assert.deepEqual(await auto.evaluate(script),{skipped:true,reduced:false});
    assert.deepEqual(await auto.evaluate(script),idle);
    assert.equal(await auto.evaluate(()=>hits),1);
    assert.equal(await auto.evaluate(()=>video.volume),0.65);
    await auto.evaluate(()=>movie_player.className="ad-showing");
    assert.deepEqual(await auto.evaluate(script),reduced);
    await auto.evaluate(()=>window[Symbol.for("co.mirrow.skip")].release());
    assert.equal(await auto.evaluate(()=>video.volume),0.65);
    await auto.close();
    console.log("OK · Reproductor Android/iPhone, salto, volumen compatible, pausa, reaparición y origen externo");
  } finally {await browser.close()}
}
try {
  const target=process.argv[2];
  if(!target||target==="player") await androidPlayer();
  if(!target||target==="desktop") await desktop();
  if(!target||target==="iphone") await mobile(webkit, "iphone", process.env.WEBKIT_PATH);
  if(!target||target==="android") await mobile(firefox, "android", process.env.FIREFOX_PATH);
}finally{server.close();db.close()}
