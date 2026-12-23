import { $, navigation } from "./ui.js";
import { demo } from "./demo.js";
import { pricing, payment, accessPage } from "./billing.js";
import { dashboard } from "./dashboard.js";

navigation();
if (!import.meta.env.PAGES && location.pathname === "/acceso") {
  document.title = "Mi cuenta · Mirrow";
  $("#access-page").hidden = false;
  accessPage();
} else if (!import.meta.env.PAGES && location.pathname === "/app") {
  document.title = "Detector · Mirrow";
  $("#dashboard").hidden = false;
  dashboard();
} else if (!import.meta.env.PAGES && location.pathname === "/pago") {
  document.title = "Resultado del pago · Mirrow";
  $("#payment").hidden = false;
  payment();
} else {
  $("#home").hidden = false;
  pricing();
  demo();
  if (["#planes", "#como", "#compatibilidad"].includes(location.hash)) {
    $(location.hash).scrollIntoView({ behavior: "instant" });
  }
}
if (!import.meta.env.PAGES && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
