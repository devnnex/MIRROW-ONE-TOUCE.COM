// También se usa en la demostración de la portada.
export function isSkipLabel(value) {
  const clean = String(value || "").normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  return /^(?:saltar|omitir)(?: (?:(?:el |los )?anuncios?|publicidad))?$/iu.test(clean);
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

const known = [
  ".ytp-ad-skip-button", ".ytp-ad-skip-button-modern", ".ytp-skip-ad-button",
  ".ytp-skip-ad-button-modern", ".ytp-ad-skip-button-slot button",
  ".ytp-ad-skip-button-container button", ".ytp-ad-skip-button-container [role=button]",
  "ytm-ad-skip-button-renderer button", "ytm-ad-skip-button-renderer [role=button]"
].join(",");
const labels=".ytp-skip-ad-button__text,.ytp-ad-skip-button-text,.ytp-ad-skip-button-modern-text";
const interactive="button,[role=button]";
const roots="#movie_player,.html5-video-player,ytm-player,#player,ytd-player,#player-container";
const advertising=".ad-showing,.ad-interrupting,.ytp-ad-player-overlay,.ytp-ad-player-overlay-layout";

function hitPoint(node) {
  if (!node?.isConnected || node.closest("[inert],[hidden],[aria-hidden=true]")) return;
  const box=node.getBoundingClientRect();
  if (box.width<8 || box.height<8) return;
  for (let el=node;el;el=el.parentElement) {
    const style=getComputedStyle(el);
    if (style.visibility!=="visible" || Number(style.opacity)<0.12) return;
  }
  const x=box.left+box.width/2, y=box.top+box.height/2;
  if (x<0 || x>=innerWidth || y<0 || y>=innerHeight) return;
  const target=document.elementFromPoint(x,y);
  if (node.contains(target) && !target.closest("a[href],[contenteditable=true]")) return {x,y,target};
}

export function isVisible(node) { return !!hitPoint(node); }

function control(el,named) {
  if (!el || el.closest("a[href],[contenteditable=true]")) return;
  const aria=el.getAttribute("aria-label");
  if (!named && !isSkipLabel(aria) && !isSkipLabel(el.textContent)) return;
  const hit=hitPoint(el);
  if (!hit) return;
  const text=el.innerText?.trim() || "";
  // Una cuenta atrás visible prevalece incluso si aria-label ya dice «Saltar».
  const label=text || aria || el.title;
  const caption=el.querySelector(labels);
  const matched=isSkipLabel(label) || (named && !/\d/.test(text) && isSkipLabel(caption?.innerText));
  if (!matched && (!named || label)) return;
  const ready=!el.closest(":disabled,[aria-disabled=true],[disabled]") &&
    getComputedStyle(el).pointerEvents!=="none";
  return {el,matched,ready,hit};
}

export function findSkip(root,onlyKnown=false) {
  let fallback;
  for (const el of root.querySelectorAll(known)) {
    const found=control(el,true);
    if (found?.matched && found.ready) return found;
    fallback ||= found;
  }
  if (!onlyKnown) {
    for (const el of root.querySelectorAll(interactive)) {
      if (el.matches(known)) continue;
      const found=control(el,false);
      if (found?.matched && found.ready) return found;
      fallback ||= found;
    }
  }
  return fallback;
}

function playback() {
  let best;
  for (const video of document.querySelectorAll("video")) {
    if (video.paused || video.ended || video.readyState<2) continue;
    const root=video.closest(roots);
    if (!root) continue;
    const area=video.clientWidth*video.clientHeight;
    const score=area+(root.matches(".ad-showing,.ad-interrupting") ? 1e9 : 0);
    if (!best || score>best.score) best={video,root,score};
  }
  return best;
}

function buttonInPlayer(root) {
  const found=findSkip(root);
  if (found?.matched && found.ready) return found;
  // En algunos diseños la capa de anuncios es hermana del reproductor.
  const shell=root.parentElement?.closest("ytd-player,ytm-player,#player,#player-container,#player-container-inner");
  const overlay=shell && findSkip(shell,true);
  return overlay?.ready ? overlay : found || overlay;
}

function press({el,hit}) {
  const options={view:window,bubbles:true,cancelable:true,composed:true,button:0,
    clientX:hit.x,clientY:hit.y,detail:1,pointerId:1,pointerType:"mouse",isPrimary:true};
  // Mantener el destino real (texto o icono) para los manejadores delegados.
  for (const type of ["pointerdown","mousedown","pointerup","mouseup","click"]) {
    if (!el.isConnected || !el.contains(hit.target)) return;
    const pointer=type.startsWith("pointer");
    if (pointer && !window.PointerEvent) continue;
    const EventClass=pointer ? PointerEvent : MouseEvent;
    hit.target.dispatchEvent(new EventClass(type,{...options,buttons:type.endsWith("down")?1:0}));
  }
}

function adPlaying(root) {
  return !!(root.closest(".ad-showing,.ad-interrupting") || root.matches(advertising) ||
      [...root.querySelectorAll(advertising)].some(el=>el.getClientRects().length && getComputedStyle(el).visibility==="visible"));
}

// Un intento no es un salto. Un botón que solo se oculta o deja de responder
// no incrementa el contador. La navegación cancela cualquier intento pendiente.
export function createScanner() {
  const fire=oncePerAppearance(280);
  let pending;
  return function scan(playing,button,proof=false) {
    const now=performance.now();
    let confirmed=false;
    if (pending && (now-pending.at>1800 || location.href!==pending.url)) pending=null;
    if (!playing) return false;
    const {video,root}=playing;
    if (pending && !button) {
      const changed=video!==pending.video || (pending.source && video.currentSrc && pending.source!==video.currentSrc);
      const exited=pending.ad && !adPlaying(root);
      const reset=video.currentTime+1<pending.position;
      if ((changed || exited || reset) && !pending.ending) {
        pending=null;
        confirmed=true;
      }
    }
    if (fire(!!button,button?.ready && (button.matched || proof),now)) {
      pending={at:now,url:location.href,ad:adPlaying(root),video,source:video.currentSrc,
        position:video.currentTime,ending:Number.isFinite(video.duration) && video.duration-video.currentTime<0.75};
      press(button);
    }
    return confirmed;
  };
}

export function inspectPlayer() {
  const playing=playback();
  return {playing,button:playing && buttonInPlayer(playing.root)};
}

export function watchPlayer({active,report,onClick}) {
  const process=createScanner();
  let observed,candidate,token,timer,stopped=false;
  const observer=new MutationObserver(queue);
  function queue() {
    if (!timer && !stopped) timer=setTimeout(()=>scan(),32);
  }
  function scan(proof) {
    clearTimeout(timer);
    timer=undefined;
    if (stopped || !active()) return;
    const {playing,button}=inspectPlayer();
    const root=playing?.root;
    const scope=root?.parentElement?.closest("ytd-player,ytm-player,#player,#player-container") || root;
    if (observed!==scope) {
      observer.disconnect();
      observed=scope;
      if (scope) observer.observe(scope,{
        childList:true,subtree:true,characterData:true,attributes:true,
        attributeFilter:["class","style","disabled","aria-disabled","aria-label","hidden","aria-hidden"]
      });
    }
    if (button?.el!==candidate) {
      candidate=button?.el;
      token=candidate ? crypto.randomUUID() : null;
    }
    if (button?.ready && !button.matched) {
      const r=candidate.getBoundingClientRect();
      report({token,rect:[r.x/innerWidth,r.y/innerHeight,r.width/innerWidth,r.height/innerHeight]},true);
    } else report(null,!!playing);
    if (process(playing,button,!!proof && proof===token)) onClick();
  }
  const events=["playing","pause","ended","visibilitychange","yt-navigate-finish","fullscreenchange"];
  events.forEach(event=>document.addEventListener(event,queue,true));
  const poll=setInterval(queue,340);
  queue();
  return {
    confirm:token=>scan(token),
    stop() {
      stopped=true;
      clearInterval(poll);
      clearTimeout(timer);
      observer.disconnect();
      events.forEach(event=>document.removeEventListener(event,queue,true));
    }
  };
}
