import { $, api, bridge, date, device, modal, setup, toast } from "./ui.js";
import { account, isPlus, resumePayment } from "./billing.js";
import { share, stop } from "./screen.js";

export function dashboard() {
  const power = $("#power"), shareButton = $("#share");
  let me = {}, status = null, checking = 0, expiryTimer, lastSync = 0, loadingAccount = 0;
  let openProfile = new URLSearchParams(location.search).has("perfil");
  const enabled = () => Boolean(status?.until > Date.now());
  const licensed = () => me.preview || isPlus(me);
  for (const wave of document.querySelectorAll(".wave")) wave.innerHTML = "<b></b>".repeat(37);
  function display() {
    const active = enabled();
    $(".console").classList.toggle("on", active);
    $("#state span:last-child").textContent = active ? "Activo" : "En pausa";
    const label = active ? "Pausar detector" : "Activar detector";
    power.setAttribute("aria-pressed", String(active));
    power.setAttribute("aria-label", label);
    $("#power-title").textContent = label;
    $("#power-info").textContent = active ? status?.resume ? "Reanudando con «Reproducir ahora» o «Play now»."
      : "Salta anuncios y reanuda el video si YouTube lo detiene."
      : !status ? "Conecta el complemento para empezar." : !licensed() ? "Elige un plan o inicia sesión para continuar." : "Un clic por cada aparición de «Saltar» o «Skip».";
    $("#count").textContent = status?.count ?? 0;
    $("#last").textContent = status?.last ? new Date(status.last).toLocaleTimeString("es-CO", { hour: "2-digit", minute: "2-digit" }) : "—";
    $("#connect-info").textContent = status ? "Conectado a este navegador" : "Sin conectar · YouTube web";
    $("#setup").textContent = status ? "Ver guía" : "Conectar";
    $("#scan-row").hidden = Boolean(status?.mobile || device !== "pc" || !navigator.mediaDevices?.getDisplayMedia);
    $("#user").textContent = me.email || "Mi cuenta";
    $("#plus-badge").hidden = !isPlus(me);
    $("#plan-state").textContent = me.preview ? "Prueba local · Sin cobros" : isPlus(me) ? "Vence el " + date(me.until)
      : me.until ? "Plan vencido · Renueva para activar" : "Sin plan activo";
    $("#account").textContent = me.email ? "Mi perfil" : "Ingresar";
    if (!active) stop();
  }

  function scheduleExpiry() {
    clearTimeout(expiryTimer);
    if (!me.plus) return;
    const remaining = me.until - Date.now();
    if (remaining > 0) {
      expiryTimer = setTimeout(scheduleExpiry, Math.min(remaining, 2147483647));
      return;
    }
    me.plus = false;
    if (status?.until && status.until <= Date.now()) bridge("stop").catch(() => {});
    stop();
    display();
    if ($("#dialog").open && $("#profile")) account(me, refresh);
    if ($("#dialog").open && $(".receipt")) $("#dialog").close();
    // La próxima sincronización comprueba si ya hubo una renovación.
  }

  async function refresh(loadAccount = true) {
    if (loadingAccount && !loadAccount) return;
    const generation = ++checking;
    if (loadAccount) loadingAccount = generation;
    const [link, info] = await Promise.all([
      bridge("state").catch(() => null),
      loadAccount ? api("me").catch(err => { toast(err.message); }) : null
    ]);
    if (generation === loadingAccount) loadingAccount = 0;
    if (generation !== checking) return;
    const changed = info && (me.email !== info.email || me.until !== info.until || me.plus !== info.plus);
    if (info) {
      lastSync = Date.now();
      me = info;
    }
    status = link;
    if (info && status?.until && me.email && !me.preview && me.until !== status.until) {
      try {
        status = licensed() ? await bridge("start", await api("license", {})) : await bridge("stop");
      } catch (err) { toast(err.message); }
    }
    display();
    if (info) {
      scheduleExpiry();
      if (openProfile || (changed && $("#dialog").open && $("#profile"))) {
        openProfile = false;
        history.replaceState(null, "", "/app");
        account(me, refresh);
      } else if (changed) resumePayment(me);
    }
  }

  async function toggle() {
    if (!enabled() && !licensed()) {
      modal("Activa tu plan", `<p>Para usar el detector, inicia sesión con una cuenta activa o elige tu plan.</p>
        <a class="btn primary" href="/#planes">Ver planes</a>
        <button class="btn light" id="access">Mi cuenta</button>`);
      $("#access").onclick = () => account(me, refresh);
      return;
    }
    if (!status) return setup();
    ++checking;
    power.disabled = true;
    try {
      status = enabled() ? await bridge("stop",{pause:true}) : await bridge("start", await api("license", {}));
      display();
    } catch (err) { toast(err.message); }
    finally { power.disabled = false; }
  }
  power.onclick = toggle;
  $("#setup").onclick = () => setup(device, true);
  $("#apk-row").hidden = device === "iphone";
  $("#account").onclick = () => account(me, refresh);
  shareButton.onclick = () => {
    if (!status) return setup();
    if (!enabled()) return toast("Primero activa el detector y abre YouTube en este navegador.");
    share();
  };
  refresh();
  setInterval(() => {
    if (!document.hidden && !power.disabled && !loadingAccount) refresh(Date.now()-lastSync>60000);
  }, 3500);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !power.disabled) refresh();
  });
  window.addEventListener("pagehide", stop);
}
