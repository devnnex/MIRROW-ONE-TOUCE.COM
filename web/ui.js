import { createIcons, ArrowUpRight, ArrowRight, Download, Menu, Play, Pause, RotateCcw, Check, VolumeX, Volume2, Maximize, Minimize, Monitor, Smartphone, Puzzle, ScanText, MousePointerClick, LockKeyhole, Power, SkipForward, Clock3, UserRound, ShieldCheck, CreditCard, X } from "lucide";

export const $ = selector => document.querySelector(selector);
export function icons(root = document) {
  createIcons({ root, icons: { ArrowUpRight, ArrowRight, Download, Menu, Play, Pause, RotateCcw, Check, VolumeX, Volume2, Maximize, Minimize, Monitor, Smartphone, Puzzle, ScanText, MousePointerClick, LockKeyhole, Power, SkipForward, Clock3, UserRound, ShieldCheck, CreditCard, X } });
}
export const date = ms => new Date(ms).toLocaleString("es-CO", {
  timeZone: "America/Bogota", day: "numeric", month: "short", year: "numeric",
  hour: "numeric", minute: "2-digit"
}) + " (Colombia)";
export const dialog = $("#dialog");
export function modal(title, content) {
  $("#modal-content").innerHTML = '<h2 id="modal-title"></h2>' + content;
  $("#modal-title").textContent = title;
  icons(dialog);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

let timeout;
export function toast(message) {
  const div = $(".toast");
  clearTimeout(timeout);
  div.textContent = message;
  div.hidden = false;
  timeout = setTimeout(() => div.hidden = true, 5200);
}

export async function api(path, body) {
  const response = await fetch("/api/" + path, {
    cache: "no-store", signal: AbortSignal.timeout(15000),
    ...(body ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {})
  }).catch(() => { throw Error("No hay conexión con Mirrow. Revisa tu conexión o inicia el servidor."); });
  const json = await response.json();
  if (!response.ok) throw Object.assign(Error(json.error || "Algo salió mal. Intenta nuevamente."), {status:response.status});
  return json;
}

export function bridge(action, extra = {}) {
  const id = crypto.randomUUID();
  return new Promise((resolve, reject) => {
    function end() {
      clearTimeout(timer);
      clearTimeout(retry);
      window.removeEventListener("message", receive);
    }
    function receive({ source, origin, data }) {
      if (source !== window || origin !== location.origin || data?.channel !== "mirrow-reply" || data.id !== id) return;
      end();
      if (data.error) reject(Error(data.error));
      else resolve(data);
    }
    const timer = setTimeout(() => {
      end();
      reject(Error("No encontramos el complemento. Recarga la página después de instalarlo."));
    }, 1300);
    window.addEventListener("message", receive);
    const send = () => window.postMessage({ channel: "mirrow-request", id, action, ...extra }, location.origin);
    const retry = action === "state" ? setTimeout(send, 380) : null;
    send();
  });
}

const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
export const device = apple ? "iphone" : /Android/.test(navigator.userAgent) ? "android" : "pc";

const androidGuide = `
  <p>En Android 9 o posterior, el botón activa los saltos y baja el volumen del anuncio. Al salir del anuncio, recupera tu volumen si no lo cambiaste.</p>
  <ol>
    <li>Descarga la app. En <b>Descargas</b>, abre <b>Mirrow-Android.apk</b> y toca <b>Instalar</b> o <b>Actualizar</b>.</li>
    <li>Abre Mirrow e inicia sesión con el correo de tu compra. Si ya estás conectado, verás tu plan Plus.</li>
    <li>Toca <b>Activar Mirrow</b>. Elige <b>Solo en Mirrow</b> para el reproductor incorporado o activa Accesibilidad si también quieres controlar la app de YouTube. Después del primer permiso, el botón no volverá a Ajustes.</li>
  </ol>
  <p>¿Aún no tienes Plus? Toca <b>Crear cuenta o elegir un plan</b>. Completa el pago de prueba en el navegador y elige <b>Continuar en la app</b>.</p>
  <details><summary>¿Qué permisos necesita Mirrow?</summary>
    <p>«Solo en Mirrow» funciona con acceso a Internet. Para la app independiente de YouTube, Android solicita Accesibilidad una sola vez. Mirrow busca botones solo en YouTube y YouTube Music; no toma capturas.</p>
    <p>El volumen externo es el nivel multimedia del teléfono. Los pagos se realizan en el navegador con Wompi y Mirrow no solicita datos de tarjeta. Play Protect puede mostrar un aviso de Accesibilidad al instalar fuera de una tienda.</p>
  </details>`;

const iphoneGuide = `
  <p>La beta para iPhone reproduce YouTube dentro de Mirrow y activa «Saltar» y «Skip» con el botón principal.</p>
  <ol>
    <li>Instala <b>Expo Go</b> gratis desde App Store. Requiere iOS 16.4 o posterior.</li>
    <li>En tu computadora, abre el proyecto Mirrow y ejecuta <b>Iniciar Mirrow en iPhone.cmd</b>. El iPhone y la computadora deben estar en la misma red Wi-Fi.</li>
    <li>Inicia sesión con la misma cuenta gratuita de Expo en Windows y en Expo Go. Conecta ambos equipos a la misma red Wi-Fi y escanea el código QR.</li>
    <li>En Mirrow, inicia sesión con el correo de tu cuenta Plus. El botón activa los saltos dentro del reproductor.</li>
  </ol>
  <p>Los saltos funcionan en el video de Mirrow. iOS no permite cambiar el nivel del reproductor desde JavaScript. Ajusta el audio con los botones físicos del iPhone.</p>
  <p>La beta no necesita una membresía de pago de Apple. Requiere iniciar el servidor desde la computadora para usar el código QR.</p>`;

async function nativeAndroid() {
  modal("YouTube en Android", `<p>Consultando la activación…</p>`);
  const content = $("#modal-content").firstElementChild;
  try {
    const me = await api("me");
    if (!dialog.open || !content.isConnected) return;
    const active = me.plus && me.until > Date.now();
    modal("YouTube en Android", `
      ${androidGuide}
      ${me.androidReady ? '<a class="btn dark" download="Mirrow-Android.apk" href="/mirrow-android.apk"><img src="/android.svg" alt="" width="27" height="16">Descargar APK beta</a>' : '<p>El APK todavía no está publicado en este servidor.</p>'}
      ${active ? '<p>Tu plan Plus está activo. Usa el mismo correo en la app.</p>' :
        me.email ? '<a class="btn primary" href="/#planes" id="choose-plan">Ver planes</a>' :
        '<button class="btn primary" id="login-android">Ingresar para activar</button>'}
      <div class="error" role="alert"></div>
      <button class="link" id="firefox">Usar en Firefox para Android</button>`);
    $("#firefox").onclick = () => setup("android", true);
    if ($("#choose-plan")) $("#choose-plan").onclick = () => dialog.close();
    if ($("#login-android")) $("#login-android").onclick = async () => {
      const { auth } = await import("./billing.js");
      auth(nativeAndroid);
    };
  } catch (err) { if (content.isConnected) content.nextElementSibling.textContent = err.message; }
}

export function setup(platform = device, browserOnly = false) {
  if (import.meta.env.PAGES) {
    installationGuide(platform);
  } else {
    return setupApp(platform, browserOnly);
  }
}

function installationGuide(platform) {
  const guides = {
    android: androidGuide,
    iphone: iphoneGuide,
    pc: `<p>En el computador, Mirrow usa un complemento para Chrome o Edge. Se instala desde el panel de tu cuenta.</p>
      <p>Entra con tu correo y abre la opción Conectar en el panel de Mirrow.</p>`
  };
  modal("Cómo instalar", `
    <div class="chooser">${[["android","Android"],["iphone","iPhone"],["pc","Computador"]].map(([key,label]) =>
      `<button data-platform="${key}" class="${key === platform ? "selected" : ""}" aria-pressed="${key === platform}">${label}</button>`).join("")}</div>
    ${guides[platform]}`);
  dialog.querySelectorAll("[data-platform]").forEach(b => b.onclick = () => installationGuide(b.dataset.platform));
  if (platform === "android") {
    const download = $("#android-download").cloneNode(true);
    download.removeAttribute("id");
    download.hidden = false;
    download.querySelector("span").textContent = "Descargar Mirrow";
    download.setAttribute("aria-label", "Descargar Mirrow para Android");
    $("#modal-content").append(download);
  } else if (platform==="iphone") {
    const button=document.createElement("a");
    button.className="btn primary";
    button.href="https://apps.apple.com/co/app/expo-go/id982107779";
    button.target="_blank"; button.rel="noopener";
    button.textContent="Descargar Expo Go gratis";
    $("#modal-content").append(button);
  } else {
    const button = document.createElement("a");
    button.className = "btn primary";
    button.textContent = "Entrar a Mirrow";
    button.href = $("#sign-in").href;
    $("#modal-content").append(button);
  }
}

function setupApp(platform, browserOnly) {
  if (platform === "android" && !browserOnly) return nativeAndroid();
  if (platform==="iphone") return installationGuide(platform);
  const pc = platform === "pc";
  const ios = platform === "iphone";
  const manager = ios ? '<a target="_blank" rel="noopener" href="https://apps.apple.com/app/id1463298887">Userscripts</a>' :
    '<a target="_blank" rel="noopener" href="https://addons.mozilla.org/firefox/addon/violentmonkey/">Violentmonkey</a>';
  const steps = pc ? `
    <li>Descarga y descomprime el archivo de Mirrow. Conserva la carpeta.</li>
    <li>Abre <b>chrome://extensions</b> o <b>edge://extensions</b> en la barra de direcciones.</li>
    <li>Activa el modo de desarrollador y elige <b>Cargar descomprimida</b>. Selecciona la carpeta que contiene <b>manifest.json</b>.</li>
    <li>Recarga el panel y YouTube. Activa Mirrow desde el panel la primera vez. Después usa el icono de Mirrow en la barra de extensiones para pausar y reanudar.</li>` : `
    <li>${ios ? "Instala " + manager + ", ábrelo y elige una carpeta. Actívalo en las extensiones de Safari." : "Abre esta página en Firefox para Android e instala " + manager + " desde Complementos."}</li>
    <li>Abre el script de Mirrow con el botón de abajo. ${ios ? "Desde el menú de Safari, toca Userscripts y acepta la instalación." : "Confirma la instalación en Violentmonkey."}</li>
    <li>Permite su uso en este sitio y en YouTube. Recarga el panel en ${ios ? "Safari" : "Firefox"}, activa el detector y reproduce en <b>m.youtube.com</b> en ese navegador.</li>`;
  modal("Conectar Mirrow", `
    <div class="chooser">${[["pc","Computador"],["android","Android"],["iphone","iPhone"]].map(([key,label]) => '<button data-platform="' + key + '" class="' + (key === platform ? "selected" : "") + '">' + label + '</button>').join("")}</div>
    <ol>${steps}</ol>
    <p class="notice">${pc ? "Si ya instalaste la versión anterior, reemplaza los archivos en la misma carpeta, pulsa Recargar en Extensiones y actualiza las pestañas de Mirrow y YouTube." : "En móvil, activa Mirrow desde la pestaña del navegador. La app de YouTube y las ventanas PWA aisladas no admiten este complemento."}</p>
    <a href="${pc ? "/mirrow.zip" : "/mirrow.user.js"}" class="btn primary" ${pc ? 'download' : 'target="_blank" rel="noopener"'}><i data-lucide="download"></i>${pc ? "Descargar complemento" : "Abrir script de Mirrow"}</a>
    <a class="btn light" href="/app">Ir al panel</a>`);
  dialog.querySelectorAll("[data-platform]").forEach(b => b.onclick = () => setup(b.dataset.platform));
}

export function navigation() {
  icons();
  if (import.meta.env.PAGES) {
    $("#android-download").hidden = $("#download-info").hidden = apple;
    $("#install-guide").onclick = () => installationGuide(apple ? "iphone" : "android");
    document.addEventListener("click", event => {
      if (event.target.closest('a[download="Mirrow-Android.apk"]')) {
        if (dialog.open) dialog.close();
        toast("Cuando termine la descarga, abre Mirrow-Android.apk en Descargas.");
      }
    });
  }
  $(".close").onclick = () => dialog.close();
  dialog.addEventListener("click", e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  const menu = $("#menu");
  function toggle(on) {
    $("#nav").classList.toggle("open", on);
    menu.setAttribute("aria-expanded", String(on));
  }
  menu.onclick = () => toggle(!$("#nav").classList.contains("open"));
  document.addEventListener("click", e => { if (!menu.contains(e.target)) toggle(false); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") toggle(false); });
  document.querySelectorAll("[data-device]").forEach(b => b.onclick = () => setup(b.dataset.device));
  $("#privacy-btn").onclick = () => modal("Privacidad", import.meta.env.PAGES ?
    "<p>La demo funciona en tu navegador sin pedir permisos de pantalla ni datos de pago.</p><p>El servidor de Mirrow gestiona tu correo, tu sesión y el estado del plan. Wompi procesa el pago de prueba.</p><p>El reproductor de Android puede usar Accesibilidad para leer solo los botones de YouTube y YouTube Music. No hace capturas ni gestos. El reproductor integrado de Android y la beta de iPhone no solicitan permiso de pantalla. YouTube recibe las búsquedas y reproducciones del video que elijas. En iPhone el volumen se ajusta con los botones físicos.</p>" : `
    <p>La detección y la lectura opcional de pantalla se procesan en tu navegador o en el complemento Android. Mirrow no sube ni almacena capturas o títulos de videos.</p>
    <p>El complemento conserva en tu dispositivo la activación, el número de saltos y la hora del último clic.</p>
    <p>Si creas una cuenta, el servidor guarda tu correo, la contraseña protegida con scrypt y las referencias y estados de tus pagos. Una cookie de sesión permite reconocerte durante 30 días.</p>
    <p>Wompi recibe los datos del medio de pago en su propio sitio. Mirrow no solicita datos de tarjeta.</p>`);
  $("#faq-btn").onclick = () => modal("Preguntas frecuentes", `
    <h3>¿Qué puede saltar?</h3><p>Mirrow reconoce «Saltar», «Omitir» y «Skip» en los controles del reproductor. Si el anuncio no permite saltarlo, espera a que termine.</p>
    <h3>¿Qué pasa con el volumen?</h3><p>En los reproductores compatibles, Mirrow deja el volumen del anuncio al 20 % del nivel anterior. Si lo cambias, conserva tu ajuste. Algunos navegadores móviles solo permiten cambiarlo con los botones del dispositivo.</p>
    <h3>¿Debo compartir pantalla?</h3><p>El reproductor de Mirrow en Android detecta el botón directamente, sin permisos de pantalla. En Chrome o Edge de escritorio puedes añadir lectura visual al compartir la pestaña.</p>
    <h3>¿Funciona con la app de YouTube?</h3><p>En Android, concede Accesibilidad una vez para controlarla. El reproductor integrado también funciona sin ese permiso. En iPhone los saltos trabajan en el reproductor de Mirrow. El audio de iPhone se ajusta con los botones del dispositivo.</p>
    ${import.meta.env.PAGES ?
      "<h3>¿Cómo pruebo la demo?</h3><p>Pulsa Probar demo y observa cómo desaparece el botón Saltar. La simulación funciona sin instalar nada.</p>" :
      "<h3>¿Cómo renuevo?</h3><p>Vuelve a elegir un plan con la misma cuenta. El tiempo nuevo se suma al que te quede. No hay cargos automáticos.</p>"}
    <button class="btn dark" id="view-guide">Ver instrucciones</button>
    <h3>Créditos</h3><p>Android es una marca de Google LLC. El <a href="https://developer.android.com/distribute/marketing-tools/brand-guidelines" target="_blank" rel="noopener">robot de Android</a> se reproduce a partir del trabajo creado y compartido por Google bajo la licencia <a href="https://creativecommons.org/licenses/by/3.0/deed.es" target="_blank" rel="noopener">Creative Commons Atribución 3.0</a>.</p>`);
  dialog.addEventListener("click", e => { if (e.target.id === "view-guide") setup(); });
  if (!import.meta.env.PAGES) installApp();
}

function installApp() {
  let prompt;
  const install = $("#install");
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  if (location.pathname !== "/") $("#sign-in").hidden = true;
  if (location.pathname === "/app") {
    $("#open-app").hidden = true;
    install.hidden = Boolean(standalone);
  }
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); prompt = e; });
  window.addEventListener("appinstalled", () => { install.hidden = true; toast("Mirrow se instaló en tu dispositivo."); });
  install.onclick = async () => {
    if (prompt) { await prompt.prompt(); prompt = null; return; }
    modal("Instalar Mirrow", `<p>${apple ? "En Safari toca Compartir y luego Agregar a pantalla de inicio." : "Abre el menú del navegador y elige Instalar Mirrow, Instalar sitio como aplicación o Agregar a pantalla de inicio."}</p><p>Para activar los clics, conecta también el complemento en tu navegador.</p><button class="btn dark" id="view-guide">Ver instrucciones</button>`);
  };
}
