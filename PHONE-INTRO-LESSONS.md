# Phone intro lessons from TREV's site (to reuse for Diego Yirath)

Setup: React (CRA + craco + Tailwind). Full-screen portal loop, "Tap to enter", a transition video,
then a parallax scroll world. Deployed as Cloudflare Workers static assets.

Where this comes from: TREV's repo (`frontend/src/components/site/journeyEngine.js` + `journeyEngine.css`,
the older `KingdomHome.jsx` + `kingdom.css`, `public/_headers`, `public/index.html`, and the commit
history). Many of these lessons were first learned on Burnell's site (`WorldHome.jsx`) and Soleil's
(`SoleilWorld.jsx`) and carried over. Every value below is the one live on TREV's site.

---

## 0. The layer stack (top to bottom)

| z-index | Layer | Notes |
|---|---|---|
| 36 | `.enterLayer` (fixed, full screen) | catches the tap anywhere, not just on the words |
| 31 | vignette (a small `<canvas>`) | a canvas, not a CSS gradient (Android) |
| 20 | `.hero` (fixed): poster still, loop video, artist photo, trees, frame | lifts away once the transition's first frame is on screen |
| 15 | `.trans` (fixed): transition `<video>` + `.keep` | **sits visible underneath the hero the whole time** |
| below | `.worldStage` | mounted and loading, but `visibility:hidden` until the video ends |

`html` and `body` have a black background (`#0b0c0f` / brand black), so the first paint is black, never white.

---

## 1. Loading with no flashes

### What shows first
1. **Black.** `html, body { background: <brand black> }`, and the hero's own `::before` is solid black until the
   transition plays:
   ```css
   .hero:not(.thru)::before { background: #000 !important; filter: none !important; }
   ```
2. **The poster still (an `<img>`), under the video.** It's the loop's first frame, exported as a JPG, same size.
   ```html
   <div class="box">
     <img class="plate plateStill" alt="">                                  <!-- poster still -->
     <video class="plate hidden" muted loop playsinline autoplay preload="auto"></video>
     ...artist photo, trees...
   </div>
   ```
3. **The whole box fades in (0.6 s) only when both the poster and the artist's cutout have loaded**, so they arrive
   together, never one before the other:
   ```css
   .box { opacity: 0; transition: opacity .6s ease; }
   .box.ready { opacity: 1; }
   ```
   ```js
   let loaded = 0;
   const done = () => { if (++loaded === 2) { box.classList.add("ready"); readyAt = performance.now(); } };
   const p = new Image(); p.onload = done; p.onerror = done; p.src = POSTER;
   const img = new Image(); img.onload = () => { /* place the artist photo */ done(); }; img.src = CUTOUT;
   ```
4. "Tap to enter" rises `ENTER_AFTER_MS = 1800` after the box is ready (CSS: opacity + blur(6px)→0 over 1.6 s).

### The loop video stays invisible until it really plays
```css
.hidden { opacity: 0 !important; }
```
```js
const FRAME_WAIT_MAX_MS = 150;

// A video stays invisible until it's actually playing, so iPhone's play button (shown when autoplay is
// held back, e.g. Low Power Mode) never appears; the still under it shows instead.
function showWhenPlaying(v) {
  v.addEventListener("playing", () => afterFirstFrame(v, () => v.classList.remove("hidden")), { once: true });
}

// Run cb once the video has actually put a frame on screen: a presented frame, playback moving
// past zero, or a short timeout, whichever comes first (iOS doesn't always report frames).
function afterFirstFrame(v, cb) {
  let done = false;
  const go = () => { if (done) return; done = true; v.removeEventListener("timeupdate", onTime); clearTimeout(t); cb(); };
  const onTime = () => v.currentTime > 0 && go();
  v.addEventListener("timeupdate", onTime);
  const t = setTimeout(go, FRAME_WAIT_MAX_MS);
  if (v.requestVideoFrameCallback) v.requestVideoFrameCallback(go);
}

plateStill.src = POSTER + MV;
plate.src = LOOP + MV;
showWhenPlaying(plate);
plate.play().then(() => afterFirstFrame(plate, () => setTimeout(warmUp, 800))).catch(() => {}); // Low Power Mode: the poster stays
```
Note: the loop is revealed by flipping the class (no fade on it); since its first frame equals the poster, the swap is invisible.

