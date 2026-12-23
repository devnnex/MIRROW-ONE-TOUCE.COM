import { verify } from "./verify.js";
import { watchPlayer } from "../shared/detector.js";

const config = MIRROW_CONFIG;
const sites = ["www.youtube.com", "m.youtube.com", "music.youtube.com"];
const mobile = typeof GM !== "undefined" && typeof GM.getValue === "function";
const read = async key => mobile ? GM.getValue(key, null) : (await chrome.storage.local.get(key))[key];
const write = (key, value) => mobile ? GM.setValue(key, value) : chrome.storage.local.set({ [key]: value });
function panel() {
  window.addEventListener("message", async event => {
    const msg = event.data;
    if (event.source !== window || event.origin !== config.origin || msg?.channel !== "mirrow-request" || typeof msg.id !== "string") return;
    const reply = payload => window.postMessage({ channel: "mirrow-reply", id: msg.id, ...payload }, config.origin);
    try {
      if (msg.action === "start") {
        if (!await verify(msg.ticket)) return reply({ error: "Actualiza el complemento de Mirrow y vuelve a intentarlo." });
        if (!mobile) await write("standby", "");
        await write("ticket", msg.ticket);
      } else if (msg.action === "stop") {
        if (!mobile) await write("standby", msg.pause ? await read("ticket") : "");
        await write("ticket", "");
      } else if (msg.action === "visual" && !mobile) {
        if (typeof msg.tab !== "string" || msg.tab.length > 50) return;
        await write("visual", { tab: msg.tab, token: msg.token || "", time: Date.now() });
        return reply({ ok: true });
      } else if (msg.action !== "state") return;
      const until = await verify(await read("ticket"));
      const stats = await read("confirmedStats");
      reply({ until, mobile, count: stats?.count ?? 0, last: stats?.last ?? 0 });
    } catch { reply({ error: "Recarga la página para reconectar Mirrow." }); }
  });
}

function youtube() {
  const tab = crypto.randomUUID();
  let until = 0, watch, current, visual, lastHandle, generation = 0;
  const active = () => until > Date.now() && (mobile || Boolean(chrome.runtime?.id));
  let playingNow=false,resumeNow=false;
  function report(button, playing, resume=false) {
    playingNow=playing;
    resumeNow=resume;
    if (mobile || !navigator.mediaDevices?.setCaptureHandleConfig) return;
    const handle = JSON.stringify({ mirrow: 1, tab, playing, resume, button });
    if (handle === lastHandle) return;
    lastHandle = handle;
    try {
      navigator.mediaDevices.setCaptureHandleConfig({
        handle, permittedOrigins: [config.origin], exposeOrigin: true
      });
    } catch { /* El análisis directo funciona sin compartir pestaña. */ }
  }
  async function update(ticket) {
    if (current === ticket && active()) return;
    current = ticket;
    const id = ++generation;
    const verified = await verify(ticket);
    if (generation !== id) return;
    until = verified;
    if (!active()) {
      watch?.stop();
      watch = undefined;
      if (lastHandle) report(null, false);
      return;
    }
    if (watch) return;
    report(null, false);
    watch = watchPlayer({
      active, report,
      async onClick() {
        const stats = await read("confirmedStats");
        await write("confirmedStats", { last: Date.now(), count: (stats?.count ?? 0) + 1 });
      }
    });
  }
  if (mobile) {
    // Userscripts en iOS no emite eventos entre pestañas.
    setInterval(async () => update(await read("ticket")), 2200);
  } else {
    chrome.runtime.onMessage.addListener((message,sender,reply)=>{
      if (sender.id===chrome.runtime.id && message?.action==="mirrow-status") {
        reply({playing:active() && playingNow,resume:active() && resumeNow,active:active(),reduced:active() && !!watch?.reduced()});
      }
    });
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local") return;
      if (changes.ticket) update(changes.ticket.newValue);
      if (changes.visual) {
        visual = changes.visual.newValue;
        if (visual?.tab === tab && visual.token && Date.now() - visual.time < 2000) watch?.confirm(visual.token);
      }
    });
    setInterval(() => { if (watch && !active()) update(""); }, 30000);
  }
  read("ticket").then(update);
}

if (window === window.top) {
  if (location.origin === config.origin) panel();
  else if (location.protocol === "https:" && sites.includes(location.hostname)) youtube();
}
