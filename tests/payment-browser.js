// Prueba aislada del recibo sin llamadas a la pasarela ni pagos reales.
import { chromium } from "playwright";
import { strict as assert } from "node:assert";
import { randomBytes, createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { unzipSync } from "fflate";
import { createApp } from "../server/app.js";

const origin = "http://127.0.0.1:48748";
let reference;
const { app, db } = createApp({
  APP_ORIGIN:origin, DATA_DIR:":memory:", WOMPI_ENV:"test",
  WOMPI_PUBLIC_KEY:"pub_test_mock", WOMPI_PRIVATE_KEY:"prv_test_mock",
  WOMPI_INTEGRITY_SECRET:"test_integrity_mock", WOMPI_EVENTS_SECRET:"test_events_mock"
}, async url => {
  const tx = {id:"mock-id",reference,status:"APPROVED",currency:"COP",amount_in_cents:2_000_000};
  return Response.json({data: url.endsWith("?reference="+reference) ? [tx] : tx});
});
const server = app.listen(48748,"127.0.0.1");
const folder = resolve("test-output/checkout-extension");
mkdirSync(folder,{recursive:true});
const zip = await (await fetch(origin+"/mirrow.zip")).arrayBuffer();
for (const [name, data] of Object.entries(unzipSync(new Uint8Array(zip)))) writeFileSync(resolve(folder,name),data);
const ctx = await chromium.launchPersistentContext("",{
  executablePath:process.env.CHROMIUM_PATH || chromium.executablePath(), headless:true,
  args:["--disable-extensions-except="+folder,"--load-extension="+folder]
});
try {
  const page=await ctx.newPage();
  page.setDefaultTimeout(10000);
  const credentials={email:"cuenta@example.com",password:"mirrow-browser-test"};
  const register=await page.request.post(origin+"/api/register",{headers:{origin},data:credentials});
  assert.equal(register.status(),200);
  await page.route("https://checkout.wompi.co/widget.js", route=>route.fulfill({
    contentType:"application/javascript",
    body:'window.WidgetCheckout=class {open(){document.body.dataset.receipt="open"}}'
  }));
  await page.goto(origin);
  await page.click("[data-plan=mensual]");
  await page.check("#buy input");
  const checkout=page.waitForResponse(origin+"/api/checkout");
  await page.click("#buy button");
  reference=(await (await checkout).json()).widget.reference;
  await page.waitForSelector("body[data-receipt=open]");
  await page.waitForSelector("dialog[open] .receipt");
  assert.equal(await page.locator("#receipt-email").innerText(),credentials.email);
  assert.equal(new URL(page.url()).pathname,"/pago");
  await page.screenshot({path:"test-output/recibo.png"});
  const paymentURL=page.url();
  await ctx.clearCookies();
  await page.goto(paymentURL);
  await page.waitForSelector("#payment-login");
  assert.equal(await page.locator("#receipt-email").count(),0);
  await page.click("#payment-login");
  await page.fill("#auth [name=email]",credentials.email);
  await page.fill("#auth [name=password]",credentials.password);
  await page.click("#auth button");
  await page.waitForSelector("dialog[open] .receipt");
  await page.click(".receipt a.primary");
  await page.waitForSelector("#profile .plus");
  assert.equal(await page.locator("#email").innerText(),credentials.email);
  console.log("OK · Regreso sin callback, sesión cerrada, inicio de sesión y perfil Plus");

  const verifier=randomBytes(32).toString("base64url");
  const challenge=createHash("sha256").update(verifier).digest("base64url");
  const state=randomBytes(32).toString("base64url");
  await page.goto(origin+"/acceso?"+new URLSearchParams({state,challenge}));
  await page.waitForSelector("#android-continue");
  assert.equal(page.url(),origin+"/acceso");
  assert.equal(await page.locator("[data-plan]").count(),0);
  const authResponse=page.waitForResponse(origin+"/api/android/authorize");
  await page.click("#android-continue");
  const {code}=await(await authResponse).json();
  const exchange=await page.request.post(origin+"/api/android/exchange",{data:{code,verifier}});
  const device=await exchange.json();
  assert.equal(device.email,credentials.email);
  assert.ok(device.plus && device.ticket);
  await page.goto(origin+"/app?perfil=1");
  await page.click("#logout");
  await page.waitForSelector("#plus-badge[hidden]",{state:"attached"});
  await page.goto(origin+"/acceso");
  await page.click("#access-login");
  await page.fill("#auth [name=email]",credentials.email);
  await page.fill("#auth [name=password]",credentials.password);
  await page.click("#auth button");
  await page.waitForSelector("#android-continue");
  console.log("OK · Acceso con correo y plan existente desde Android, sin otro cobro");

  // Acortar el período del banco de pruebas para ejercer el vencimiento
  // con la extensión real cargada y el panel abierto.
  const membership=db.membership;
  const until=Date.now()+4600;
  db.membership=owner=>({...membership(owner),until,plus:Date.now()<until});
  await page.goto(origin+"/app");
  await page.waitForSelector("#plus-badge:visible");
  await page.click("#power");
  await page.waitForSelector('#power[aria-pressed=true]');
  await page.click("#account");
  await page.waitForSelector("#profile .plus");
  await page.waitForSelector("#profile .basic");
  assert.equal(await page.locator("#profile .basic").innerText(),"Plan vencido");
  assert.ok(await page.locator("#plus-badge").isHidden());
  await page.waitForSelector('#power[aria-pressed=false]');
  await page.keyboard.press("Escape");
  await page.click("#power");
  await page.waitForSelector("#access");
  assert.equal(await page.locator("#power").getAttribute("aria-pressed"),"false");
  console.log("OK · Vencimiento con la extensión activa y bloqueo de la reactivación");
} finally {
  await ctx.close();
  server.close();
  db.close();
}
