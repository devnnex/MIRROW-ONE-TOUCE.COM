// También se usa en la demostración de la portada.
export function isSkipLabel(value) {
  const clean = String(value || "").normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  return /^saltar(?: (?:(?:el |los )?anuncios?|publicidad))?$/iu.test(clean);
}

export function oncePerAppearance(gap = 350) {
  let clicked = false;
  let missingAt;
  return (visible, actionable, now = performance.now()) => {
    if (!visible) {
      missingAt ??= now;
      return false;
    }
    if (missingAt !== undefined && now - missingAt >= gap) clicked = false;
    missingAt = undefined;
    if (clicked || !actionable) return false;
    clicked = true;
    return true;
  };
}

const known = ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, .ytp-ad-skip-button-slot button, .ytp-ad-skip-button-container button, .ytp-ad-skip-button-container [role=button], ytm-ad-skip-button-renderer button";
const controls = known + ", button, [role=button]";

export function isVisible(node) {
  if (!node?.isConnected || node.closest("[inert], [hidden], [aria-hidden=true]")) return false;
  if (node.checkVisibility && !node.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })) return false;
  const box = node.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  if (box.width < 8 || box.height < 8 || x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return false;
  for (let el = node; el; el = el.parentElement) {
    const style = getComputedStyle(el);
    if (style.visibility !== "visible" || Number(style.opacity) < 0.12) return false;
  }
  return node.contains(document.elementFromPoint(x, y));
}

export function findSkip(root) {
  for (const el of root.querySelectorAll(controls)) {
    if (el.closest("a[href], [contenteditable=true]")) continue;
    const named = el.matches(known);
    const aria = el.getAttribute("aria-label");
    if (!named && !isSkipLabel(aria) && !isSkipLabel(el.textContent)) continue;
    if (!isVisible(el)) continue;
    const label = el.innerText?.trim() || aria || el.title;
    const matched = isSkipLabel(label);
    // Solo un control de salto reconocido sin texto es candidato al OCR.
    if (!matched && (!named || label)) continue;
    const ready = !el.closest(":disabled, [aria-disabled=true], [disabled]") &&
      getComputedStyle(el).pointerEvents !== "none";
    return { el, matched, ready };
  }
}

export function watchPlayer({ active, visual, report, onClick }) {
  const fire = oncePerAppearance();
  let root, candidate, token, seenAt, timer;
  let next = 0;
  const observer = new MutationObserver(queue);
  function queue() {
    // Agrupa los cambios de tiempo y estilo del reproductor.
    if (!timer) timer = setTimeout(() => scan(), Math.max(0, next - performance.now()));
  }
  function scan(proof) {
    clearTimeout(timer);
    timer = undefined;
    next = performance.now() + 130;
    if (!active()) return;
    const video = [...document.querySelectorAll(".html5-video-player video, #movie_player video, #player video, ytm-player video")]
      .find(v => !v.paused && !v.ended && v.readyState >= 2);
    const player = video?.closest("#movie_player, .html5-video-player, ytm-player, #player");
    if (root !== player) {
      observer.disconnect();
      root = player;
      if (root) observer.observe(root, {
        childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ["class", "style", "disabled", "aria-disabled", "aria-label", "hidden", "aria-hidden"]
      });
    }
    // Una pausa no es una nueva aparición del botón.
    if (!root) { candidate = undefined; report(null, false); return; }
    const control = findSkip(root);
    if (control?.el !== candidate) {
      candidate = control?.el;
      seenAt = performance.now();
      token = candidate ? crypto.randomUUID() : null;
    }
    if (!candidate || !control.ready) {
      fire(Boolean(candidate), false);
      report(null, true);
      return;
    }
    const r = candidate.getBoundingClientRect();
    const rect = [r.x / innerWidth, r.y / innerHeight, r.width / innerWidth, r.height / innerHeight];
    report({ token, rect }, true);
    const confirmed = proof && proof === token;
    const fallback = !visual() || performance.now() - seenAt > 2200;
    if (fire(true, confirmed || (control.matched && fallback))) {
      candidate.click();
      onClick();
    }
  }
  const events = ["playing", "pause", "ended", "visibilitychange", "yt-navigate-finish", "fullscreenchange"];
  events.forEach(event => document.addEventListener(event, queue, true));
  const poll = setInterval(queue, 720);
  queue();
  return {
    confirm: token => scan(token),
    stop() {
      clearInterval(poll);
      clearTimeout(timer);
      observer.disconnect();
      events.forEach(event => document.removeEventListener(event, queue, true));
    }
  };
}
