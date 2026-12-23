import { plans, pesos } from "../shared/plans.js";
import { $, api, modal, dialog, icons, date, toast, bridge } from "./ui.js";

export function auth(done, action = "login") {
  const signup = action === "register";
  modal(signup ? "Crea tu cuenta" : "Inicia sesión", `
    <p>${signup ? "Usa la misma cuenta para activar tu plan en tus dispositivos." : "Entra con el correo de tu cuenta de Mirrow."}</p>
    <form id="auth">
      <label>Correo electrónico<input name="email" type="email" autocomplete="email" maxlength="254" required></label>
      <label>Contraseña<input name="password" type="password" autocomplete="${signup ? "new" : "current"}-password" minlength="10" maxlength="128" placeholder="Mínimo 10 caracteres" required></label>
      <div class="error" role="alert"></div>
      <button type="submit" class="btn primary">${signup ? "Crear cuenta" : "Ingresar"}</button>
    </form>
    <button class="link" id="switch">${signup ? "Ya tengo una cuenta" : "Crear una cuenta"}</button>`);
  $("#switch").onclick = () => auth(done, signup ? "login" : "register");
  $("#auth").onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector("button");
    submit.disabled = true;
    try {
      await api(action, Object.fromEntries(new FormData(form)));
      if (!form.isConnected) return;
      dialog.close();
      await done();
    } catch (err) {
      if (dialog.open && form.isConnected) form.querySelector(".error").textContent = err.message;
      else toast(err.message);
    } finally { submit.disabled = false; }
  };
}

export function account(me, refresh) {
  if (!me.email) return auth(refresh);
  const plus = isPlus(me);
  modal("Mi perfil", `
    <section id="profile">
      <span class="${plus ? 'plus' : 'basic'}">${plus ? "Miembro Plus" : me.until ? "Plan vencido" : "Sin plan activo"}</span>
      <p id="email"></p>
      ${me.until ? '<p>Plan ' + me.plan + ' · ' + (plus ? 'Vence' : 'Venció') + ' el <strong>' + date(me.until) + '</strong></p>' : ""}
      ${plus ? '<p>El detector está incluido en tu plan. Puedes activarlo desde el panel.</p>' :
        '<p>Necesitas un plan activo para usar el detector.</p>'}
    </section>
    <a class="btn primary" href="/#planes">${me.until ? "Renovar plan" : "Ver planes"}</a>
    <button class="btn light" id="logout">Cerrar sesión</button>`);
  $("#email").textContent = me.email;
  $("#logout").onclick = async () => {
    try {
      await bridge("stop").catch(() => {});
      await api("logout", {});
      sessionStorage.removeItem("checkout");
      dialog.close();
      await refresh();
    } catch (err) { toast(err.message); }
  };
}

export const isPlus = me => Boolean(me.plus && me.until > Date.now());

function confirmation(me, reference) {
  if (!isPlus(me) || dialog.open) return;
  modal("¡Pago aprobado!", `
    <div class="receipt">
      <div class="receipt-check"><i data-lucide="check"></i></div>
      <span class="plus">Miembro Plus</span>
      <p>Cuenta con Mirrow Plus <strong id="receipt-email"></strong></p>
      <div class="receipt-details">
        <p>Plan <strong>${plans[me.plan].title}</strong></p>
        <p>Vencimiento <strong>${date(me.until)}</strong></p>
      </div>
      ${me.payments === "test" ? '<p class="test-note">Pago de prueba · Sin cargo real</p>' : ""}
      <a class="btn primary" href="/app?perfil=1">Ver mi perfil <i data-lucide="arrow-right"></i></a>
      <a class="btn light" href="/app">Ir al detector</a>
    </div>`);
  $("#receipt-email").textContent = me.email;
  api("payment/seen", { reference }).catch(() => {});
}

