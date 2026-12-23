import { createApp } from "./app.js";
import { execFile } from "node:child_process";

const { app, origin, db, preview } = createApp();
const open = process.argv.includes("--open") && process.platform === "win32";
function showApp() {
  execFile("explorer.exe", [origin + "/"], { windowsHide: true }, () => {});
}
const port = Number(process.env.PORT || new URL(origin).port || 48731);
const server = app.listen(port, process.env.HOST || (process.env.RAILWAY_ENVIRONMENT_ID ? "0.0.0.0" : "127.0.0.1"), () => {
  console.log("Mirrow · " + origin + (preview ? " · pruebas locales sin cobros" : ""));
  if (open) showApp();
});
server.on("error", async error => {
  db.close();
  if (open && error.code === "EADDRINUSE") {
    try {
      const existing = await fetch(origin + "/api/me", {signal: AbortSignal.timeout(1500)});
      if (existing.ok && typeof (await existing.json()).preview === "boolean") return showApp();
    } catch {}
  }
  console.error(error.code === "EADDRINUSE" ? "El puerto está ocupado. " + origin : error.message);
  process.exitCode = 1;
});
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => server.close(() => db.close()));
}
