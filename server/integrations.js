import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { zipSync, strToU8 } from "fflate";

const hosts = ["https://www.youtube.com/*", "https://m.youtube.com/*", "https://music.youtube.com/*"];

export function integrations(origin, publicKey, environment, local) {
  const site = new URL(origin);
  const config = JSON.stringify({ origin, publicKey, environment });
  const code = 'const MIRROW_CONFIG = ' + config + ';\n' + readFileSync("dist/client.js", "utf8");
  // Chromium no acepta puertos en "matches". El script comprueba el origen
  // completo antes de escuchar solicitudes. No se ejecuta en marcos internos.
  const extension = {
    manifest_version: 3,
    name: "Mirrow",
    version: "1.3.0",
    description: "Baja el volumen durante los anuncios, pulsa Saltar o Skip y reanuda YouTube con Reproducir ahora.",
    permissions: ["storage"],
    content_scripts: [{ matches: [...hosts, site.protocol + "//" + site.hostname + "/*"], js: ["mirrow.js"], run_at: "document_start" }],
    icons: { 128: "icon.png" },
    action: { default_title: "Mirrow", default_popup: "popup.html", default_icon: "icon.png" }
  };
  const files = {
    "manifest.json": strToU8(JSON.stringify(extension, null, 2)),
    "mirrow.js": strToU8(code),
    "popup.html": new Uint8Array(readFileSync("dist/popup.html")),
    "popup.css": new Uint8Array(readFileSync("dist/popup.css")),
    "popup.js": strToU8('const MIRROW_CONFIG = ' + config + ';\n' + readFileSync("dist/popup.js","utf8")),
    "icon.png": new Uint8Array(readFileSync("dist/icon-128.png"))
  };
  if (local) {
    mkdirSync("extension", { recursive: true });
    for (const [name, value] of Object.entries(files)) writeFileSync("extension/" + name, value);
  }
  const mobile = [
    "// ==UserScript==", "// @name        Mirrow", "// @namespace   " + origin,
    "// @version     1.3.0", "// @description Baja el volumen, detecta Saltar o Skip y reanuda YouTube web.",
    ...[...hosts, site.protocol + "//" + site.hostname + "/*"].map(match => "// @match       " + match),
    "// @run-at      document-end", "// @noframes", "// @inject-into content",
    "// @grant       GM.getValue", "// @grant       GM.setValue", "// ==/UserScript==",
    "(() => {", code, "})();", ""
  ].join("\n");
  return { archive: Buffer.from(zipSync(files)), mobile };
}
