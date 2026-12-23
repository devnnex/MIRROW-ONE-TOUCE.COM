import { $, icons } from "./ui.js";
import { isSkipLabel, oncePerAppearance, isVisible } from "../shared/detector.js";

export function demo() {
  const player = $("#demo"), target = $("#target"), skip = $("#skip"), play = $("#play");
  let phase = "ready", timer, elapsed = 5, latch, muted = true, audio;
  function button(node, name, label, filled = false) {
    node.innerHTML = '<i data-lucide="' + name + '" class="' + (filled ? "filled" : "") + '"></i>';
    icons(node);
    node.setAttribute("aria-label", label);
  }
  function tone(frequency) {
    if (muted || !audio) return;
    const osc = audio.createOscillator(), gain = audio.createGain();
    gain.gain.value = 0.04;
    gain.gain.exponentialRampToValueAtTime(.0001, audio.currentTime + .65);
    osc.frequency.value = frequency;
    osc.connect(gain).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + .7);
  }
  function stop() {
    clearInterval(timer);
    player.classList.remove("running");
    button(play, "play", "Reproducir demo", true);
  }
  function draw() {
    $("#time").textContent = "0:" + String(Math.floor(elapsed)).padStart(2,"0") + " / 0:30";
    $("#progress").style.width = elapsed * 100 / 30 + "%";
  }
  skip.onclick = () => {
    stop();
    target.hidden = true;
    $("#demo-result").hidden = false;
    $("#demo-status").textContent = "Demo completada";
    button(play, "rotate-ccw", "Repetir demo");
    phase = "done";
    tone(659);
  };
  function start(reset) {
    stop();
    if (reset) {
      elapsed = 2.5;
      latch = oncePerAppearance();
      target.hidden = true;
      $("#demo-result").hidden = true;
    }
    phase = "running";
    button(play, "pause", "Pausar demo", true);
    $("#demo-status").textContent = "Buscando «Saltar»";
    draw();
    timer = setInterval(() => {
      const before = Math.floor(elapsed);
      elapsed = Math.min(30, elapsed + .05);
      if (before !== Math.floor(elapsed)) tone(262 * Math.pow(2, (before - 2) / 5));
      draw();
      if (elapsed >= 5) {
        $("#demo-status").textContent = "«Saltar» detectado";
        target.hidden = false;
        player.classList.add("running");
        const found = isSkipLabel(skip.innerText) && isVisible(skip);
        if (latch(found, elapsed > 6.05)) skip.click();
      }
      if (elapsed >= 30) { stop(); phase = "ready"; }
    }, 50);
  }
  function run() {
    if ($("#demo").getBoundingClientRect().bottom > innerHeight || $("#demo").getBoundingClientRect().top < 0)
      player.scrollIntoView({ block: "center" });
    start(true);
  }
  $("#try").onclick = run;
  play.onclick = () => {
    if (phase === "running") { stop(); phase = "paused"; $("#demo-status").textContent = "Demo en pausa"; }
    else if (phase === "paused") start(false);
    else run();
  };
  $("#sound").onclick = () => {
    muted = !muted;
    if (!muted) {
      audio ??= new AudioContext();
      audio.resume();
      tone(392);
    }
    button($("#sound"), muted ? "volume-x" : "volume-2", muted ? "Activar sonido" : "Silenciar");
  };
  function expanded() {
    const full = document.fullscreenElement || player.classList.contains("full");
    button($("#expand"), full ? "minimize" : "maximize", full ? "Salir de pantalla completa" : "Pantalla completa");
  }
  document.addEventListener("fullscreenchange", expanded);
  $("#expand").onclick = async () => {
    if (document.fullscreenElement) return document.exitFullscreen();
    if (!player.classList.contains("full") && player.requestFullscreen) {
      try { await player.requestFullscreen(); return; } catch {}
    }
    player.classList.toggle("full");
    expanded();
  };
  document.addEventListener("keydown", e => { if (e.key === "Escape") { player.classList.remove("full"); expanded(); } });
  if (new URLSearchParams(location.search).get("demo") === "1") run();
}
