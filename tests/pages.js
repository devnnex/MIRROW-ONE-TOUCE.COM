import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const output = "dist/pages/";
const html = await readFile(output + "index.html", "utf8");
const css = await readFile(output + "main.css", "utf8");
const js = await readFile(output + "main.js", "utf8");

test("Pages publica únicamente los archivos de la demo", async () => {
  assert.deepEqual((await readdir(output)).sort(), [
    "android.svg", "dm.woff2", "escucha-sm.webp", "escucha.webp", "font-license.txt",
    "icon-180.png", "index.html", "main.css", "main.js", "mark.svg"
  ]);
  assert.match(html, /id="try"/);
  assert.match(html, /id="plan-list"/);
  assert.doesNotMatch(html, /<!-- (app|pages|end) -->|id="(dashboard|payment|android-download)"|rel="manifest"/);
  assert.doesNotMatch(js, /\/api\/|checkout\.wompi\.co|serviceWorker|mirrow-android\.apk/);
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
    if (path.startsWith("https://github.com/")) continue;
    const url = new URL(path, base);
    assert.ok(url.href.startsWith(base.href), path);
    const file = url.pathname.slice(base.pathname.length) || "index.html";
    assert.ok(files.has(file), path);
    if (url.hash) assert.ok(html.includes(`id="${url.hash.slice(1)}"`), path);
  }
});
