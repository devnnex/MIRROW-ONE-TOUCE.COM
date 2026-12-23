import { createHash, timingSafeEqual } from "node:crypto";

export const sha256 = text => createHash("sha256").update(text).digest("hex");
export class Problem extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function settings(env) {
  const mode = env.WOMPI_ENV || "test";
  if (!["test", "prod"].includes(mode)) throw Error("WOMPI_ENV debe ser test o prod.");
  const keys = {
    public: env.WOMPI_PUBLIC_KEY, private: env.WOMPI_PRIVATE_KEY,
    integrity: env.WOMPI_INTEGRITY_SECRET, events: env.WOMPI_EVENTS_SECRET
  };
  const prefixes = { public: "pub_" + mode, private: "prv_" + mode, integrity: mode + "_integrity", events: mode + "_events" };
  const enabled = Object.values(keys).some(Boolean);
  if (enabled) {
    for (const [name, prefix] of Object.entries(prefixes)) {
      if (!keys[name]?.startsWith(prefix + "_") || keys[name].length <= prefix.length + 1) {
        throw Error("Falta la credencial de Wompi o el ambiente es incorrecto (" + name + ").");
      }
    }
  }
  return { enabled, mode, keys };
}

export function checkout(config, order, origin) {
  const { keys } = config;
  const amount = String(order.amount);
  const digest = sha256(order.reference + amount + "COP" + keys.integrity);
  const widget = {
    publicKey: keys.public, currency: "COP", amountInCents: order.amount,
    reference: order.reference, signature: { integrity: digest }
  };
  if (!origin.startsWith("https://")) return { widget };
  const query = new URLSearchParams({
    "public-key": keys.public, currency: "COP", "amount-in-cents": amount,
    reference: order.reference, "signature:integrity": digest,
    "redirect-url": origin + "/pago"
  });
  return { widget, url: "https://checkout.wompi.co/p/?" + query };
}

function property(data, path) {
  for (const part of path.split(".")) {
    if (!data || !Object.hasOwn(data, part)) return undefined;
    data = data[part];
  }
  if (typeof data === "string" || typeof data === "number") return data;
}

export function validEvent(config, body) {
  const props = body?.signature?.properties;
  const checksum = body?.signature?.checksum;
  if (!config.enabled || body?.environment !== config.mode ||
      !Number.isSafeInteger(body.timestamp) || !Array.isArray(props) || !props.length ||
      typeof checksum !== "string" || !/^[a-f0-9]{64}$/i.test(checksum)) return false;
  if (body.event === "transaction.updated" && !["transaction.id","transaction.status","transaction.amount_in_cents"].every(key=>props.includes(key))) return false;
  const values = [];
  for (const path of props) {
    if (typeof path !== "string" || !/^[\w.]+$/.test(path)) return false;
    const value = property(body.data, path);
    if (value === undefined) return false;
    values.push(value);
  }
  const expected = sha256(values.join("") + body.timestamp + config.keys.events);
  return timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(checksum, "hex"));
}

// El evento y la redirección son avisos. La consulta autenticada proporciona
// la referencia, el estado, la moneda y el importe que autorizan la activación.
async function transactions(config, suffix, request) {
  if (!config.enabled) throw new Problem(503, "Los pagos todavía no están habilitados.");
  const host = config.mode === "prod" ? "production" : "sandbox";
  const waiting = () => new Problem(502, "Esperamos la confirmación de Wompi. No vuelvas a pagar. Consulta el estado de nuevo en unos instantes.");
  if (config.retryAfter > Date.now()) throw waiting();
  try {
    const result = await request("https://" + host + ".wompi.co/v1/transactions" + suffix, {
      headers: { Authorization: "Bearer " + config.keys.private, Accept:"application/json", "User-Agent":"Mirrow/1.3 (Wompi integration)" },
      signal: AbortSignal.timeout(9000), redirect: "error"
    });
    if (!result.ok) {
      if (result.status === 403 && config.mode==="test") config.retryAfter = Date.now() + 300000;
      console.warn("Wompi HTTP",result.status,result.headers.get("content-type"),result.headers.get("server"),result.headers.get("x-amz-cf-id"));
      throw Error("Wompi");
    }
    const { data } = await result.json();
    return data;
  } catch (err) {
    if (err.message !== "Wompi") console.warn("Wompi request",err.name,err.cause?.code || err.cause?.name || "no response");
    throw waiting();
  }
}

export async function transaction(config, id, request = fetch) {
  if (typeof id !== "string" || !/^[\w-]{1,120}$/.test(id)) {
    throw new Problem(400, "El identificador de la transacción es inválido.");
  }
  const data = await transactions(config, "/" + id, request);
  if (data?.id !== id) throw new Problem(502, "No se pudo verificar el identificador del pago.");
  return data;
}

// La referencia pertenece a una orden local de esta cuenta. El widget puede
// seguir mostrando el comprobante aunque Wompi ya tenga el estado definitivo.
export async function reconcile(config, db, owner, reference, request = fetch) {
  const order = db.findOrder(owner, reference);
  if (order.status !== "PENDING") return order;
  const rows = await transactions(config, "?reference=" + encodeURIComponent(reference), request);
  if (!Array.isArray(rows)) throw new Problem(502, "No se pudo consultar la referencia.");
  const matches = rows.filter(row => row.reference === reference && row.id);
  const result = matches.find(row => row.status === "APPROVED") ?? matches.find(row => row.status === "PENDING") ?? matches[0];
  if (!result || result.status === "PENDING") return order;
  const verified = await transaction(config, result.id, request);
  if (verified.reference !== reference) throw new Problem(409, "La referencia del pago no coincide.");
  return db.apply(verified, owner);
}
