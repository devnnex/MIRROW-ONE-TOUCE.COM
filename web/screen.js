import { $, bridge, toast } from "./ui.js";
import { isSkipLabel } from "../shared/detector.js";

let session;
const sites = ["https://www.youtube.com", "https://music.youtube.com", "https://m.youtube.com"];

function info(track) {
  const handle = track.getCaptureHandle?.();
  if (!sites.includes(handle?.origin)) return;
  try {
    const meta = JSON.parse(handle.handle);
    if (meta.mirrow === 1 && typeof meta.tab === "string") return meta;
  } catch {}
}

export function stop() {
  if (!session) return;
  const current = session;
  session = undefined;
  clearTimeout(current.timer);
  clearInterval(current.beat);
  current.track?.stop();
  current.worker?.terminate();
  if (current.tab) bridge("visual", { tab: "" }).catch(() => {});
  $("#capture").srcObject = null;
  $("#scanner").hidden = true;
  $("#share").textContent = "Compartir";
}

// Solo se lee la zona del botón que comunica el complemento. Los píxeles
// permanecen en memoria y se desechan al terminar el reconocimiento.
function region(video, rect) {
  const [x,y,w,h] = rect;
  const vw = video.videoWidth, vh = video.videoHeight;
  const canvas = document.createElement("canvas");
  canvas.height = 110;
  canvas.width = Math.min(900, Math.max(100, Math.round(110 * w * vw / (h * vh))));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, vw*x, vh*y, vw*w, vh*h, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const rgba = pixels.data;
  let bright = 0;
  for (let i = 0; i < rgba.length; i += 4) if (rgba[i+1] > 150) bright++;
  const dark = bright < rgba.length / 8;
  for (let i = 0; i < rgba.length; i += 4) {
    const luma = .3*rgba[i] + .6*rgba[i+1] + .1*rgba[i+2];
    const ink = dark ? luma > 178 : luma < 104;
    rgba[i] = rgba[i+1] = rgba[i+2] = ink ? 0 : 255;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

async function read(current) {
  if (session !== current) return;
  const meta = info(current.track);
  if (!meta || meta.tab !== current.tab) {
    stop();
    toast("La pestaña cambió. Vuelve a compartir YouTube.");
    return;
  }
  const button = meta.button;
  const status = $("#scan-status");
  try {
    if (button?.token && button.token !== current.last && $("#capture").videoWidth && !current.track.muted) {
      status.textContent = "Leyendo el botón…";
      const { data } = await current.worker.recognize(region($("#capture"), button.rect));
      if (current !== session) return;
      if (isSkipLabel(data.text) && info(current.track)?.button?.token === button.token) {
        await bridge("visual", { tab: current.tab, token: button.token });
        current.last = button.token;
        status.textContent = "Botón de salto detectado en pantalla.";
      }
    } else status.textContent = meta.resume ? "Reanudando la reproducción detenida…" :
      meta.playing ? "Buscando «Saltar» o «Skip» en la pestaña…" : "Esperando la reproducción…";
    current.timer = setTimeout(() => read(current), 275);
  } catch {
    if (current !== session) return;
    stop();
    toast("No se pudo leer la imagen. El detector directo sigue disponible.");
  }
}

export async function share() {
  if (session) return stop();
  const current = {};
  session = current;
  let selected = false;
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { displaySurface: "browser", frameRate: { ideal: 4, max: 8 } },
      audio: false, selfBrowserSurface: "exclude", monitorTypeSurfaces: "exclude", surfaceSwitching: "exclude"
    });
    current.track = stream.getVideoTracks()[0];
    if (current !== session) return current.track.stop();
    selected = true;
    const meta = info(current.track);
    if (!meta) {
      stop();
      return toast("Selecciona una pestaña de YouTube con Mirrow activo. Recarga YouTube si acabas de instalarlo.");
    }
    current.tab = meta.tab;
    current.track.onended = () => { if (session === current) stop(); };
    $("#scanner").hidden = false;
    $("#capture").srcObject = stream;
    $("#share").textContent = "Detener";
    $("#scan-status").textContent = "Preparando la lectura local…";
    await $("#capture").play();
    if (current !== session) return;
    const { createWorker, PSM } = await import("tesseract.js");
    const worker = await createWorker(["spa","eng"], 1, {
      workerPath: "/ocr/worker.min.js", corePath: "/ocr/core.js", langPath: "/ocr", workerBlobURL: false,
      errorHandler() { if (current === session) { stop(); toast("No se pudo iniciar el lector visual."); } }
    });
    if (current !== session) return worker.terminate();
    current.worker = worker;
    await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE });
    if (current !== session) return;
    const beat = () => bridge("visual", { tab: current.tab }).catch(() => { if (session === current) stop(); });
    current.beat = setInterval(beat, 2500);
    await beat();
    read(current);
  } catch {
    if (current !== session) return;
    stop();
    toast(selected ? "No se pudo iniciar el lector visual. La detección directa sigue disponible." : "No se compartió ninguna pestaña.");
  }
}
