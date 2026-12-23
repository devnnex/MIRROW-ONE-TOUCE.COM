import { createScanner, inspectPlayer } from "../shared/detector.js";

// El reproductor solo envía el estado del audio y los saltos confirmados.
if (top===self && ["https://m.youtube.com","https://youtube.com","https://www.youtube.com"].includes(location.origin)) {
  const key=Symbol.for("co.mirrow.iphone");
  if (!window[key]) {
    const scan=createScanner();
    let previous;
    const release=()=>{ scan.release(); previous=undefined; };
    window[key]={
      release,
      tick() {
        if (document.hidden) return release();
        const {playing,button}=inspectPlayer();
        const skipped=scan(playing,button);
        const audio=scan.reduced()?"low":"normal";
        if (skipped || previous!==audio) {
          previous=audio;
          window.ReactNativeWebView?.postMessage(JSON.stringify({kind:"mirrow-status",audio,skipped}));
        }
      }
    };
    window.addEventListener("pagehide",release);
    document.addEventListener("visibilitychange",()=>{ if (document.hidden) release(); });
    document.addEventListener("yt-navigate-start",release);
  }
  window[key].tick();
}
