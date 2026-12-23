import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import release from "../android/release.json" with { type: "json" };

const output = "dist/pages/";
const html = await readFile(output + "index.html", "utf8");
const css = await readFile(output + "main.css", "utf8");
const js = await readFile(output + "main.js", "utf8");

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
  assert.equal(createHash("sha256").update(apk).digest("hex"), release.sha256);
});

test("La guía de la portada acompaña la activación del APK", () => {
  assert.match(js, /Activar Mirrow/);
  assert.match(js, /Android 9 o posterior/);
  assert.match(js, /sin compartir pantalla ni activar Accesibilidad/);
  assert.match(js, /Continuar en la app/);
  assert.match(js, /Accesibilidad/);
  assert.match(js, /Android 10/);
  assert.match(js, /Android 11 a 13/);
  assert.match(js, /Android 14/);
  assert.doesNotMatch(js, /Configurar accesibilidad|Continuar con correo/);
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
