import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { unzipSync } from "fflate";
import release from "../android/release.json" with { type: "json" };

const output = "dist/pages/";
const html = await readFile(output + "index.html", "utf8");
const css = await readFile(output + "main.css", "utf8");
const js = await readFile(output + "main.js", "utf8");
const ui = await readFile("web/ui.js", "utf8");

test("Pages publica únicamente la portada y el instalador", async () => {
  assert.deepEqual((await readdir(output)).sort(), [
    "android.svg", "dm.woff2", "escucha-sm.webp", "escucha.webp", "font-license.txt",
    "icon-180.png", "index.html", "main.css", "main.js", "mark.svg", "mirrow-android.apk"
  ]);
  assert.match(html, /id="try"/);
  assert.match(html, /id="plan-list"/);
  assert.equal(release.environment,"test");
  assert.equal(new URL(release.site).protocol,"https:");
  assert.ok(html.includes('id="sign-in" href="'+release.site+'/acceso"'));
  assert.doesNotMatch(html, /<!-- (app|pages|end) -->|id="(dashboard|payment|project)"|rel="manifest"|{{apkSize}}/);
  assert.doesNotMatch(js, /\/api\/|checkout\.wompi\.co|serviceWorker|github\.com\/devnnex/i);
});

test("El enlace descarga directamente la beta firmada y conserva el nombre del APK", async () => {
  const anchor = html.match(/<a id="android-download"[^>]*>/)?.[0];
  assert.ok(anchor);
  assert.match(anchor, /href="\.\/mirrow-android\.apk"/);
  assert.match(anchor, /download="Mirrow-Android\.apk"/);
  assert.doesNotMatch(anchor, /target=/);
  const apk = await readFile(output + "mirrow-android.apk");
  assert.equal(apk.length, release.bytes);
  if (release.bytes<1_000_000) assert.ok(html.includes("APK de "+Math.ceil(release.bytes/1_000)+" KB"));
  assert.equal(createHash("sha256").update(apk).digest("hex"), release.sha256);
});

test("El APK firmado contiene el reproductor, el control externo limitado y no incluye capturas", async () => {
  const entries=unzipSync(await readFile(output+"mirrow-android.apk"));
  assert.ok(entries["assets/player.js"]);
  // AAPT almacena los nombres del manifiesto binario en UTF-8 o UTF-16LE.
  // Esta comprobación del archivo distribuido complementa PackageManager en Android.
  const manifest=Buffer.from(entries["AndroidManifest.xml"]).toString("latin1").replaceAll("\0","");
  assert.deepEqual(manifest.match(/android\.permission\.[A-Z0-9_]+/g),
    ["android.permission.BIND_ACCESSIBILITY_SERVICE","android.permission.INTERNET","android.permission.MODIFY_AUDIO_SETTINGS"]);
  assert.ok(manifest.includes("co.mirrow.app.PlayerActivity"));
  assert.ok(manifest.includes("co.mirrow.app.DetectorService"));
  assert.ok(manifest.includes("android.accessibilityservice.AccessibilityService"));
  assert.doesNotMatch(manifest,/ScreenSession|ExternalActivity/);
  const code=Object.keys(entries).filter(name=>/^classes\d*\.dex$/.test(name))
    .map(name=>Buffer.from(entries[name]).toString("latin1")).join("\n");
  assert.ok(/Lco\/mirrow\/app\/DetectorService;/.test(code));
  assert.ok(!/Lco\/mirrow\/app\/(ScreenSession|ExternalActivity);|Lcom\/google\/mlkit\//.test(code));
  assert.ok(code.includes(release.site) && code.includes(release.publicKey));
  assert.ok(!/(?:prv_(?:test|prod)_|(?:test|prod)_(?:events|integrity)_)[A-Za-z0-9]{12,}/.test(code));
});

test("La guía de la portada acompaña la activación del APK", () => {
  assert.match(js, /Activar Mirrow/);
  assert.match(js, /Android 9 o posterior/);
  assert.match(js, /Solo en Mirrow/);
  assert.match(js, /Continuar en la app/);
  assert.match(js, /Android solicita Accesibilidad una sola vez/);
  assert.match(js, /toma capturas/);
  assert.match(js, /recupera tu volumen/);
  assert.match(js, /Play Protect puede mostrar un aviso/);
  assert.doesNotMatch(js, /Configurar accesibilidad|Continuar con correo|Usar la app externa|lectura visual es opcional/);
});

test("La guía de iPhone usa el reproductor de Mirrow con Expo Go", () => {
  assert.match(ui,/dentro de Mirrow/);
  assert.match(ui,/Expo Go/);
  assert.match(ui,/botones físicos del iPhone/);
  assert.match(ui,/no permite cambiar el nivel del reproductor/);
  assert.match(ui,/misma cuenta gratuita de Expo/);
  assert.match(js,/apps\.apple\.com\/co\/app\/expo-go\/id982107779/);
  assert.doesNotMatch(ui,/En iPhone.*Safari.*Userscripts/);
});

test("Los recursos y los enlaces internos funcionan en una subcarpeta", async () => {
  const base = new URL("https://example.org/MIRROW-ONE-TOUCE.COM/");
  const files = new Set(await readdir(output));
  const paths = Array.from(html.matchAll(/(?:src|href)="([^"]+)"/g), m => m[1]);
  for (const [, set] of html.matchAll(/srcset="([^"]+)"/g)) {
    for (const item of set.split(",")) paths.push(item.trim().split(/\s+/)[0]);
  }
  for (const [, path] of css.matchAll(/url\(['"]?([^)'"]+)/g)) paths.push(path);
  for (const path of paths) {
    if (path === release.site + "/acceso") continue;
    const url = new URL(path, base);
    assert.ok(url.href.startsWith(base.href), path);
    const file = url.pathname.slice(base.pathname.length) || "index.html";
    assert.ok(files.has(file), path);
    if (url.hash) assert.ok(html.includes(`id="${url.hash.slice(1)}"`), path);
  }
});
