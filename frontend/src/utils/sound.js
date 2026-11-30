// "Kingdom", one player for the whole site, so it keeps playing as people move between pages.
// 70% volume is baked into the file (iPhone ignores .volume). Its bass is a precomputed map (one
// byte per 1/30 s, trev-kingdom-beat.bin): no Web Audio runs, since on iPhone starting Web Audio
// froze the transition video mid-play (Burnell's site).
// Two cuts of it, their fades baked in (iPhone ignores .volume):
//  - the intro (Tap to Enter): the song from the top, faded to silence just before "Welcome to my"
//    (26.75s), at full level from its first moment (no fade in); then, on the very beat where its "kingdom" would land (the drop, 27.47s), the song
//    comes round again from its first beat (the intro's own "kingdom", the same beat: 16 bars at
//    139.75 BPM) and fades slowly away
//  - the lion (his final tap): from 26.55s, rising gradually through "Welcome to my" to full on
//    "K-ingdom", which lands with the bass LION_DROP_S after the tap: the roar
// Each cut has its own player, the lion's loaded ahead, so it starts at once in the tap (swapping one
// player's file makes iPhone start late).
const SRC = "/journey/trev-kingdom-intro.m4a?v=3";   // bump with the file (phones cache it)
// The About story's own song (its "Play audio" card): We Are The I Am, from the top, once (70% level baked in)
const STORY_SRC = "/journey/trev-story-song.m4a?v=1";
let LION_SRC = "/journey/trev-kingdom-lion.m4a?v=5"; const LION_FROM = 26.55;   // (through the hook: it fades out across the breakdown)
export const LION_HOOK_END_S = 28.4;   // into the lion cut: the hook is over (the fade is nearly done)
// the lion's tap starts the cut here, past "Welcome": "...to my K-ingdom", so he roars ~0.4 s after the tap
// (in the gap before "to"; the song's own clock still counts from the cut's start)
export const LION_START_S = 0.55;
export const LION_DROP_S = 0.94;   // into the lion cut: "K-ingdom" and the bass, together (27.49s in the song): the roar
const BEAT_MAP = "/journey/trev-kingdom-beat.bin";
const BEAT_FPS = 30;
export const DROP_AT = 27.47; // seconds into the song: the first bass note (nothing reacts to the beat before it)

let audio = null, lionAudio = null, storyAudio = null, introAfterLion = true;
let started = false;
let beatMap = null;
const subs = new Set();
let beckoning = false;
let mode = "intro", userMuted = false;
let fadeCtx = null;   // (the intro's fade on iPhone, made only when it's needed)   // userMuted: they turned it off at the speaker

function el() {
  if (audio) return audio;
  audio = new Audio();
  audio.preload = "auto";
  audio.loop = true;   // the intro plays on and on (until the lion's tap; and again after his cut)
  audio.src = SRC;
  ["play", "pause", "ended"].forEach((t) => audio.addEventListener(t, emit));
  audio.addEventListener("ended", () => { if (mode === "intro") { started = false; emit(); } });
  fetch(BEAT_MAP).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject())).then((b) => { beatMap = new Uint8Array(b); }).catch(() => {});
  return audio;
}
function lionEl() {
  if (lionAudio) return lionAudio;
  lionAudio = new Audio();
  lionAudio.preload = "auto";
  lionAudio.src = LION_SRC;
  ["play", "pause", "ended"].forEach((t) => lionAudio.addEventListener(t, emit));
  lionAudio.addEventListener("ended", () => { if (!userMuted && introAfterLion) sound.start(); else { mode = "intro"; started = false; emit(); } });   // the hook is over: the intro loops on again (unless the finale ends in silence)
  return lionAudio;
}
function storyEl() {
  if (storyAudio) return storyAudio;
  storyAudio = new Audio();
  storyAudio.preload = "metadata";
  storyAudio.src = STORY_SRC;
  ["play", "pause", "ended"].forEach((t) => storyAudio.addEventListener(t, emit));
  return storyAudio;
}
const cur = () => (mode === "lion" ? lionEl() : mode === "story" ? storyEl() : el());
function emit() { subs.forEach((f) => f()); }

// a slow, cinematic fade: it eases away (gently at first, then settling into silence), not a straight line
const fadeCurve = (t) => { t = Math.min(1, Math.max(0, t)); const e = t * t * (3 - 2 * t); return Math.pow(1 - e, 1.6); };

