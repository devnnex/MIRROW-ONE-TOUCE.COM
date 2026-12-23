import { build } from "esbuild";
import sharp from "sharp";
import { mkdir, copyFile, writeFile, readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { relative, join } from "node:path";
import release from "../android/release.json" with { type: "json" };

// Solo se sirve el APK firmado y publicado para esta versión, nunca el de depuración.
async function publishAndroid(folder) {
  const filename = "Mirrow-Android.apk";
  const matches = bytes => bytes.length === release.bytes &&
    createHash("sha256").update(bytes).digest("hex") === release.sha256;
  let apk = await readFile("dist/android/" + filename).catch(err => {
    if (err.code !== "ENOENT") throw err;
  });
  if (!apk || !matches(apk)) {
    const path = "https://github.com/devnnex/MIRROW-ONE-TOUCE.COM/releases/download/";
    const response = await fetch(path + encodeURIComponent(release.tag) + "/" + filename, {
      signal: AbortSignal.timeout(120_000)
    });
    if (!response.ok) throw Error("No se pudo obtener el APK de Mirrow. HTTP " + response.status);
    apk = Buffer.from(await response.arrayBuffer());
    if (!matches(apk)) throw Error("El APK descargado no corresponde a la versión firmada.");
  }
  await writeFile(folder + "mirrow-android.apk", apk);
}

const pages = process.argv.includes("--pages");
const output = pages ? "dist/pages/" : "dist/site/";
await mkdir(pages ? output : output + "ocr", { recursive: true });
if (pages) await publishAndroid(output);
const template = await readFile("index.html", "utf8");
const target = pages ? "pages" : "app";
const apkSize = release.bytes < 1_000_000
  ? Math.ceil(release.bytes / 1_000) + " KB"
  : (release.bytes / 1_000_000).toLocaleString("es-CO", { maximumFractionDigits: 1 }) + " MB";
const html = template.replace(/<!-- (app|pages) -->([\s\S]*?)<!-- end -->/g,
  (_, section, content) => section === target ? content : "")
  .replace("{{service}}", release.site)
  .replace("{{apkSize}}", apkSize);
await writeFile(output + "index.html", html);
const dependencies = {
  "mark.svg": "assets/mark.svg", "android.svg": "assets/android.svg", "main.css": "web/main.css",
  "dm.woff2": "node_modules/@fontsource-variable/dm-sans/files/dm-sans-latin-wght-normal.woff2",
  "font-license.txt": "node_modules/@fontsource-variable/dm-sans/LICENSE"
};
if (!pages) Object.assign(dependencies, {
  "manifest.webmanifest": "web/manifest.webmanifest",
  "ocr/worker.min.js": "node_modules/tesseract.js/dist/worker.min.js",
  "ocr/core.js": "node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js",
  "ocr/spa.traineddata.gz": "node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
  "ocr/eng.traineddata.gz": "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
  "ocr/license.txt": "node_modules/tesseract.js-core/LICENSE"
});
for (const [dest, src] of Object.entries(dependencies)) await copyFile(src, output + dest);
const common = { bundle: true, format: "iife", platform: "browser", target: "es2022", legalComments: "inline" };
await build({ ...common, entryPoints: ["web/main.js"], outfile: output + "main.js", minify: true,
  define: { "import.meta.env.PAGES": JSON.stringify(pages) } });
if (!pages) {
  await build({ ...common, entryPoints: ["integration/client.js","integration/popup.js"], outdir: "dist" });
  for (const file of ["popup.html","popup.css"]) await copyFile("integration/"+file,"dist/"+file);
}
const photo = sharp("assets/escucha.png");
await photo.clone().webp({quality:90}).toFile(output + "escucha.webp");
await photo.clone().resize({width:840}).webp({quality:86}).toFile(output + "escucha-sm.webp");
const logo = (await readFile("assets/mark.svg","utf8")).match(/<path[^]*<\/svg>/)[0].replace("</svg>","");
for (const size of pages ? [180] : [128,180,192,512,"mask"]) {
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">' +
   '<rect width="512" height="512" fill="#f14b18" rx="' + (size === "mask" ? 0 : 108) + '"/>' +
   '<g fill="white" transform="translate(80,120) scale(8)">' + logo + '</g></svg>';
  const name = size === 128 ? "dist/icon-128.png" : output + (size === "mask" ? "mask-512.png" : "icon-" + size + ".png");
  await sharp(Buffer.from(svg)).resize(size === "mask" ? 512 : size).png().toFile(name);
}

if (pages) {
  console.log("Mirrow · GitHub Pages · " + output + "index.html");
} else {
  const files = (await readdir(output, { recursive: true, withFileTypes: true })).filter(f => f.isFile() && f.name !== "sw.js")
    .map(f => "/" + relative(output, join(f.parentPath, f.name)).replaceAll("\\", "/")).sort();
  const source = await readFile("web/sw.js", "utf8");
  const hash = createHash("sha256").update(source);
  for (const file of files) hash.update(await readFile(join(output, file)));
  const version = hash.digest("hex").slice(0,16);
  await writeFile(output + "sw.js", source.replace("SW_VERSION", JSON.stringify(version)).replace("SW_FILES", JSON.stringify(files)));
  console.log("Mirrow · " + version + " · " + files.length + " recursos locales");
}
