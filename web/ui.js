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

async function nativeAndroid() {
  modal("YouTube en Android", `<p>Consultando la activación…</p>`);
  const content = $("#modal-content").firstElementChild;
  try {
    const me = await api("me");
    if (!dialog.open || !content.isConnected) return;
    const active = me.preview || me.until > Date.now();
    modal("YouTube en Android", `
      <p>La versión beta requiere Android 10 o posterior. Para usarla en la app de YouTube necesitas instalar Mirrow y conceder acceso en Accesibilidad.</p>
      <ol>
        <li>Descarga e instala el APK en tu teléfono.</li>
        <li>Descarga el archivo de activación de tu cuenta. Si estás en el computador, transfiere ambos archivos al teléfono.</li>
        <li>En Mirrow, toca <b>Importar activación</b>. Selecciona el archivo, configura Accesibilidad y activa el detector.</li>
      </ol>
      <p class="notice">Desde Android 14 puedes activar la lectura visual de la ventana de YouTube. Las imágenes se procesan en memoria. Mantén tu archivo de activación en privado.</p>
      ${me.androidReady ? '<a class="btn dark" download="Mirrow-Android.apk" href="/mirrow-android.apk"><img src="/android.svg" alt="" width="27" height="16">Descargar APK beta</a>' : '<p>El APK todavía no está publicado en este servidor.</p>'}
      ${active ? '<button class="btn primary" id="android-ticket">Descargar activación</button>' :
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
    if ($("#android-ticket")) $("#android-ticket").onclick = async () => {
      try {
        const { ticket } = await api("license", { platform: "android" });
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([ticket], { type: "text/plain" }));
        link.download = "Mirrow-activacion.txt";
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(link.href), 20000);
      } catch (err) { if ($(".error")) $(".error").textContent = err.message; }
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
    android: `<p>Necesitas Android 10 o posterior y una activación de prueba para usar el detector.</p>
      <ol>
        <li>Descarga la app en tu teléfono. En <b>Descargas</b>, abre <b>Mirrow-Android.apk</b> y toca <b>Instalar</b>.</li>
        <li>Abre Mirrow. En <b>Mi plan</b>, toca <b>Importar activación</b> y elige tu archivo <b>Mirrow-activacion.txt</b>.</li>
        <li>Toca <b>Configurar accesibilidad</b> y revisa el permiso para detectar y pulsar «Saltar» en YouTube. Si lo aceptas, vuelve a Mirrow y toca <b>Activar detector</b>.</li>
      </ol>
      <p class="notice">Si Android restringe la instalación o el permiso, el detector no estará disponible en ese dispositivo.</p>`,
    iphone: `<p>En iPhone, Mirrow funciona con YouTube en Safari y la extensión Userscripts. No puede pulsar botones dentro de la app de YouTube.</p>
      <p>La descarga de esta beta es para Android. Puedes probar la demo en Safari sin instalar nada.</p>`,
    pc: `<p>En el computador, Mirrow usa un complemento para Chrome o Edge. Se instala desde el panel de tu cuenta.</p>
      <p>Esta beta ofrece la descarga para Android. Puedes probar la demo en tu navegador.</p>`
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
  } else {
    const button = document.createElement("button");
    button.className = "btn primary";
    button.textContent = "Probar demo";
    button.onclick = () => { dialog.close(); $("#try").click(); };
    $("#modal-content").append(button);
  }
}

function setupApp(platform, browserOnly) {
  if (platform === "android" && !browserOnly) return nativeAndroid();
  const pc = platform === "pc";
  const ios = platform === "iphone";
  const manager = ios ? '<a target="_blank" rel="noopener" href="https://apps.apple.com/app/id1463298887">Userscripts</a>' :
    '<a target="_blank" rel="noopener" href="https://addons.mozilla.org/firefox/addon/violentmonkey/">Violentmonkey</a>';
  const steps = pc ? `
    <li>Descarga y descomprime el archivo de Mirrow. Conserva la carpeta.</li>
    <li>Abre <b>chrome://extensions</b> o <b>edge://extensions</b> en la barra de direcciones.</li>
    <li>Activa el modo de desarrollador y elige <b>Cargar descomprimida</b>. Selecciona la carpeta que contiene <b>manifest.json</b>.</li>
    <li>Recarga este panel y las pestañas de YouTube. Usa el mismo perfil de navegador.</li>` : `
    <li>${ios ? "Instala " + manager + ", ábrelo y elige una carpeta. Actívalo en las extensiones de Safari." : "Abre esta página en Firefox para Android e instala " + manager + " desde Complementos."}</li>
    <li>Abre el script de Mirrow con el botón de abajo. ${ios ? "Desde el menú de Safari, toca Userscripts y acepta la instalación." : "Confirma la instalación en Violentmonkey."}</li>
    <li>Permite su uso en este sitio y en YouTube. Recarga el panel en ${ios ? "Safari" : "Firefox"}, activa el detector y reproduce en <b>m.youtube.com</b> en ese navegador.</li>`;
  modal("Conectar Mirrow", `
    <div class="chooser">${[["pc","Computador"],["android","Android"],["iphone","iPhone"]].map(([key,label]) => '<button data-platform="' + key + '" class="' + (key === platform ? "selected" : "") + '">' + label + '</button>').join("")}</div>
    <ol>${steps}</ol>
    <p class="notice">${pc ? "El complemento pulsa «Saltar» solo en el reproductor de YouTube web." : "En móvil, activa Mirrow desde la pestaña del navegador. La app de YouTube y las ventanas PWA aisladas no admiten este complemento."}</p>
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
    "<p>La demo funciona en tu navegador sin pedir permisos de pantalla ni datos de pago.</p><p>La app para Android usa Accesibilidad para leer y pulsar «Saltar» en YouTube y YouTube Music. La lectura visual opcional procesa las imágenes en el teléfono, sin guardarlas ni enviarlas. Tu activación y el contador de saltos se guardan en el dispositivo.</p>" : `
    <p>La detección y la lectura opcional de pantalla se procesan en tu navegador o en el complemento Android. Mirrow no sube ni almacena capturas o títulos de videos.</p>
    <p>El complemento conserva en tu dispositivo la activación, el número de saltos y la hora del último clic.</p>
    <p>Si creas una cuenta, el servidor guarda tu correo, la contraseña protegida con scrypt y las referencias y estados de tus pagos. Una cookie de sesión permite reconocerte durante 30 días.</p>
    <p>Wompi recibe los datos del medio de pago en su propio sitio. Mirrow no solicita datos de tarjeta.</p>`);
  $("#faq-btn").onclick = () => modal("Preguntas frecuentes", `
    <h3>¿Qué puede saltar?</h3><p>Solo pulsa un botón visible y habilitado con la palabra «Saltar» en YouTube web en español. Los anuncios que no se pueden saltar continúan.</p>
    <h3>¿Debo compartir pantalla?</h3><p>El complemento lee el botón directamente. En Chrome o Edge de escritorio puedes añadir una segunda lectura visual al compartir la pestaña.</p>
    <h3>¿Funciona con la app de YouTube?</h3><p>En Android puedes usar el APK beta con Accesibilidad. En iPhone necesitas Safari con Userscripts. Mirrow es independiente de YouTube y Google.</p>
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
