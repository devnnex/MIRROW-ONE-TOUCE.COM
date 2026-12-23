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
    version: "1.0.0",
    description: "Pulsa el botón Saltar cuando aparece en el reproductor de YouTube.",
    permissions: ["storage"],
    content_scripts: [{ matches: [...hosts, site.protocol + "//" + site.hostname + "/*"], js: ["mirrow.js"], run_at: "document_start" }],
    icons: { 128: "icon.png" },
    background: { service_worker: "open.js" },
    action: { default_title: "Abrir Mirrow" }
  };
  const files = {
    "manifest.json": strToU8(JSON.stringify(extension, null, 2)),
    "mirrow.js": strToU8(code),
    "open.js": strToU8("chrome.action.onClicked.addListener(() => chrome.tabs.create({url:" + JSON.stringify(origin + "/app") + "}));"),
    "icon.png": new Uint8Array(readFileSync("dist/icon-128.png"))
  };
  if (local) {
    mkdirSync("extension", { recursive: true });
    for (const [name, value] of Object.entries(files)) writeFileSync("extension/" + name, value);
  }
  const mobile = [
    "// ==UserScript==", "// @name        Mirrow", "// @namespace   " + origin,
    "// @version     1.0.0", "// @description Detecta Saltar en YouTube web.",
    ...[...hosts, site.protocol + "//" + site.hostname + "/*"].map(match => "// @match       " + match),
    "// @run-at      document-end", "// @noframes", "// @inject-into content",
    "// @grant       GM.getValue", "// @grant       GM.setValue", "// ==/UserScript==",
    "(() => {", code, "})();", ""
  ].join("\n");
  return { archive: Buffer.from(zipSync(files)), mobile };
}
