import { verify } from "./verify.js";

const $=id=>document.getElementById(id);
const storage=chrome.storage.local;
const panel=$("panel"), toggle=$("toggle");
panel.href=MIRROW_CONFIG.origin+"/app";
let generation=0;

async function status() {
  const id=++generation;
  const {ticket,standby,confirmedStats}=await storage.get(["ticket","standby","confirmedStats"]);
  const until=await verify(ticket || standby);
  const ready=until>Date.now();
  const on=ready && !!ticket;
  let video;
  if (on) {
    try {
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      video=await chrome.tabs.sendMessage(tab.id,{action:"mirrow-status"});
    } catch { /* La pestaña actual no contiene el detector de YouTube. */ }
  }
  if (generation!==id) return;
  document.body.classList.toggle("on",on);
  $("badge").textContent=on?"Activo":ready?"En pausa":"Sin conectar";
  const title=on?"Pausar Mirrow":ready?"Activar Mirrow":"Conecta tu cuenta";
  $("action").textContent=title;
  toggle.disabled=!ready;
  toggle.setAttribute("aria-pressed",String(on));
  toggle.setAttribute("aria-label",title);
  $("hint").textContent=!ready?"Abre el panel y activa Mirrow con tu plan para conectar este navegador.":
    !on?"Enciende el detector para saltar anuncios en YouTube.":
    video?.reduced?"Anuncio en curso · Volumen reducido al 20 % del nivel anterior.":
    video?.resume?"Reanudando el video con «Reproducir ahora» o «Play now».":
    video?.playing?"Video en reproducción. Esperando «Saltar» o «Skip».":
    video?"YouTube conectado. Reproduce un video para empezar.":
    "Abre YouTube o recarga su pestaña si ya estaba abierta.";
  $("count").textContent=confirmedStats?.count ?? 0;
  $("last").textContent=confirmedStats?.last?new Date(confirmedStats.last).toLocaleTimeString("es-CO",
    {hour:"2-digit",minute:"2-digit",hourCycle:"h23"}):"—";
  $("expiry").textContent=ready?"Hasta el "+new Date(until).toLocaleDateString("es-CO",
    {day:"numeric",month:"short",year:"numeric"}):"Mirrow para YouTube";
  panel.textContent=ready?"Mi cuenta ↗":"Abrir panel ↗";
}
toggle.onclick=async()=>{
  toggle.disabled=true;
  try {
    const {ticket,standby}=await storage.get(["ticket","standby"]);
    if (ticket) await storage.set({standby:ticket,ticket:""});
    else if (await verify(standby)>Date.now()) await storage.set({ticket:standby,standby:""});
  } finally { await status(); }
};
chrome.storage.onChanged.addListener(status);
status();
setInterval(status,1800);