export const sound = {
  get playing() { const a = mode === "lion" ? lionAudio : mode === "story" ? storyAudio : audio; return !!a && !a.paused; },
  // the About story's song: the card's play / pause (the intro or the lion's song makes way for it)
  get storyPlaying() { return mode === "story" && !!storyAudio && !storyAudio.paused; },
  story() {
    const s = storyEl();
    if (mode === "story" && !s.paused) { s.pause(); userMuted = true; return Promise.resolve(); }
    if (audio) audio.pause(); if (lionAudio) lionAudio.pause();
    mode = "story"; started = true; userMuted = false;
    if (s.ended) { try { s.currentTime = 0; } catch (e) { /* from the top anyway */ } }
    return s.play().catch(() => {});
  },
  get beckoning() { return beckoning && !this.playing; },
  subscribe(f) { subs.add(f); return () => subs.delete(f); },
  // from the very start (Tap to Enter, or the speaker before anything has played)
  start() {
    if (lionAudio) lionAudio.pause(); if (storyAudio) storyAudio.pause();
    mode = "intro";
    const a = el();
    started = true; userMuted = false;
    try { a.currentTime = 0; } catch (e) { /* not loaded yet: it starts at 0 anyway */ }
    return a.play().catch((err) => {
      // refused by the browser: it stays off. Anything else is the network (a slow connection):
      // the tap already unlocked it, so it comes in as soon as enough has loaded.
      if (err && err.name === "NotAllowedError") { started = false; emit(); return; }
      a.addEventListener("canplay", () => { if (started) a.play().catch(() => {}); }, { once: true });
    });
  },
  // Tap to Enter: always ends up playing (from the start if it never has)
  enter() {
    const a = cur();
    if (!started) return this.start();
    if (a.paused) return a.play().catch(() => {});
    return Promise.resolve();
  },
  // the speaker
  toggle() {
    const a = cur();
    if (!started) return this.start();
    if (a.paused) { userMuted = false; return a.play().catch(() => {}); }
    a.pause(); userMuted = true;
    return Promise.resolve();
  },
  // the lion's final tap (call it inside the tap): the song from "...to my" (LION_START_S), so its
  // "kingdom" and the drums land on the roar. Not if they turned the sound off.
  lion() {
    if (userMuted) return;
    const l = lionEl();
    if (audio) audio.pause(); if (storyAudio) storyAudio.pause();
    mode = "lion"; started = true;
    const seek = () => { try { if (l.currentTime < LION_START_S - 0.05) l.currentTime = LION_START_S; } catch (e) { /* from the top, then */ } };
    seek();
    if (l.readyState < 1) l.addEventListener("loadedmetadata", seek, { once: true });   // (not loaded yet: as soon as it can)
    l.play().catch(() => {});   // (refused: the next touch starts it, sound.kick)
  },
  // a touch after the lion's tap: on iPhone only some touches let audio start, so any of them may
  kick() { if (mode === "lion" && lionAudio && lionAudio.paused && !userMuted && lionAudio.currentTime < 1) lionAudio.play().catch(() => {}); },
  // the intro fades away (the bison's final tap). iPhone ignores .volume, so there the fade runs
  // through Web Audio (started in this tap); if that isn't possible, it stops
  fadeIntro(ms = 4500) {
    const a = audio; if (!a || a.paused || mode !== "intro" || a.__fading) return;
    a.__fading = true;
    const done = () => { a.pause(); a.__fading = false; };
    a.volume = 0.999;
    if (a.volume === 0.999) {   // the volume can be set (not iPhone): a straight fade, 100% to 0
      const t0 = performance.now(), step = () => { const t = (performance.now() - t0) / ms;
        if (t >= 1 || mode !== "intro") { done(); a.volume = 1; return; } a.volume = Math.max(0, fadeCurve(t)); requestAnimationFrame(step); };
      return requestAnimationFrame(step);
    }
    // iPhone ignores .volume: the fade runs through Web Audio. It's only switched over once Web Audio
    // is actually running (iPhone wakes it at the end of a touch, not its start), so the song never
    // drops out; it keeps playing at full volume until then, and then fades
    // (the tap that calls this is a touchstart; an iPhone only lets Web Audio wake at the end of a touch,
    // and may simply never answer a wake asked for before that, so the end of this same tap, or any touch
    // after it, is listened for straight away)
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      const ctx = fadeCtx || (fadeCtx = new AC());
      let begun = false;
      const go = () => {
        if (begun) return true;
        if (ctx.state !== "running" || mode !== "intro" || a.paused) return false;
        begun = true; unlisten();
        const g = ctx.createGain(); (a.__src || (a.__src = ctx.createMediaElementSource(a))).connect(g); g.connect(ctx.destination);
        const curve = new Float32Array(64); for (let i = 0; i < 64; i++) curve[i] = fadeCurve(i / 63);
        g.gain.setValueCurveAtTime(curve, ctx.currentTime, ms / 1000);
        // once it's silent: stopped, and straight through again (so the speaker can bring it back at full volume)
        setTimeout(() => { done(); try { a.__src.disconnect(); g.disconnect(); a.__src.connect(ctx.destination); } catch (e) { /* gone */ } }, ms + 60);
        return true;
      };
      const wake = () => {
        if (go()) return;
        try { const p = ctx.resume(); if (p && p.then) p.then(go, () => {}); } catch (e) { /* not now */ }
      };
      const unlisten = () => { window.removeEventListener("touchend", wake, true); window.removeEventListener("click", wake, true); };
      window.addEventListener("touchend", wake, true); window.addEventListener("click", wake, true);
      setTimeout(() => { if (!begun && a.__fading) { unlisten(); done(); } }, 8000);   // never woke: it stops in its own time
      wake();
    } catch (e) { done(); }
  },
  // seconds into the lion cut (null when it isn't the lion cut that's playing, or sound is off)
  lionTime() { return mode === "lion" && lionAudio && !userMuted ? lionAudio.currentTime : null; },
  // the finale takes the sound over: whatever is playing stops (the speaker's mute is kept)
  get muted() { return userMuted; },
  hush() { if (audio) audio.pause(); if (lionAudio) lionAudio.pause(); if (storyAudio) storyAudio.pause(); },
  setBeckon(on) { beckoning = on; emit(); },
  // the lion's tap plays this instead of the lion's cut (the finale video's own edit of the song,
  // which starts the same way: "Welcome to my", the K at LION_DROP_S)
  // whether the intro comes back once the lion's song has played out (not after the finale video:
  // its song fades away under the card)
  setIntroAfterLion(on) { introAfterLion = on; },
  setLionSrc(src) {
    if (src === LION_SRC) return;
    LION_SRC = src;
    if (lionAudio && mode !== "lion") { lionAudio.src = src; lionAudio.load(); }
  },
  // start downloading the song ahead of the tap (after the transition has its turn)
  preload() { el(); lionEl(); },
  // 0..1: how hard the bass is hitting right now (0 before the drop, or when it isn't playing)
  beat() {
    if (!lionAudio || lionAudio.paused || !beatMap || mode !== "lion") return 0;   // (the intro never reaches the drop)
    const t = lionAudio.currentTime + LION_FROM;
    if (t < DROP_AT) return 0;
    return (beatMap[Math.floor(t * BEAT_FPS)] || 0) / 255;
  },
};

