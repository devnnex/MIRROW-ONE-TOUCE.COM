import { createApp } from "../server/app.js";
import { writeFileSync } from "node:fs";
const site = process.argv[2];
let config;
if (site) {
  if (!site.startsWith("https://") || new URL(site).origin !== site) throw Error("Se requiere un origen HTTPS.");
  const response = await fetch(site + "/api/android/config", {redirect:"error",signal:AbortSignal.timeout(30000)});
  if (!response.ok) throw Error("No se pudo consultar la configuración de Android.");
  config = await response.json();
  if (config.origin !== site || !["test","prod"].includes(config.environment) ||
      !/^[A-Za-z0-9+/]{120,128}={0,2}$/.test(config.publicKey)) throw Error("Configuración de Android inválida.");
} else {
  const { origin, db, preview } = createApp();
  config = {origin,environment:preview ? "preview" : (process.env.WOMPI_ENV || "test"),publicKey:db.publicKey};
  db.close();
}
writeFileSync("android/activation.properties", "SITE=" + config.origin + "\nENVIRONMENT=" + config.environment + "\nPUBLIC_KEY=" + config.publicKey + "\n");
