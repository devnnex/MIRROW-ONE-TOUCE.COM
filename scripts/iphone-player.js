import { build } from "esbuild";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const folder=fileURLToPath(new URL("../iphone/",import.meta.url));
await mkdir(folder+"generated",{recursive:true});
const {outputFiles}=await build({
  entryPoints:[folder+"scanner.js"],platform:"browser",target:"safari16.4",format:"iife",
  bundle:true,minify:true,write:false
});
await writeFile(folder+"generated/player.js","export default "+JSON.stringify(outputFiles[0].text+";true;")+";\n");
const mark=await readFile(new URL("../assets/mark.svg",import.meta.url),"utf8");
const icon='<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024">'+
  '<rect width="1024" height="1024" fill="#f14b18"/><g fill="white" transform="translate(160,240) scale(16)">'+
  mark.match(/<path[^]*<\/svg>/)[0].replace("</svg>","")+'</g></svg>';
await sharp(Buffer.from(icon)).png().toFile(folder+"generated/icon.png");
await sharp(Buffer.from(icon)).resize(112).png().toFile(folder+"generated/mark.png");
console.log("Reproductor de iPhone preparado.");