// Phone tilt (Burnell's useTilt): how far the phone is tilted from the way it's being held, x and y
// each -1..1, the resting angle slowly re-centring. iPhone only gives motion after asking, from
// inside a tap: the speaker (when turning the sound on) and the menu button call requestMotion(), never
// "Tap to Enter" (the dialog would interrupt the transition). Android needs no permission.
const RANGE_DEG = 7, RECENTER = 0.004;   // (full effect at 7° of tilt: more responsive)
export const tilt = { x: 0, y: 0, live: false };
let base = null, listening = false, asked = null;
function onOrient(e) {
  if (e.gamma == null || e.beta == null) return;
  tilt.live = true;
  if (!base) base = { g: e.gamma, b: e.beta };
  base.g += (e.gamma - base.g) * RECENTER; base.b += (e.beta - base.b) * RECENTER;
  tilt.x = Math.max(-1, Math.min(1, (e.gamma - base.g) / RANGE_DEG));
  tilt.y = Math.max(-1, Math.min(1, (e.beta - base.b) / RANGE_DEG));
}
function listen() { if (listening) return; listening = true; window.addEventListener("deviceorientation", onOrient); }
export function requestMotion() {
  const D = typeof window !== "undefined" && window.DeviceOrientationEvent;
  if (!D) return Promise.resolve(false);
  if (typeof D.requestPermission !== "function") { listen(); return Promise.resolve(true); }
  if (!asked) asked = D.requestPermission().then((r) => { if (r === "granted") listen(); return r === "granted"; }).catch(() => false);
  return asked;
}
if (typeof window !== "undefined") {
  const D = window.DeviceOrientationEvent;
  if (D && typeof D.requestPermission !== "function") listen();   // Android: start right away
}
