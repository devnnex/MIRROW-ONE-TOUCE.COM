import { createPublicKey, verify } from "node:crypto";
import { Problem } from "./wompi.js";

// Conciliación de órdenes propias en sandbox. La clave de operaciones es
// independiente de Wompi, del certificado del APK y de las sesiones de usuarios.
export function sandboxSync(app, config, db, publicKey, origin, limit) {
  if (config.mode !== "test" || !config.enabled || !publicKey) return;
  const key = createPublicKey({key:Buffer.from(publicKey,"base64"), format:"der", type:"spki"});
  if (key.asymmetricKeyType !== "ed25519") throw Error("Clave de conciliación de prueba incorrecta.");
  const seen = new Map();
  app.post("/api/sandbox/reconcile", limit, (req,res) => {
    const {payload,signature} = req.body || {};
    const now = Date.now();
    if (typeof payload!=="string" || payload.length>4096 || typeof signature!=="string" ||
        !verify(null,Buffer.from(payload),key,Buffer.from(signature,"base64url"))) throw new Problem(401,"Firma inválida.");
    const message = JSON.parse(payload);
    for (const [id,expiry] of seen) if (expiry<now) seen.delete(id);
    if (message.origin!==origin || !Number.isSafeInteger(message.time) || Math.abs(now-message.time)>60000 ||
        !message.id || seen.has(message.id)) throw new Problem(403,"Solicitud vencida.");
    seen.set(message.id,now+120000);
    const tx = message.transaction;
    if (!tx) return res.json({references:db.waitingForConfirmation()});
    if (!/^[\w-]{1,120}$/.test(tx.id) || !/^MR-[a-f0-9]{30}$/.test(tx.reference) ||
        !["APPROVED","DECLINED","ERROR","VOIDED"].includes(tx.status)) throw new Problem(400,"Datos de prueba inválidos.");
    res.json(db.apply(tx));
  });
}
