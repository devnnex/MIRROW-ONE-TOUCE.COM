// También se usa en la demostración de la portada.
export function isSkipLabel(value) {
  const clean = String(value || "").normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  return /^(?:(?:saltar|omitir)(?: (?:(?:el |los )?anuncios?|publicidad))?|skip(?: (?:the )?(?:ads?|advertisements?))?)(?:,? (?:bot[oó]n|button))?$/iu.test(clean);
}

export function isResumeLabel(value) {
  const clean=String(value || "").normalize("NFKC").replace(/[\u200B-\u200F\uFEFF]/g, "")
    .replace(/\s+/g, " ").trim();
  return /^(?:reproducir ahora|play now)$/iu.test(clean);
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
const adState=".ad-showing,.ad-interrupting";
const adControls=".ytp-ad-player-overlay,.ytp-ad-player-overlay-layout,.ytp-ad-preview-container,.ytp-ad-duration-remaining,.ytp-ad-skip-button-slot,.ytp-ad-badge,"+known;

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

function control(el,named,matcher=isSkipLabel) {
  if (!el || el.closest("a[href],[contenteditable=true]")) return;
  const aria=el.getAttribute("aria-label");
  if (!named && !matcher(aria) && !matcher(el.textContent)) return;
  const hit=hitPoint(el);
  if (!hit) return;
  const text=el.innerText?.trim() || "";
  // Una cuenta atrás visible prevalece incluso si aria-label ya dice «Saltar».
  const label=text || aria || el.title;
  const caption=el.querySelector(labels);
  const matched=matcher(label) || (named && !/\d/.test(text) && matcher(caption?.innerText));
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

export function findResume(root) {
  for (const el of root.querySelectorAll(interactive)) {
    const found=control(el,false,isResumeLabel);
    if (found?.matched && found.ready) return found;
  }
}

function resumeInPlayer(root) {
  const found=findResume(root);
  if (found?.matched && found.ready) return found;
  const shell=root.parentElement?.closest("ytd-player,ytm-player,#player,#player-container,#player-container-inner");
  const overlay=shell && findResume(shell);
  return overlay?.matched && overlay.ready ? overlay : undefined;
}

function playerVideo(onlyPlaying) {
  let best;
  for (const video of document.querySelectorAll("video")) {
    if (video.readyState<2 || onlyPlaying && (video.paused || video.ended)) continue;
    const root=video.closest(roots);
    if (!root) continue;
    const area=video.clientWidth*video.clientHeight;
    const score=area+(!video.paused && !video.ended ? 1e9 : 0)+
      (root.matches(".ad-showing,.ad-interrupting") ? 5e8 : 0);
    if (!best || score>best.score) best={video,root,score};
  }
  return best;
}

function playback() { return playerVideo(true); }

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
  if (root.closest(adState) || root.querySelector(adState)) return true;
  for (const el of root.querySelectorAll(adControls)) {
    if (!el.offsetWidth || !el.offsetHeight || el.closest("[hidden],[aria-hidden=true]")) continue;
    if (!el.textContent.trim() && !el.getAttribute("aria-label") && !el.querySelector("canvas")) continue;
    let visible=true;
    for (let parent=el;parent && parent!==root;parent=parent.parentElement) {
      const style=getComputedStyle(parent);
      if (style.visibility!=="visible" || Number(style.opacity)<0.12) { visible=false; break; }
    }
    if (visible) return true;
  }
  return false;
}

// Cada reproductor conserva su nivel original una vez por bloque de anuncios.
// Al cambiar el volumen a mano, la persona recupera el control inmediatamente.
export function createAdVolume() {
  let video, original, applied, overridden=false;
  function changed() {
    if (applied!==undefined && Math.abs(video.volume-applied)>0.000001) overridden=true;
  }
  function release() {
    if (!video) return;
    video.removeEventListener("volumechange",changed);
    changed();
    if (!overridden && applied!==undefined) {
      try { video.volume=original; } catch { /* El dispositivo conserva el control. */ }
    }
    video=undefined;
    applied=undefined;
  }
  return {
    get reduced() { return applied!==undefined && !overridden; },
    update(next) {
      if (next && next===video) { changed(); return; }
      release();
      if (!next) { overridden=false; return; }
      video=next;
      original=video.volume;
      if (overridden || video.muted || !(original>0 && original<=1)) return;
      try {
        video.volume=original*0.2;
        if (video.volume<original) {
          applied=video.volume;
          video.addEventListener("volumechange",changed);
        }
      } catch { /* Algunos navegadores móviles solo aceptan volumen físico. */ }
    }
  };
}

// Un intento no es un salto. Un botón que solo se oculta o deja de responder
// no incrementa el contador. La navegación cancela cualquier intento pendiente.
export function createScanner() {
  const fire=oncePerAppearance(280);
  const volume=createAdVolume();
  let pending,resumeAttempt;
  function scan(playing,button,proof=false,resume=null) {
    const now=performance.now();
    let confirmed=false;
    if (pending && (now-pending.at>1800 || location.href!==pending.url)) pending=null;
    if (!playing) {
      volume.update(null);
      if (!resume?.matched || !resume.ready) { resumeAttempt=undefined; return false; }
      if (resumeAttempt?.el!==resume.el) resumeAttempt={el:resume.el,at:-Infinity,tries:0};
      if (resumeAttempt.tries<3 && now-resumeAttempt.at>=1400) {
        resumeAttempt.at=now;
        resumeAttempt.tries++;
        press(resume);
      }
      return false;
    }
    resumeAttempt=undefined;
    const {video,root}=playing;
    const ad=adPlaying(root);
    volume.update(ad || button?.matched || proof ? video : null);
    if (pending && !button) {
      const changed=video!==pending.video || (pending.source && video.currentSrc && pending.source!==video.currentSrc);
      const exited=pending.ad && !ad;
      const reset=video.currentTime+1<pending.position;
      if ((changed || exited || reset) && !pending.ending) {
        pending=null;
        confirmed=true;
      }
    }
    if (fire(!!button,button?.ready && (button.matched || proof),now)) {
      pending={at:now,url:location.href,ad:root.closest(adState)!=null || !!root.querySelector(adState),video,source:video.currentSrc,
        position:video.currentTime,ending:Number.isFinite(video.duration) && video.duration-video.currentTime<0.75};
      press(button);
    }
    return confirmed;
  }
  scan.release=()=>{ pending=null; resumeAttempt=undefined; volume.update(null); };
  scan.reduced=()=>volume.reduced;
  return scan;
}

export function inspectPlayer() {
  const playing=playback();
  if (playing) return {playing,button:buttonInPlayer(playing.root),resume:null};
  const waiting=playerVideo(false);
  return {playing:null,button:null,resume:waiting && resumeInPlayer(waiting.root)};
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
    if (stopped || !active()) { process.release(); return; }
    const {playing,button,resume}=inspectPlayer();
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
    } else report(null,!!playing,!!resume?.matched);
    if (process(playing,button,!!proof && proof===token,resume)) onClick();
  }
  const events=["playing","pause","ended","visibilitychange","yt-navigate-finish","fullscreenchange","loadeddata","emptied"];
  events.forEach(event=>document.addEventListener(event,queue,true));
  window.addEventListener("pagehide",process.release);
  document.addEventListener("yt-navigate-start",process.release);
  const poll=setInterval(queue,340);
  queue();
  return {
    confirm:token=>scan(token),
    reduced:process.reduced,
    stop() {
      stopped=true;
      process.release();
      window.removeEventListener("pagehide",process.release);
      document.removeEventListener("yt-navigate-start",process.release);
      clearInterval(poll);
      clearTimeout(timer);
      observer.disconnect();
      events.forEach(event=>document.removeEventListener(event,queue,true));
    }
  };
}
