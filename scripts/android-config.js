import { createApp } from "../server/app.js";
import { writeFileSync } from "node:fs";
const { origin, db, preview } = createApp();
const env = preview ? "preview" : (process.env.WOMPI_ENV || "test");
writeFileSync("android/activation.properties", "SITE=" + origin + "\nENVIRONMENT=" + env + "\nPUBLIC_KEY=" + db.publicKey + "\n");
db.close();