let monitor;
function watchCheckout(reference, started = Date.now()) {
  monitor?.cancel();
  const current = {
    cancel() {
      clearTimeout(current.timer);
      if (monitor === current) monitor = null;
    },
    finish(id) {
      if (monitor !== current) return;
      current.cancel();
      sessionStorage.removeItem("checkout");
      const params = new URLSearchParams(id ? {id} : {referencia:reference});
      location.replace("/pago?" + params);
    }
  };
  monitor = current;
  sessionStorage.setItem("checkout", JSON.stringify({reference, started}));
  async function poll() {
    if (monitor !== current) return;
    if (Date.now()-started > 3600000) {
      sessionStorage.removeItem("checkout");
      return current.cancel();
    }
    try {
      const result = await api("payment", {reference});
      if (result.status !== "PENDING") return current.finish();
    } catch (err) {
      if (err.status === 401 || err.status === 404) return current.finish();
    }
    if (monitor !== current) return;
    // Mantener abierto el recibo no debe bloquear la confirmación.
    const delay = Date.now()-started < 10*60000 ? 6500 : 30000;
    current.timer = setTimeout(poll, delay);
  }
  current.timer = setTimeout(poll, 4500);
  return current;
}

// Recupera compras interrumpidas por una recarga o un retorno tardío.
export function resumePayment(me) {
  if (monitor || dialog.open) return;
  let saved;
  try { saved = JSON.parse(sessionStorage.getItem("checkout")); } catch {}
  if (saved && Date.now()-saved.started < 3600000) {
    if (!me.email) {
      location.replace("/pago?referencia=" + encodeURIComponent(saved.reference));
      return;
    }
    if (saved.reference === me.pending) {
      watchCheckout(saved.reference, saved.started);
      return;
    }
    sessionStorage.removeItem("checkout");
  }
  if (me.confirmation) return confirmation(me, me.confirmation);
  if (me.pending) {
    api("payment", {reference:me.pending}).then(result => {
      if (result.status === "APPROVED" && !dialog.open && !monitor) {
        location.replace("/pago?referencia=" + encodeURIComponent(result.reference));
      }
    }).catch(() => {});
  }
}

async function openWidget(config, fallback) {
  if (!window.WidgetCheckout) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://checkout.wompi.co/widget.js";
      script.onload = resolve;
      script.onerror = () => reject(Error("Wompi no está disponible. Vuelve a intentarlo más tarde."));
      document.head.appendChild(script);
    }).catch(err => {
      if (!fallback || !dialog.open) throw err;
      location.assign(fallback);
    });
  }
  if (!dialog.open || !window.WidgetCheckout) return;
  const widget = new window.WidgetCheckout(config);
  dialog.close();
  const watch = watchCheckout(config.reference);
  widget.open(result => {
    if (monitor !== watch) return;
    if (result?.transaction?.id) return watch.finish(result.transaction.id);
    watch.cancel();
    sessionStorage.removeItem("checkout");
    toast("Se cerró Wompi. Si ya pagaste, revisa tu perfil antes de volver a pagar.");
  });
}

async function checkout(id) {
  let me;
  try { me = await api("me"); } catch (err) { toast(err.message); return; }
  const plan = plans[id];
  const available = Boolean(me.payments);
  modal("Plan " + id, `
    <p class="price"><strong>${pesos(plan.pesos)}</strong> COP</p>
    <p>Un pago por ${plan.months === 1 ? "un mes" : "doce meses"}. Sin cobros automáticos.</p>
    <p>Necesitas el complemento para el navegador. En Android también puedes probar la app beta con Accesibilidad. En iPhone solo funciona con YouTube web en Safari.</p>
    ${available ? `<p id="owner"></p>
      ${me.payments === "test" ? '<p class="notice">Entorno de pruebas de Wompi. No se cobrará dinero real.</p>' : ""}
      <form id="buy">
        <label><input type="checkbox" required> Comprobé que mi navegador es compatible.</label>
        <div role="alert" class="error"></div>
        <button type="submit" class="btn primary">${me.email ? "Pagar con Wompi" : "Continuar con mi cuenta"}<i data-lucide="arrow-up-right"></i></button>
      </form>` : `<p class="notice">Los pagos con Wompi aún no están habilitados. Puedes probar la demo sin hacer una compra.</p>
      <a class="btn primary" href="/?demo=1">Probar demo</a>`}
    <a href="#compatibilidad" class="btn light" id="check-devices">Ver compatibilidad</a>`);
  $("#check-devices").onclick = () => dialog.close();
  if (!available) return;
  if (me.email) $("#owner").textContent = "Cuenta · " + me.email;
  $("#buy").onsubmit = async event => {
    event.preventDefault();
    if (!me.email) return auth(() => checkout(id), "register");
    const form = event.currentTarget;
    form.querySelector("button").disabled = true;
    try {
      const { url, widget } = await api("checkout", { plan: id });
      if (!form.isConnected || !dialog.open) return;
      if (widget) await openWidget(widget, url);
      else location.assign(url);
    } catch (err) {
      form.querySelector(".error").textContent = err.message;
      form.querySelector("button").disabled = false;
    }
  };
}