### Flashes we saw, and the fix for each
| Flash | Cause | Fix |
|---|---|---|
| Hidden things (the totems' words, "keep scrolling") flashed at load, then faded out | iPhone (WebKit) can start hidden things **shown** on its first style pass and then run their fade-out transition | No transitions at all for the first moments: add `.settling` on the root, remove it 2 frames + 400 ms later (code below) |
| Black flash when the transition handed off to the world | Fading the video out over a world that was still decoding/painting | Decode every world image, then wait 2 `requestAnimationFrame`s + 60 ms before fading (6 s failsafe) |
| Video froze/flashed while the world loaded | The world painted **under** the playing video starved it of memory | World mounted but `visibility:hidden` until the video ends |
| iPhone's ▶ play button over the portal | Autoplay refused (Low Power Mode) | Loop invisible until it plays (above); the poster shows instead |
| Flat-coloured strip behind the iOS 26 status bar / toolbar | Safari paints its bars in the background colour of a **fixed layer touching the screen edge**, or in `theme-color` | No `theme-color` meta; full-screen fixed layers have **no background of their own**, it's on a `::before` inside them |

```js
// nothing may fade on the page's very first frames
root.classList.add("settling");
requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => root.classList.remove("settling"), 400)));
```
```css
.settling *, .settling *::before, .settling *::after { transition: none !important; }

/* iOS 26: backgrounds on ::before, never on the fixed layer itself */
.hero, .worldStage { background: transparent; }
.hero::before, .worldStage::before { content: ""; position: absolute; inset: 0; z-index: -1; background: var(--bg); pointer-events: none; }
.hero.thru::before { background: transparent; }   /* clear once the transition plays, or it covers the video */
```
```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- no theme-color: iOS Safari would paint its status bar and toolbar in it, flat, instead of drawing the page behind them -->
```
The world-handoff fade:
```js
const whenPainted = () => {
  const decodes = [...world.querySelectorAll("img")].map((i) => (i.decode ? i.decode().catch(() => {}) : null));
  Promise.all(decodes).then(() => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(fade, 60))));
};
setTimeout(fade, 6000);  // failsafe
```
The video holds its last frame (= the landing, blurred and dimmed exactly like the world's landing veil) until then,
and fades `opacity .9s` over the identical picture.

---

## 2. The play button on iOS (Low Power Mode, autoplay blocked)

What fixed it, exactly:
1. The loop `<video>` has `muted playsinline autoplay preload="auto"` and starts with `opacity:0 !important` (`.hidden`).
2. It's only un-hidden after the `playing` event **and** a real first frame (`afterFirstFrame` above).
   When Low Power Mode refuses autoplay, `playing` never fires, the video stays invisible, and the poster `<img>`
   under it is what people see. The play button belongs to an invisible element, so it never shows.
3. `plate.play().catch(() => {})`: swallow the refusal; no retry loop.
4. The tap itself is a user gesture, so the transition's `play()` is allowed even in Low Power Mode.

(Older hold-to-enter version, KingdomHome.jsx: a `play()`+`pause()` inside the press gesture "primed" a second video
so a later `play()` worked in Low Power Mode. See "didn't work" below: for the transition it froze the picture, so the
current site never plays-and-pauses the transition.)

---

## 3. Tap to enter: starting the transition reliably

### Before the tap: warm-up (download whole, load only)
Starts 800 ms after the loop's first frame (`WARM_DELAY_MS`), or at 3.5 s regardless (`WARM_FALLBACK_MS`, covers Low Power Mode).
```js
const phone = matchMedia("(pointer: coarse)").matches;
// phones 720p: HEVC (~0.9 MB) where it plays, else H.264 (~1 MB); computers 1080p H.264
const transUrl = A + (phone ? (tv.canPlayType('video/mp4; codecs="hvc1"') ? "trans-720-hevc.mp4" : "trans-720.mp4") : "trans-1080.mp4") + MV;

function warmUp() {
  if (warm) return; warm = true;
  buildWorld();                                   // mounted underneath, visibility:hidden
  const loadIt = () => { tv.preload = "auto"; tv.load(); };   // load ONLY, never play+pause
  fetchAbort = new AbortController(); fetching = true;
  fetch(transUrl, { signal: fetchAbort.signal })
    .then((r) => (r.ok ? r.blob() : Promise.reject()))
    .then((b) => { if (phase !== "hero" || started) return;
                   blobUrl = URL.createObjectURL(b); tv.src = blobUrl; loadIt(); inMemory = true; })
    .catch(() => { if (phase === "hero" && !started && !tv.src) { tv.src = transUrl; loadIt(); } })
    .finally(() => { fetching = false; sound.preload(); });   // the song after: the transition gets the line first
}
setTimeout(warmUp, 3500);
// cleanup: fetchAbort.abort(); URL.revokeObjectURL(blobUrl);
```
Transition markup (starts with no src, `preload="none"`, so it doesn't compete with the loop):
```html
<div class="trans">
  <video class="tv" muted playsinline preload="none" tabindex="-1"></video>
  <div class="keep" hidden></div>
</div>
```

### The tap
```js
const ENTER_WAIT_MS = 4000;
function onEnter() {
  if (leaving) return; leaving = true;
  swapMeToImg();                 // WebGL portrait -> plain <img> in exactly its place (section 4)
  sound.enter(); haptic(15);     // song starts INSIDE the tap so phones allow it
  if (!warm) warmUp();
  const go = (fadeNow) => { enter.classList.add("leave"); if (fadeNow) fadeFrom = performance.now(); playTransition(); };
  if (inMemory) return go(true);
  enter.classList.add("waiting");   // "Tap to enter" breathes (1.6 s pulse) while the ONE download finishes
  const t0 = performance.now();
  const check = () => {
    if (inMemory) return go(true);
    if (!fetching) return go(false);                               // download failed: play from the network
    if (performance.now() - t0 > ENTER_WAIT_MS) return go(false);  // slow connection: play from the network
    setTimeout(check, 100);
  };
  check();
}
enterLayer.addEventListener("click", onEnter);   // a full-screen fixed layer: tap anywhere
```

### Playing it, and lifting the hero only on a real first frame
The transition is **visible underneath the hero**, never hidden: an invisible video isn't drawn on iOS, so it never
reports its first frame. The hero lifts off once the frame is up; since the transition's first frame is the portal
plate exactly (same crop), the swap is invisible.
```js
function playTransition() {
  started = true;
  if (!tv.src) { tv.src = transUrl; tv.preload = "auto"; }
  tv.addEventListener("playing", () => afterFirstFrame(tv, () => {
    if (playing) return; playing = true;
    phase = "trans"; keep.hidden = false;           // the tiny transparent layer goes on (section 4)
    if (!fadeFrom) fadeFrom = performance.now();     // from the network: the artist fades once it's actually playing
    heroEl.classList.add("thru");                    // plate, trees, grade -> visibility:hidden
    plate.pause(); watchStall(); watchFreeze();
  }), { once: true });
  const begin = () => tv.play().catch(() => {
    if (!tv.src.startsWith("blob:")) return fallbackToWorld();
    tv.src = transUrl; tv.play().catch(fallbackToWorld);   // in-memory copy won't play: the network copy, once
  });
  try { tv.currentTime = 0; } catch (e) {}
  begin();
  failsafe = setTimeout(() => { if (!playing) fallbackToWorld(); else enterWorld(); }, 11000);  // FAILSAFE_MS
}
tv.addEventListener("ended", enterWorld);
tv.addEventListener("error", () => { if (phase !== "world" && !playing) fallbackToWorld(); });
```
`fallbackToWorld()` = cross-fade the hero out (0.8 s) straight into the world with the landing shown.
The landing veil begins at `LANDING_AT = 6.0` s of the 8 s video, checked every animation frame (and on `timeupdate`).

### Stalls: two watchdogs + a fresh player
```js
const STALL_MS = 1200;
// 1) the clock: resume if paused; if currentTime hasn't moved for 1.2 s, nudge once; then give up -> world
function watchStall() {
  let lastT = -1, lastMove = performance.now(), kicks = 0;
  stallIv = setInterval(() => {
    const v = recovered || tv;
    if (v.ended) return clearInterval(stallIv);
    const now = performance.now();
    if (v.paused) v.play().catch(() => {});
    if (v.currentTime !== lastT) { lastT = v.currentTime; lastMove = now; }
    if (now - lastMove < STALL_MS) return;
    if (kicks++ < 1) { lastMove = now; try { v.currentTime += 0.001; } catch (e) {} v.play().catch(() => {}); }
    else enterWorld();
  }, 250);
}
// 2) the picture: iPhone can keep the clock running while the picture stops. Compare a 24x24 sample every 300 ms;
//    frozen 0.6 s -> a fresh player over it from the same spot; frozen again -> on to the world
function watchFreeze() {
  const c = document.createElement("canvas"); c.width = c.height = 24;
  const ctx = c.getContext("2d", { willReadFrequently: true }); if (!ctx) return;
  let prev = null, sameSince = 0;
  freezeIv = setInterval(() => {
    const v = recovered || tv;
    if (v.readyState < 2 || v.paused || v.ended) return;
    let px;
    try { ctx.drawImage(v, 0, 0, 24, 24); px = ctx.getImageData(0, 0, 24, 24).data; } catch (e) { return clearInterval(freezeIv); }
    let diff = Infinity;
    if (prev) { diff = 0; for (let i = 0; i < px.length; i += 4) diff += Math.abs(px[i] - prev[i]) + Math.abs(px[i + 1] - prev[i + 1]); }
    prev = px;
    const now = performance.now();
    if (diff > 24) { sameSince = 0; return; }
    if (!sameSince) sameSince = now;
    if (now - sameSince < 600) return;
    if (!recovered) { sameSince = 0; prev = null; recover(v); } else enterWorld();
  }, 300);
}
function recover(v) {                 // a brand-new <video> element over the frozen one
  const t = v.currentTime, nv = document.createElement("video");
  nv.muted = true; nv.playsInline = true; nv.setAttribute("playsinline", ""); nv.preload = "auto";
  nv.className = v.className; nv.style.cssText = v.style.cssText; nv.style.opacity = "0"; nv.src = v.src;
  nv.addEventListener("loadedmetadata", () => { try { nv.currentTime = t; } catch (e) {} nv.play().catch(enterWorld); }, { once: true });
  nv.addEventListener("playing", () => afterFirstFrame(nv, () => { nv.style.opacity = "1"; v.pause(); v.style.visibility = "hidden"; }), { once: true });
  wire(nv);                                     // same timeupdate/ended handlers
  v.parentNode.insertBefore(nv, v.nextSibling);
  recovered = nv;
  clearTimeout(failsafe); failsafe = setTimeout(enterWorld, 11000);
}
```
Everything reads `recovered || tv`, so the rest of the code doesn't care which player is live.

---

## 4. Things drawn over a playing video that didn't show on real phones

| Problem | Fix |
|---|---|
| A bare full-screen video on iPhone can go to a **direct display path that sometimes stops updating** (picture freezes) | **The tiny transparent layer:** an all-but-invisible full-screen div over the video while it plays: `.keep { position:absolute; inset:0; background: rgba(0,0,0,.012); }`, un-hidden when the first frame arrives |
| The artist's WebGL canvas faded with a CSS transition over the video: on iPhone it **held, then cut** | At the tap, swap the WebGL canvas for a plain `<img>` placed exactly where the canvas drew him (same offset + scale), then fade the `<img>` with a CSS transition (500 ms, `FADE_ME_MS`) |
| Fading frame by frame from JS instead: **stalled in Low Power Mode, then dropped in steps** (the page is busy starting the video) | Same fix: a CSS opacity transition, which the compositor runs on its own |
| iOS stops painting video frames inside an **animating/transitioning layer** while the clock keeps running | One transform owner (JS sets `transform` per frame); no CSS animation or transition on anything that **contains** a video |
| Filters animated over a playing video | Reveal with opacity + scale only; nothing animates `filter` or blend modes per frame over the video (the one blur is the landing veil, a single 2 s `filter` transition at the very end) |
| WebGL portrait drew **nothing** on some Android GPUs (and emulators) | Android always gets the plain `<img>` (`?gl=1` forces WebGL for testing) |

The swap + fade:
```js
function swapMeToImg() {
  if (!gl || canvas.hidden) return;   // no WebGL: the photo is already showing
  meImg.style.transform = `scale(${meScale || 1}) translate(${meAt[0].toFixed(2)}px, ${meAt[1].toFixed(2)}px)`;
  meImg.style.opacity = "1"; meImg.hidden = false; canvas.hidden = true;
}
// once the video is playing (fadeFrom set):
swapMeToImg();
void meImg.offsetWidth;   // apply the starting opacity first, so the transition runs
meImg.style.transition = `opacity 500ms ease-out`; meImg.style.opacity = "0";
// then, 500 + 80 ms later and only if playing: heroEl.hidden = true
```
```css
.me, .meImg { transition: none; transform-origin: 50% 100%; will-change: transform; }
```

---

## 5. Caching and deploy

**Cloudflare Workers static assets** (`wrangler.jsonc`):
```jsonc
{ "name": "<site>", "compatibility_date": "2026-08-01",
  "assets": { "directory": "./frontend/build", "not_found_handling": "single-page-application" } }
```
Build `npm run build`, deploy `npx wrangler deploy`. **Every file must be under 25 MiB.**

**`frontend/public/_headers`:**
```
# hashed bundles forever; media for a day (then refreshed in the background); the page itself always checked
/static/*
  Cache-Control: public, max-age=31536000, immutable
/*.webp
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.mp4
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.webm
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.jpg
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.png
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.m4a
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/*.mp3
  Cache-Control: public, max-age=86400, stale-while-revalidate=604800
/index.html
  Cache-Control: no-cache
/
  Cache-Control: no-cache
/fonts/*
  Cache-Control: public, max-age=2592000
```

**Phones keeping old media:** TREV's site doesn't rename files; it puts a version on every media URL and bumps it
whenever a video, the song or a hero still is replaced:
```js
// bump it whenever a video, the song or the hero stills are replaced, or phones keep showing the old files
const MV = "?v=5";
plate.src = "/journey/loop.mp4" + MV;   // poster, cutout, trees, transition, song: all + MV
```
Same trick for favicons (`/favicon.png?v=9`) and the share image (`og-image.jpg?v=1`), since browsers and social apps
cache those hard. Renaming the file also works; the version query is just one line to change.

**Encoding** (fast start matters: the moov atom first):
```
ffmpeg -i in.mov -vf scale=-2:720 -c:v libx264 -crf 26 -preset slow -an -movflags +faststart trans-720.mp4
# + an HEVC copy for phones that play it (tag hvc1 so Safari accepts it):
ffmpeg -i in.mov -vf scale=-2:720 -c:v libx265 -crf 28 -tag:v hvc1 -an -movflags +faststart trans-720-hevc.mp4
```
(TREV's sizes: phone transition ~0.9 MB HEVC / ~1 MB H.264 at 720p; desktop 1080p H.264.)
The HEVC command is the standard recipe, not copied from TREV's repo, which only records the H.264 one.

---

## 6. Other phone-only bugs (cause → fix)

**iPhone**
- **`navigator.vibrate` doesn't exist** → haptic by toggling a hidden iOS 18+ switch inside the tap:
  ```js
  const haptic = (ms) => { if ("vibrate" in navigator) navigator.vibrate(ms); else hapticLabel.click(); };
  ```
  ```html
  <label class="haptic"><input type="checkbox" switch tabindex="-1"></label>
  ```
  ```css
  .haptic { position:fixed; left:-100px; top:0; width:1px; height:1px; opacity:0; pointer-events:none; overflow:hidden; }
  ```
- **`media.volume` is read-only** → fades through a Web Audio GainNode (`createMediaElementSource(song).connect(gain).connect(ctx.destination)`, `linearRampToValueAtTime`).
- **Motion (tilt) permission**: never ask during the entry. Only from a tap on the speaker/menu (`DeviceOrientationEvent.requestPermission()` in a click handler, once).
- **Safari's toolbars jolting the world / collapsing on first scroll** → the page itself never scrolls; the world scrolls
  inside its own fixed frame. Stages are `max(100lvh, 100vh)` tall and measured by their own size, never `innerHeight`;
  copy sits in `100svh`. While the homepage is up, `html, body { overflow: hidden }`.
- **The artist cut off by the bottom toolbar** → frame him in `min(heroHeight, 100svh)`; under the toolbar, a blurred
  continuation of the same photo (`.hero::before { background: var(--heroFill) center bottom / cover; filter: blur(22px) brightness(.8); transform: scale(1.12) }`).
- **iPhone reports its new size a moment after rotation** → `ResizeObserver` on the hero plus `document.fonts.ready`, not just `resize`.
- **Long-press menus / text selection on the hold or tap area** → `touch-action:none; -webkit-user-select:none; user-select:none; -webkit-touch-callout:none;` and `contextmenu` prevented; `-webkit-tap-highlight-color: transparent` on the tap layer.

**Android Chrome** (graphics-memory tile budget runs out → holes, misplaced patches, beige/magenta boxes)
- Painted world layers and big animals drawn as `<canvas>` (whole pictures, outside the tile budget). Measured with a
  squeezed GPU budget: holes on 55–74% of the screen before, 0% after, at 24 and 16 MB.
- Vignette and film grain as small canvases, not full-screen CSS gradients/images.
- **No CSS masks anywhere**: masked shapes drew as beige squares. Bake outlines/shadows/auras into images.
- **No animated `box-shadow`**: drew a magenta box. Pulse with opacity instead.
- Release idle full-screen layers (rain when dry, spotlights, hidden effects): `display:none` / remove when not in use.
- WebGL portrait → plain `<img>` (drew nothing on some GPUs).
- Test links for a phone you can't reproduce: `?lite=1` no animals, `2` no overlays, `3` painted layers not held as
  separate layers, `4` all three, `5` only painted layers; `?lite=info` prints UA, memory, cores, GPU, screen size.

**Both**
- Speed on phones: no slow drift/sheen loops, opacity fades instead of colour/filter fades, the tilt loop runs only while
  tilting, creatures off screen pause their animations (`animation-play-state: paused`). Resting the live world under
  a text section took that scroll from 29 to 60 fps.

---

## Tried, and it did NOT work (don't repeat)

1. **Play+pause the transition to warm it up**: froze its picture partway on iOS. Download whole + `load()` only.
2. **Keeping the transition video hidden** (opacity 0 / visibility hidden) until it plays: iOS never draws it, so it never
   reports its first frame. Keep it visible underneath the hero.
3. **A bare full-screen video with nothing over it**: can freeze on iPhone (direct display path). Add the `rgba(0,0,0,.012)` layer.
4. **CSS transition on the WebGL canvas over the video**: held, then cut on iPhone.
5. **Frame-by-frame JS opacity fade at the tap**: stalled in Low Power Mode, then stepped.
6. **CSS animation/transition on containers of a playing video**: iOS stops painting frames while the clock runs.
7. **Animating filters/blend modes over the playing video.**
8. **Painting the world under the playing video**: starved it of memory, froze it.
9. **Fading the video out before the world was decoded and painted**: black flash.
10. **Letting CSS transitions run on the first frames**: WebKit flashed hidden things, then faded them.
11. **Swapping a video's `src` around on iOS** (older site): fragile. Give each clip its own `<video>`; set the transition's src once (the blob) before the tap.
12. **`theme-color` meta, and backgrounds on edge-touching fixed layers**: iOS 26 paints its bars flat in that colour.
13. **Asking for motion permission during the entry.**
14. **`media.volume` for fades on iOS; `navigator.vibrate` on iOS.**
15. **WebGL on Android; CSS masks on Android; animated box-shadow on Android.**
16. **Starting a second, competing download of the transition on a slow-connection tap**: wait for the one download (up to 4 s), then fall back to the network URL.
