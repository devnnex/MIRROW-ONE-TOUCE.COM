import express from "express";
import { rateLimit } from "express-rate-limit";
import { mkdirSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { store } from "./store.js";
import { settings, checkout, validEvent, transaction, reconcile, Problem } from "./wompi.js";
import { integrations } from "./integrations.js";
import { sandboxSync } from "./sandbox.js";
import release from "../android/release.json" with {type:"json"};

export function createApp(env = process.env, request = fetch) {
  const site = new URL(env.APP_ORIGIN || (env.RAILWAY_PUBLIC_DOMAIN ? "https://" + env.RAILWAY_PUBLIC_DOMAIN : "http://127.0.0.1:48731"));
  const origin = site.origin;
  const local = ["127.0.0.1", "localhost"].includes(site.hostname);
  const secure = site.protocol === "https:";
  const gateway = settings(env);
  const preview = local && !gateway.enabled && gateway.mode === "test" && env.LOCAL_PREVIEW === "1";
  if ((!local && !secure) || (gateway.mode === "prod" && !secure) ||
      site.pathname !== "/" || site.username || site.password) {
    throw Error("El dominio público debe usar HTTPS, sin rutas ni credenciales.");
  }
  const environment = preview ? "preview" : gateway.mode;
  const dataDir = env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || ".data";
  if (env.RAILWAY_ENVIRONMENT_ID && (!secure || !env.RAILWAY_VOLUME_MOUNT_PATH || dataDir !== env.RAILWAY_VOLUME_MOUNT_PATH || !gateway.enabled)) {
    throw Error("Configura el dominio HTTPS, el volumen persistente y las credenciales de Wompi en Railway.");
  }
  if (dataDir !== ":memory:") mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const db = store(dataDir === ":memory:" ? dataDir : resolve(dataDir, "mirrow.sqlite"), origin, environment);
  const pack = integrations(origin, db.publicKey, environment, local && dataDir !== ":memory:");
  const apk = resolve("Mirrow-Android.apk");
  const published = release.site === origin && release.environment === environment && release.publicKey === db.publicKey;
  const androidReady = published || (existsSync(apk) && existsSync(apk + ".json") &&
    readFileSync(apk + ".json", "utf8") === JSON.stringify({origin, environment, publicKey:db.publicKey}));
  const cookie = secure ? "__Host-mirrow" : "mirrow";
  const flags = "; Path=/; HttpOnly; SameSite=Lax" + (secure ? "; Secure" : "");
  const app = express();
  const widgetPolicy = gateway.enabled
    ? " https://checkout.wompi.co/widget.js; style-src 'self' 'unsafe-inline'; frame-src https://checkout.wompi.co"
    : "";
  app.disable("x-powered-by");
  if (env.TRUST_PROXY === "1" || env.RAILWAY_ENVIRONMENT_ID) app.set("trust proxy", 1);
  app.get("/health", (req,res) => res.json({ok:true}));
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
  sandboxSync(app,gateway,db,env.SANDBOX_SYNC_PUBLIC_KEY,origin,limit(60,1));
  const accountLimit = limit(10,10);
  // El inicio nativo comparte el límite de intentos con la web. Solo emite
  // una sesión de consulta del plan, sin cookie ni permisos de compra.
  app.post("/api/android/login", accountLimit, async (req,res) => {
    if (!req.is("application/json")) throw new Problem(415, "Formato de acceso inválido.");
    const {token} = await db.authenticate("login", req.body ?? {}, "android");
    res.json({token, ...db.androidStatus(token)});
  });
  // En el flujo web de compra se conserva el canje desde la app.
  // El canje requiere el secreto generado en ese teléfono y un código de un solo uso.
  const bearer = req => /^Bearer ([\w-]{43})$/.exec(req.get("Authorization"))?.[1];
  app.post("/api/ios/login", accountLimit, async (req,res) => {
    if (!req.is("application/json")) throw new Problem(415, "Formato de acceso inválido.");
    const {token}=await db.authenticate("login", req.body ?? {}, "ios");
    res.json({token,...db.iosStatus(token)});
  });
  app.get("/api/ios/status", limit(120,5), (req,res) => res.json(db.iosStatus(bearer(req))));
  app.post("/api/ios/logout", limit(15,5), (req,res) => {
    db.logoutIos(bearer(req));
    res.json({ok:true});
  });
  app.post("/api/android/exchange", limit(20,5), (req,res) => {
    const token = db.exchangeAndroid(req.body?.code, req.body?.verifier);
    res.json({token, ...db.androidStatus(token)});
  });
  app.get("/api/android/status", limit(120,5), (req,res) => res.json(db.androidStatus(bearer(req))));
  app.post("/api/android/logout", limit(15,5), (req,res) => {
    db.logoutAndroid(bearer(req));
    res.json({ok:true});
  });
  app.post("/api/wompi/events", async (req, res) => {
    if (!validEvent(gateway, req.body)) throw new Problem(401, "Firma inválida.");
    if (req.body.event === "transaction.updated") {
      const event = req.body.data?.transaction;
      if (typeof event?.id !== "string" || !/^[\w-]{1,120}$/.test(event.id)) throw new Problem(400, "Transacción inválida.");
      let tx;
      try { tx = await transaction(gateway, event.id, request); } catch (err) {
        // El evento ya tiene la firma de Wompi. Solo el sandbox admite la
        // notificación firmada cuando la consulta adicional no está disponible.
        if (gateway.mode!=="test" || err.status!==502) throw err;
        tx = {...event,finalized_at:undefined};
      }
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
  app.get("/api/android/config", (req,res) => res.json({origin,environment,publicKey:db.publicKey}));
  app.post(["/api/register", "/api/login"], accountLimit, async (req, res) => {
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
  app.post("/api/android/authorize", limit(20,5), (req,res) => {
    res.json({code:db.authorizeAndroid(user(req),req.body?.challenge)});
  });
  app.post("/api/license", limit(45, 5), (req, res) => {
    const android = req.body?.platform === "android";
    const until = preview && !android ? Date.now() + 86400000 : db.membership(user(req)).until;
    if (until <= Date.now()) throw new Problem(403, "Activa un plan para usar el detector.");
    if (android) throw new Problem(410, "Actualiza la app de Mirrow e inicia sesión con tu correo.");
    res.json({ ticket: db.ticket(until), until });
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
    let tx;
    try { tx = await transaction(gateway, req.body?.id, request); } catch(err) {
      const known = db.byTransaction(owner,req.body?.id);
      if (err.status===502 && gateway.mode==="test" && known && known.status!=="PENDING") return res.json(known);
      throw err;
    }
    res.json(db.apply(tx, owner));
  });
  app.post("/api/payment/seen", (req, res) => {
    db.acknowledge(user(req), req.body?.reference);
    res.json({ok:true});
  });

  app.get("/mirrow.zip", (req, res) => res.attachment("mirrow.zip").send(pack.archive));
  if (published) app.get("/mirrow-android.apk", (req,res) => res.redirect("https://devnnex.github.io/MIRROW-ONE-TOUCE.COM/mirrow-android.apk"));
  else if (androidReady) app.get("/mirrow-android.apk", (req, res) => res.download(apk));
  app.get("/mirrow.user.js", (req, res) => res.type("js").send(pack.mobile));
  app.get(["/", "/app", "/pago", "/acceso"], (req, res) => res.sendFile(resolve("dist/site/index.html")));
  app.use(express.static("dist/site", { index: false, redirect: false, maxAge: 0, cacheControl: false }));
  app.use((req, res) => res.status(404).json({ error: "No encontramos esta página." }));
  app.use((err, req, res, next) => {
    const known = err instanceof Problem;
    if (!known && !err.status) console.error("Error de servidor", err.code || err.name);
    res.status(known ? err.status : err.status || 500).json({ error: known ? err.message : "No se pudo procesar la solicitud." });
  });
  return { app, origin, db, preview };
}