export function pricing() {
  const list = $("#plan-list");
  const discount = Math.round(100 * (1 - plans.anual.pesos / 12 / plans.mensual.pesos));
  list.innerHTML = Object.entries(plans).map(([id, plan]) => {
    const annual = id === "anual";
    return `<article class="plan ${annual ? "annual" : ""}">
      <h3>${plan.title}</h3>
      ${annual ? '<span class="saved">Ahorra ' + discount + '%</span>' : ""}
      <p class="price"><strong>${pesos(plan.pesos / plan.months)}</strong> COP / mes</p>
      <p>${annual ? "Pago único de " + pesos(plan.pesos) + " COP al año" : "Acceso por un mes"}</p>
      ${import.meta.env.PAGES ? "" : `<button class="btn ${annual ? "primary" : "dark"}" data-plan="${id}">Elegir ${id} <i data-lucide="arrow-right"></i></button>`}
    </article>`;
  }).join("");
  icons(list);
  if (!import.meta.env.PAGES) {
    list.querySelectorAll("button").forEach(button => button.onclick = () => checkout(button.dataset.plan));
    api("me").then(me => {
      $("#android-download").hidden = !me.androidReady;
      resumePayment(me);
      if (me.payments === "prod") return;
      $("#environment").textContent = me.payments === "test" ? "Modo de prueba · Sin cargos reales" : "Pagos aún no disponibles";
      $("#environment").hidden = false;
    }).catch(() => {});
  }
}

export async function payment() {
  const params = new URLSearchParams(location.search);
  const id = params.get("id"), reference = params.get("referencia");
  const title = $("#payment-title"), status = $("#payment-status"), retry = $("#retry");
  let attempts = 0;
  sessionStorage.removeItem("checkout");
  function login(wrongAccount = false) {
    const detail = wrongAccount ? "La compra pertenece a otra cuenta. Entra con el correo que usaste en Mirrow." :
      "Inicia sesión con la cuenta que usaste en Mirrow para confirmar tu pago y ver tu plan.";
    show("Confirma tu cuenta", detail);
    retry.hidden = false;
    retry.textContent = "Iniciar sesión";
    retry.onclick = () => auth(verify);
    modal("Confirma tu cuenta", '<p id="login-detail"></p><button class="btn primary" id="payment-login">Iniciar sesión</button>');
    $("#login-detail").textContent = detail;
    $("#payment-login").onclick = retry.onclick;
  }
  function show(heading, detail) {
    title.textContent = heading;
    status.textContent = detail;
  }
  async function verify() {
    retry.hidden = true;
    if (!id && !reference) return show("Falta la referencia", "Entra al panel para consultar tu plan.");
    try {
      const result = await api("payment", id ? {id} : {reference});
      if (result.status === "APPROVED") {
        const active = await api("me");
        if (!active.email) return login();
        if (!isPlus(active)) return show("Plan vencido", "Este pago corresponde a un período finalizado. Puedes renovar tu plan.");
        show("Pago aprobado", active.email + " · Mirrow Plus hasta el " + date(active.until) + ".");
        confirmation(active, result.reference);
        return;
      }
      if (result.status !== "PENDING") return show("Pago sin activar", "Wompi no confirmó el cobro. Puedes revisar tu cuenta o elegir otro plan.");
      show("Pago pendiente", "Estamos esperando a Wompi. No necesitas volver a pagar.");
      if (++attempts < 30) return setTimeout(verify, 6500);
    } catch (error) {
      if ([401,404].includes(error.status)) return login(error.status === 404);
      show("Falta confirmar el pago", error.message);
    }
    retry.hidden = false;
    retry.textContent = "Volver a consultar";
    retry.onclick = verify;
  }
  await verify();
}
