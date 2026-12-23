import { DatabaseSync } from "node:sqlite";
import { randomBytes, scrypt, timingSafeEqual, generateKeyPairSync, sign, createHash } from "node:crypto";
import { promisify } from "node:util";
import { Problem, sha256 } from "./wompi.js";
import { plans, addMonths } from "../shared/plans.js";

const derive = promisify(scrypt);
const random = () => randomBytes(32).toString("base64url");
const sessionAge = 30 * 24 * 3600;
const scryptOptions = { N: 2 ** 17, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };

export function store(path, origin, environment) {
  const sql = new DatabaseSync(path);
  sql.exec(`
    PRAGMA journal_mode=WAL;
    PRAGMA foreign_keys=ON;
    PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS accounts(
      id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, salt TEXT NOT NULL, hash BLOB NOT NULL);
    CREATE TABLE IF NOT EXISTS sessions(
      hash TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS orders(
      reference TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), environment TEXT NOT NULL,
      amount INTEGER NOT NULL, plan TEXT NOT NULL, months INTEGER NOT NULL, created INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'PENDING', tx TEXT, approved INTEGER, UNIQUE(environment,tx));
    CREATE INDEX IF NOT EXISTS by_user ON orders(owner,environment,approved);
    CREATE TABLE IF NOT EXISTS receipts(reference TEXT PRIMARY KEY REFERENCES orders(reference), seen INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS signing(id INTEGER PRIMARY KEY, privateKey TEXT, publicKey TEXT);
    CREATE TABLE IF NOT EXISTS android_codes(
      hash TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), environment TEXT NOT NULL,
      challenge TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS android_sessions(
      hash TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), environment TEXT NOT NULL, expires INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS ios_sessions(
      hash TEXT PRIMARY KEY, owner INTEGER NOT NULL REFERENCES accounts(id), environment TEXT NOT NULL, expires INTEGER NOT NULL);
  `);
  let key = sql.prepare("SELECT * FROM signing WHERE id=1").get();
  if (!key) {
    const pair = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
    const privateKey = pair.privateKey.export({ format: "pem", type: "pkcs8" });
    const publicKey = pair.publicKey.export({ format: "der", type: "spki" }).toString("base64");
    sql.prepare("INSERT OR IGNORE INTO signing VALUES (1,?,?)").run(privateKey, publicKey);
    key = sql.prepare("SELECT * FROM signing WHERE id=1").get();
  }

  function phoneSession(owner,platform) {
    const table=platform==="ios" ? "ios_sessions" : "android_sessions";
    const token = random();
    sql.prepare(`DELETE FROM ${table} WHERE expires<=?`).run(Date.now());
    sql.prepare(`INSERT INTO ${table} VALUES (?,?,?,?)`).run(sha256(token),owner,environment,Date.now()+sessionAge*1000);
    return token;
  }

  function membership(owner) {
    const orders = sql.prepare(`SELECT o.approved, o.months, o.plan, o.reference, r.seen FROM orders o
      LEFT JOIN receipts r ON r.reference=o.reference
      WHERE o.owner=? AND o.environment=? AND o.status='APPROVED' ORDER BY o.approved,o.rowid`).all(owner, environment);
    const until = orders.reduce((end, row) => addMonths(Math.max(end, row.approved), row.months), 0);
    const latest = orders.at(-1);
    const plus = until > Date.now();
    const pending = sql.prepare(`SELECT reference FROM orders WHERE owner=? AND environment=? AND status='PENDING'
      AND created>? ORDER BY created DESC LIMIT 1`).get(owner, environment, Math.max(Date.now()-86400000, latest?.approved ?? 0));
    return {
      until, plus, plan: latest?.plan ?? null,
      confirmation: plus && !latest.seen ? latest.reference : null,
      pending: pending?.reference ?? null
    };
  }

  return {
    close: () => sql.close(), publicKey: key.publicKey, membership,
    waitingForConfirmation() {
      return sql.prepare(`SELECT reference FROM orders WHERE environment='test' AND status='PENDING'
        AND created>? ORDER BY created DESC LIMIT 12`).all(Date.now()-86400000).map(row=>row.reference);
    },
    byTransaction(owner, id) {
      if (typeof id !== "string") return null;
      return sql.prepare(`SELECT status,plan,reference FROM orders
        WHERE owner=? AND environment=? AND tx=?`).get(owner,environment,id);
    },
    findOrder(owner, reference) {
      const order = typeof reference === "string" && sql.prepare(`SELECT status,plan,reference FROM orders
        WHERE owner=? AND environment=? AND reference=?`).get(owner,environment,reference);
      if (!order) throw new Problem(404, "No encontramos el pago en esta cuenta.");
      return order;
    },
    acknowledge(owner, reference) {
      const order = this.findOrder(owner,reference);
      if (order.status !== "APPROVED") throw new Problem(409, "El pago no está aprobado.");
      sql.prepare("INSERT OR IGNORE INTO receipts VALUES(?,?)").run(reference,Date.now());
    },
    async authenticate(action, input, platform = "web") {
      const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
      const password = input.password;
      if (email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ||
          typeof password !== "string" || password.length < 10 || password.length > 128) {
        throw new Problem(400, "Usa un correo válido y una contraseña de 10 a 128 caracteres.");
      }
      const existing = sql.prepare("SELECT * FROM accounts WHERE email=?").get(email);
      const salt = existing?.salt ?? random();
      const hash = await derive(password, salt, 64, scryptOptions);
      let owner = existing?.id;
      if (action === "register") {
        const row = sql.prepare("INSERT OR IGNORE INTO accounts(email,salt,hash) VALUES(?,?,?)").run(email, salt, hash);
        if (!row.changes) throw new Problem(409, "Este correo ya tiene cuenta. Inicia sesión.");
        owner = row.lastInsertRowid;
      } else if (!existing || !timingSafeEqual(hash, existing.hash)) {
        throw new Problem(401, "Revisa el correo y la contraseña.");
      }
      if (platform === "android" || platform === "ios") return {token:phoneSession(owner,platform)};
      const token = random();
      sql.prepare("DELETE FROM sessions WHERE expires<=?").run(Date.now());
      sql.prepare("INSERT INTO sessions VALUES (?,?,?)").run(sha256(token), owner, Date.now() + sessionAge * 1000);
      return { token, sessionAge };
    },
    account(token) {
      if (!token) return null;
      return sql.prepare(`SELECT id,email FROM sessions JOIN accounts ON id=owner
        WHERE sessions.hash=? AND expires>?`).get(sha256(token), Date.now()) ?? null;
    },
    logout(token) {
      if (token) sql.prepare("DELETE FROM sessions WHERE hash=?").run(sha256(token));
    },
    authorizeAndroid(owner, challenge) {
      if (typeof challenge !== "string" || !/^[\w-]{43}$/.test(challenge)) throw new Problem(400, "Vuelve a abrir Mirrow para continuar.");
      if (!membership(owner).plus) throw new Problem(403, "Activa tu plan antes de conectar el teléfono.");
      const code = random();
      sql.prepare("DELETE FROM android_codes WHERE expires<=?").run(Date.now());
      sql.prepare("INSERT INTO android_codes VALUES (?,?,?,?,?)").run(sha256(code),owner,environment,challenge,Date.now()+120000);
      return code;
    },
    exchangeAndroid(code, verifier) {
      if (![code, verifier].every(v => typeof v === "string" && /^[\w-]{43}$/.test(v))) {
        throw new Problem(400, "Vuelve a iniciar sesión en Mirrow.");
      }
      const challenge = createHash("sha256").update(verifier).digest("base64url");
      const row = sql.prepare(`DELETE FROM android_codes
        WHERE hash=? AND environment=? AND challenge=? AND expires>? RETURNING owner`)
        .get(sha256(code),environment,challenge,Date.now());
      if (!row) throw new Problem(401, "Este enlace ya no es válido. Inicia sesión de nuevo.");
      if (!membership(row.owner).plus) throw new Problem(403, "El plan ya no está activo.");
      return phoneSession(row.owner,"android");
    },
    iosStatus(token) {
      const row=token && sql.prepare(`SELECT owner,email,expires FROM ios_sessions JOIN accounts ON owner=accounts.id
        WHERE ios_sessions.hash=? AND environment=? AND expires>?`).get(sha256(token),environment,Date.now());
      if (!row) throw new Problem(401,"Inicia sesión en Mirrow.");
      const {plan,until,plus}=membership(row.owner);
      // El cliente iOS valida en línea. Nunca se restaura una licencia desde el almacenamiento local.
      return {email:row.email,plan,until,plus,environment,validUntil:Math.min(until,row.expires,Date.now()+300000)};
    },
    logoutIos(token) {
      if (token) sql.prepare("DELETE FROM ios_sessions WHERE hash=?").run(sha256(token));
    },
    androidStatus(token) {
      const row = token && sql.prepare(`SELECT owner,email,expires FROM android_sessions JOIN accounts ON owner=accounts.id
        WHERE android_sessions.hash=? AND environment=? AND expires>?`).get(sha256(token),environment,Date.now());
      if (!row) throw new Problem(401, "Inicia sesión en Mirrow.");
      const {plan,until,plus} = membership(row.owner);
      const validUntil = Math.min(until,row.expires,Date.now()+86400000);
      return {email:row.email,plan,until,plus,environment,
        ticket:plus ? this.ticket(validUntil,"android",sha256(token)) : null};
    },
    logoutAndroid(token) {
      if (token) sql.prepare("DELETE FROM android_sessions WHERE hash=? AND environment=?").run(sha256(token),environment);
    },
    ticket(until, platform = "web", device) {
      const data = Buffer.from(JSON.stringify({ origin, until, environment, platform, device })).toString("base64url");
      const signature = sign("sha256", Buffer.from(data), {
        key: key.privateKey, dsaEncoding: platform === "android" ? "der" : "ieee-p1363"
      }).toString("base64url");
      return data + "." + signature;
    },
    order(owner, plan) {
      if (typeof plan !== "string" || !Object.hasOwn(plans, plan)) throw new Problem(400, "Plan inválido.");
      const { pesos, months } = plans[plan];
      const reference = "MR-" + randomBytes(15).toString("hex");
      const amount = pesos * 100;
      sql.prepare(`INSERT INTO orders(reference,owner,environment,amount,plan,months,created)
        VALUES (?,?,?,?,?,?,?)`).run(reference, owner, environment, amount, plan, months, Date.now());
      return { reference, amount };
    },
    apply(tx, owner) {
      const row = sql.prepare("SELECT * FROM orders WHERE reference=? AND environment=?").get(tx.reference ?? "", environment);
      if (!row || (owner != null && row.owner !== owner)) throw new Problem(404, "No encontramos el pago en esta cuenta.");
      const prior = sql.prepare("SELECT reference FROM orders WHERE environment=? AND tx=?").get(environment,tx.id);
      if (prior && prior.reference!==row.reference) throw new Problem(409, "La transacción ya corresponde a otra orden.");
      if (tx.amount_in_cents !== row.amount || tx.currency !== "COP" || (row.tx && row.tx !== tx.id) ||
          !["PENDING", "APPROVED", "VOIDED", "DECLINED", "ERROR"].includes(tx.status)) {
        throw new Problem(409, "El pago no coincide con la orden.");
      }
      // Una sola fila por referencia. Un aviso repetido no suma tiempo y
      // una respuesta antigua de la API no puede deshacer una anulación.
      if (row.status === "PENDING" || (row.status === "APPROVED" && tx.status === "VOIDED")) {
        const finalized = Date.parse(tx.finalized_at);
        const at = Number.isFinite(finalized) ? Math.min(Date.now(), Math.max(row.created, finalized)) : Date.now();
        sql.prepare(`UPDATE orders SET status=?, tx=?, approved=?
          WHERE reference=? AND status=?`).run(tx.status, tx.id,
          tx.status === "APPROVED" ? at : null, row.reference, row.status);
      }
      return this.findOrder(row.owner, row.reference);
    }
  };
}
