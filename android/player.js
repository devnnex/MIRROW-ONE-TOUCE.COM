import { createScanner, inspectPlayer } from "../shared/detector.js";

// Android invoca esta función únicamente mientras la vista está en primer
// plano y la licencia sigue vigente. La página no recibe una API nativa.
export function scan() {
  if (top !== self || document.visibilityState !== "visible" ||
      !["https://m.youtube.com","https://www.youtube.com","https://youtube.com"].includes(location.origin)) return false;
  const {playing,button}=inspectPlayer();
  const key=Symbol.for("co.mirrow.skip");
  const process=window[key] || (window[key]=createScanner());
  return process(playing,button);
}
