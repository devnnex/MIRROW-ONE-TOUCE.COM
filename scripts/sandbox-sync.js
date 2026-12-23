import { createPrivateKey, randomUUID, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { reconcile, settings } from "../server/wompi.js";
import release from "../android/release.json" with {type:"json"};

const origin = release.site;
const config = settings(process.env);
if (config.mode !== "test" || !config.enabled || release.environment !== "test" ||
    !origin?.startsWith("https://") || new URL(origin).origin !== origin) throw Error("Solo para sandbox HTTPS.");
const key = createPrivateKey(readFileSync(".data/sandbox-sync.pem"));
const monitor = process.argv.includes("--watch");
async function sync(transaction) {
  const payload=JSON.stringify({origin,time:Date.now(),id:randomUUID(),transaction});
  const signature=sign(null,Buffer.from(payload),key).toString("base64url");
  const response=await fetch(origin+"/api/sandbox/reconcile",{
    method:"POST",redirect:"error",headers:{"Content-Type":"application/json"},
    body:JSON.stringify({payload,signature}),signal:AbortSignal.timeout(20000)
  });
  if (!response.ok) throw Error("Conciliación HTTP "+response.status);
  return response.json();
}
async function check() {
  const {references}=await sync();
  for (const reference of references) {
    if (!/^MR-[a-f0-9]{30}$/.test(reference)) continue;
    await reconcile(config, {
      findOrder:()=>({status:"PENDING",reference}),
      async apply({reference,id,amount_in_cents,currency,status,finalized_at}) {
        if (status==="PENDING") return;
        const result = await sync({reference,id,amount_in_cents,currency,status,finalized_at});
        console.log("Confirmación de sandbox",result.status);
      }
    },null,reference);
  }
  return references.length;
}
do {
  try {
    const count=await check();
    if (!monitor) { console.log("Órdenes de prueba revisadas",count); break; }
    await sleep(count ? 10000 : 30000);
  } catch(error) {
    if (!monitor) throw error;
    console.error("No se pudo sincronizar el sandbox. Reintentando en un minuto.");
    await sleep(60000);
  }
} while (monitor);
