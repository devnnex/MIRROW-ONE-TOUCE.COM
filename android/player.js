import { createScanner, inspectPlayer } from "../shared/detector.js";

// Android invoca esta función únicamente mientras la vista está en primer
// plano y la licencia sigue vigente. La página no recibe una API nativa.
export function scan() {
  const idle={skipped:false,reduced:false};
  if (top !== self || !["https://m.youtube.com","https://www.youtube.com","https://youtube.com"].includes(location.origin)) return idle;
  const key=Symbol.for("co.mirrow.skip");
  if (!window[key]) {
    const scanner=window[key]=createScanner();
    window.addEventListener("pagehide",scanner.release);
    document.addEventListener("yt-navigate-start",scanner.release);
    document.addEventListener("visibilitychange",()=>{ if (document.hidden) scanner.release(); });
  }
  const process=window[key];
  if (document.visibilityState!=="visible") { process.release(); return idle; }
  const {playing,button,resume}=inspectPlayer();
  return {skipped:process(playing,button,false,resume),reduced:process.reduced()};
}
