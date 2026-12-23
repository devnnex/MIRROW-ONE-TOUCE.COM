import express from "express";
import { rateLimit } from "express-rate-limit";
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { store } from "./store.js";
import { settings, checkout, validEvent, transaction, reconcile, Problem } from "./wompi.js";
import { integrations } from "./integrations.js";

export function createApp(env = process.env, request = fetch) {
  const site = new URL(env.APP_ORIGIN || "http://127.0.0.1:48731");
  const origin = site.origin;
  const local = ["127.0.0.1", "localhost"].includes(site.hostname);
  const secure = site.protocol === "https:";
  const gateway = settings(env);
  const preview = local && !gateway.enabled && gateway.mode === "test" && env.LOCAL_PREVIEW !== "0";
  if ((!local && !secure) || (gateway.mode === "prod" && !secure) ||
      site.pathname !== "/" || site.username || site.password) {
    throw Error("El dominio público debe usar HTTPS, sin rutas ni credenciales.");
  }
  const environment = preview ? "preview" : gateway.mode;
  const dataDir = env.DATA_DIR || ".data";
  if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = store(dataDir === ":memory:" ? dataDir : resolve(dataDir, "mirrow.sqlite"), origin, environment);
  const pack = integrations(origin, db.publicKey, environment, local && dataDir !== ":memory:");
  const apk = resolve("Mirrow-Android.apk");
  const androidReady = existsSync(apk) && existsSync(apk + ".json") &&
    readFileSync(apk + ".json", "utf8") === JSON.stringify({origin, environment, publicKey:db.publicKey});
  const cookie = secure ? "__Host-mirrow" : "mirrow";
  const flags = "; Path=/; HttpOnly; SameSite=Lax" + (secure ? "; Secure" : "");
  const app = express();
  const widgetPolicy = gateway.enabled
    ? " https://checkout.wompi.co/widget.js; style-src 'self' 'unsafe-inline'; frame-src https://checkout.wompi.co"
    : "";
  app.disable("x-powered-by");
  if (env.TRUST_PROXY === "1") app.set("trust proxy", 1);
  app.use((req, res, next) => {
    if (req.headers.host !== site.host) return res.sendStatus(421);
    res.set({
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'" + widgetPolicy + "; worker-src 'self' blob:; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self' https://checkout.wompi.co",
      "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      "Permissions-Policy": "camera=(), microphone=(), geolocation=(), display-capture=(self)",
      "Cache-Control": "no-store"
    });
    next();
  });
  const limit = (requests, minutes) => rateLimit({
    limit: requests, windowMs: minutes * 60000, standardHeaders: "draft-7", legacyHeaders: false,
    message: { error: "Demasiados intentos. Vuelve a intentarlo en unos minutos." }
  });
  app.use("/api", express.json({ limit: "48kb" }));
  app.post("/api/wompi/events", async (req, res) => {
    if (!validEvent(gateway, req.body)) throw new Problem(401, "Firma inválida.");
    if (req.body.event === "transaction.updated") {
      const tx = await transaction(gateway, req.body.data?.transaction?.id, request);
      try { db.apply(tx); } catch (err) {
        // Un comercio puede compartir el endpoint con otras referencias.
        if (err.status !== 404) throw err;
      }
    }
    res.sendStatus(200);
  });
  app.use("/api", (req, res, next) => {
    if (req.method !== "GET" && (req.get("Origin") !== origin || !req.is("application/json"))) {
      return res.status(403).json({ error: "Solicitud de otro origen." });
    }
    const token = req.headers.cookie?.split(/;\s*/).find(v => v.startsWith(cookie + "="))?.slice(cookie.length + 1);
    req.token = token;
    req.account = db.account(token);
    next();
  });
  function user(req) {
    if (!req.account) throw new Problem(401, "Inicia sesión para continuar.");
    return req.account.id;
  }
  app.get("/api/me", (req, res) => {
    res.json({
      email: req.account?.email ?? null,
      ...(req.account ? db.membership(req.account.id) : {until:0, plus:false, plan:null}),
      payments: gateway.enabled ? gateway.mode : null, preview, androidReady
    });
  });
  app.post(["/api/register", "/api/login"], limit(10, 10), async (req, res) => {
    const { token, sessionAge } = await db.authenticate(req.path.split("/").pop(), req.body ?? {});
    db.logout(req.token);
    res.setHeader("Set-Cookie", cookie + "=" + token + flags + "; Max-Age=" + sessionAge);
    res.json({ ok: true });
  });
  app.post("/api/logout", (req, res) => {
    db.logout(req.token);
    res.setHeader("Set-Cookie", cookie + "=" + flags + "; Max-Age=0");
    res.json({ ok: true });
  });
  app.post("/api/license", limit(45, 5), (req, res) => {
    const until = preview ? Date.now() + 86400000 : db.membership(user(req)).until;
    if (until <= Date.now()) throw new Problem(403, "Activa un plan para usar el detector.");
    res.json({ ticket: db.ticket(until, req.body?.platform === "android" ? "android" : "web"), until });
  });
  app.post("/api/checkout", limit(12, 5), (req, res) => {
    if (!gateway.enabled) throw new Problem(503, "Los pagos con Wompi todavía no están habilitados.");
    const order = db.order(user(req), req.body?.plan);
    res.json(checkout(gateway, order, origin));
  });
  app.post("/api/payment", limit(90, 5), async (req, res) => {
    const owner = user(req);
    if (req.body?.reference != null) {
      return res.json(await reconcile(gateway, db, owner, req.body.reference, request));
    }
    const tx = await transaction(gateway, req.body?.id, request);
    res.json(db.apply(tx, owner));
  });
  app.post("/api/payment/seen", (req, res) => {
    db.acknowledge(user(req), req.body?.reference);
    res.json({ok:true});
  });

  app.get("/mirrow.zip", (req, res) => res.attachment("mirrow.zip").send(pack.archive));
  if (androidReady) app.get("/mirrow-android.apk", (req, res) => res.download(apk));
  app.get("/mirrow.user.js", (req, res) => res.type("js").send(pack.mobile));
  app.get(["/", "/app", "/pago"], (req, res) => res.sendFile(resolve("dist/site/index.html")));
  app.use(express.static("dist/site", { index: false, redirect: false, maxAge: 0, cacheControl: false }));
  app.use((req, res) => res.status(404).json({ error: "No encontramos esta página." }));
  app.use((err, req, res, next) => {
    const known = err instanceof Problem;
    if (!known && !err.status) console.error("Error de servidor", err.code || err.name);
    res.status(known ? err.status : err.status || 500).json({ error: known ? err.message : "No se pudo procesar la solicitud." });
  });
  return { app, origin, db, preview };
}
