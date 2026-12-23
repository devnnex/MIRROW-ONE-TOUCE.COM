import { readFileSync, writeFileSync, copyFileSync } from "node:fs";
const lines = readFileSync("android/activation.properties", "utf-8").trim().split("\n");
const config = Object.fromEntries(lines.map(line => {
  const pos = line.indexOf("=");
  return [line.slice(0,pos),line.slice(pos+1)];
}));
const target = "Mirrow-Android.apk";
const source = process.argv[2] || "android/app/build/outputs/apk/debug/app-debug.apk";
if (config.ENVIRONMENT === "prod" && !process.argv[2]) throw Error("Usa el APK de producción firmado.");
copyFileSync(source, target);
writeFileSync(target + ".json", JSON.stringify({
  origin: config.SITE, environment: config.ENVIRONMENT, publicKey: config.PUBLIC_KEY
}));
