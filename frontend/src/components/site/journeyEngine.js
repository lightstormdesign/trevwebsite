// TREV's journey, as plain DOM so it can run frame by frame without React re-rendering:
//   hero  — the Sedona loop (birds from the first second; the background itself never moves) with
//           TREV's real cutout on top, leaning toward the pointer / phone tilt for the depth
//   enter — a tap anywhere: the song starts (from 0.0 unless it's already playing) and the
//           transition plays at once: the camera tilts down to a rain puddle and dives into the
//           painted world, while TREV's real photo fades out over it (the artist is never in the AI
//           video itself). iPhone's motion access is only ever asked by the speaker, never here.
//   world — the video ends exactly on the world's landing frame. From LANDING_AT (6s) into the 8s
//           video it blurs and dims (to exactly the world's landing veil) while the sword, the
//           headline and the bio rise in over it (Burnell's landing). Scrolling lifts the veil and
//           descends through the world, which leans with the phone's tilt (Burnell's), and near the
//           end TREV's story takes over. After the song's drop, the sword and a soft light follow the bass.
// mountJourney(root, { start: "hero" | "world", navigate }) builds it inside `root` and returns a cleanup.
// The song and the speaker live outside it (utils/sound.js, SoundButton.jsx), so they carry across pages.
//
// iPhone lessons carried over from Burnell's site (WorldHome.jsx):
// - the transition is downloaded whole into memory once the hero is up, and only load()ed, never
//   played-and-paused to warm it up (that froze its picture partway on iOS);
// - it sits visible underneath the hero, which only lifts once a frame is actually on screen
//   (an invisible video isn't drawn on iOS, so it never reports its first frame);
// - an all-but-invisible layer sits over it while it plays (a bare full-screen video can go to a
//   direct display path that sometimes stops updating);
// - the world is mounted and loading underneath but not painted until the video ends (painted under
//   the video it starved it of memory and froze it); the video holds its last frame, blurred and
//   dimmed like the landing, until the layers are in, then fades out over the identical picture;
// - stall + frozen-picture watchdogs: resume, kick once, swap in a fresh player, else go on to the
//   world rather than sit on a frozen frame; and a failsafe timeout;
// - the beat is a precomputed map (no Web Audio), and it only moves opacity/transform: no filters
//   or blend modes change per frame.
// And from Soleil's (SoleilWorld.jsx): the page itself never scrolls. The world scrolls inside its
// own fixed frame, so Safari's toolbars never collapse and nothing jumps on the first scroll; the
// stages are max(100lvh, 100vh) tall and are measured by their own size, never the live window
// height; the copy sits in 100svh (what's visible with the toolbars showing); the vignette.
import { sound, tilt, requestMotion, LION_DROP_S, LION_START_S } from "@/utils/sound";
import { LAYLO_URL } from "@/data/site";
import { createFinale, FINALE } from "./finale";

const A = "/journey/";
// Cache-buster for re-encoded media (Burnell's MEDIA_V): bump it whenever a video, the song or the
// hero stills are replaced, or phones keep showing the old files.
const MV = "?v=5";

const HERO_SETS = {
  desktop: { w: 1920, h: 1740, video: "trev-hero-desktop.mp4", poster: "trev-hero-desktop-poster.jpg",
             cut: { src: "trev-hero-cutout-desktop.webp", x: 580, y: 927, w: 923, h: 813 }, headX: 966, fx: 0.5, fy: 0.8,
             face: [930, 1255, 190, 280] },   // his face (with beard): centre and radii, in the frame's pixels
  mobile:  { w: 1080, h: 1920, video: "trev-hero-mobile.mp4", poster: "trev-hero-mobile-poster.jpg",
             cut: { src: "trev-hero-cutout-mobile.webp", x: 91, y: 1023, w: 989, h: 897 }, headX: 516, fx: 0.48, fy: 0.55,
             face: [470, 1380, 215, 320] },
};
const ENTER_AFTER_MS = 1800;   // "Tap to enter" rises this long after the portal is up
const ME_PX = 20;           // screen px TREV (the whole cutout, rigid: never stretched or scaled) shifts at full tilt;
                            // the background never moves, so he reads in front of it
const MARGIN = 70;
const ME_SCALE = 0.03;
const TREE_SCALE = 0.018;   // the portal trees: how much they grow as he comes in
const ME_SIDE = 0.6, ME_MOVE_S = 20, ME_PAUSE_S = 5;   // sideways reach (x ME_PX) at his nearest, mostly toward you; each move 20s (left, then right), a 5s pause after each
const FADE_ME_MS = 500;     // TREV's real photo fades out over the playing transition
// phones get 720p (Burnell's phone size): HEVC 0.9MB where it plays, else H.264 1MB; computers 1080p H.264
const TRANS = { hevc: "trev-transition-720-hevc.mp4", h264Phone: "trev-transition-720.mp4", h264: "trev-transition-mobile.mp4", w: 1080, h: 1920 };
const LANDING_AT = 6.0;     // seconds into the transition when the veil + copy begin (all in by the 8s end)
const WARM_DELAY_MS = 800, WARM_FALLBACK_MS = 3500;
const STALL_MS = 1200, FAILSAFE_MS = 11000, FRAME_WAIT_MAX_MS = 150;
const DESK_GROW_S = 1.2;      // (desktop, before: the phone video grew to full screen over this long)
const DESK_HEAD_X = 0.7;      // desktop hero: TREV's head this far across the screen (the wordmark and Click to enter on the left)
const DESK_SNAP_FADE_S = 2.4; // desktop transition: the dark behind the T gives way over this long
const DESK_PLATE_FY = 0.52;   // desktop (Soleil's way): the phone plate fills the screen edge to edge, this far down at mid-screen
const ENTER_WAIT_MS = 4000;  // on a slow connection, how long a tap waits for the transition to be in memory

const CANVAS = { w: 941, h: 1672 };
const DESK_FOCUS = [430, 1130], DESK_BUILD = 0.6, DESK_PAN_FROM = 0.52;   // (wide screens: worldFit)
const SUN_SKY_Y = 716, SUN_R = 26, RIDGE_Y = 357;
const DESCENT_SVH = 236, SCROLL_EASE = 5, PART_RANGE = 0.9;
// Burnell's tilt (WorldHome.jsx): canvas px of shift at full tilt; far layers slide one way and
// near ones the other, around the middle distance. The sword leans a little less than his emblem.
const TILT_X = 95, TILT_Y = 62, TILT_EASE = 0.12, CLOUD_TILT = 0.6, SWORD_TILT = 0.7;
const LAYERS = [
  { key: "sky",        w: 941,   x: 0,     y: -290,  from: [0, -120],  span: [0, 1],    depth: 0.04 },
  { key: "mountains",  w: 941,   x: 0,     y: 5,     from: [0, 634],   span: [0, 1],    depth: 0.1 },
  { key: "falls",      w: 941,   x: 0,     y: 160,   from: [0, 1094],  span: [0, 1],    depth: 0.18 },
  { key: "forest",     w: 941,   x: 0,     y: 45,    from: [0, 1150],  span: [0.05, 1], depth: 0.28 },
  { key: "river",      w: 941,   x: 0,     y: 425,   from: [0, 1400],  span: [0.1, 1],  depth: 0.4 },
  { key: "bison",      w: 127,   x: 406.9, y: 900.8, from: [0, 1400],  span: [0.1, 1],  depth: 0.4 },
  { key: "foreground", w: 941,   x: 0,     y: 200,   from: [0, 900],   span: [0.25, 1], depth: 0.7 },
  { key: "aspens",     w: 941,   x: -40,   y: 0,     from: [-275, 0],  span: [0, 1],    depth: 0.7 },
  { key: "juniper",    w: 799.9, x: 210,   y: 251,   from: [355, 0],   span: [0, 1],    depth: 0.7 },
];
const CLOUDS = [ // the big one keeps the sun covered at the landing, so nothing competes with the sword
  { src: "burnell-world-cloud-medium.webp", after: "sky", w: 1061, x0: 200, y0: 300, dir: -1, op: 0.97, spd: 0.32, depth: 0.25 },
  { src: "burnell-world-cloud-large.webp", after: "sky", w: 660, x0: 720, y0: 440, dir: 1, op: 0.97, flip: true, spd: 0.15, depth: 0.5 },
  { src: "trev-cloud-d.webp", ar: 0.413, after: "mountains", w: 470, x0: 330, y0: 560, dir: -1, op: 0.97, spd: 0.54, depth: 0.35 },
  // (in the transition's last frame, so it's there at the handoff; it fades out once the world is in)
  { src: "trev-cloud-b.webp", ar: 0.5, after: "mountains", w: 520, x0: 860, y0: 585, dir: 1, op: 0.9, spd: 0.37, depth: 0.35, leaves: true },
  { src: "trev-cloud-a.webp", ar: 0.457, after: "foreground", w: 520, x0: 560, y0: 690, dir: 1, op: 0.95, flip: true, spd: 0.83, depth: 1 },
];
const RIM = { x: 194, y: 302, w: 447 };
const CLOUD_LEAVE_S = [1.5, 3];
const VIG_LANDED = 0.85, VIG_BOTTOM = 0.15;   // the leaving cloud starts to go this long after the world opens, over this long
const wrap = (v, lo, hi) => lo + ((((v - lo) % (hi - lo)) + (hi - lo)) % (hi - lo));

// Alive (as on Burnell's world): Burnell's swallows (his far flock, a second group, a near pair),
// then TREV's doves; a bluebird still on the juniper's lower limb until it's tapped (then it flies
// off, and is back a while later); Burnell's butterfly
// wandering over the flowers, one landed on the cactus flower (tap: it flutters about) and a small
// one far off; Burnell's golden aspen leaves tumbling down (once the trees are in); the falls running, mist breathing at their feet, glints on the pool and motes of
// light drifting up through the sun. Each lives in the coordinates
// of the layer it's part of (so it rides with that layer through the descent and the tilt), or, for
// `free` ones, in the canvas at its own depth. pose(t, p): where it is at time t (s) and descent p,
// or null when it's off stage. Kept light: small images moved and turned only; the flapping,
// fluttering, flowing, breathing and twinkling are CSS animations.
const FAR_FLOCK = [[0, 0], [-56, -22], [-56, 24], [-112, -42], [-110, 46]];   // Burnell's, exactly
const SECOND_FLOCK = [[0, 0], [-56, -22], [-56, 24]];   // (3, not 4: fewer birds on screen at once)
const NEAR_FLOCK = [[0, 0], [95, -34]];
// TREV's white doves: a third flock, first crossing ~12s after the world opens (after Burnell's
// swallows have been through), then every 36s
const DOVE_FLOCK = [[0, 0], [-62, -26], [-70, 30]];
const DOVES_AT_S = 12, DOVES_EVERY_S = 45, DOVES_CROSS_S = 14;
// flap pairs (two frames drawn eye on eye) and their sizes
const FLYER = { swallow: [1, 0.75], dove: [260, 213], bluebird: [240, 218] };
// Burnell's falling aspen leaves, exactly (his LEAVES: leaf, layer it falls behind, depth, width, x,
// start offset, phase); his meadow / forest-far are TREV's foreground / forest
const LEAVES = [
  [4, "foreground", 1, 120, 180, 0, 0], [2, "foreground", 1, 105, 760, 1100, 2.1],
  [1, "forest", 0.6, 78, 560, 400, 4.2], [3, "forest", 0.6, 70, 250, 1500, 1.3],
  [4, "mountains", 0.35, 46, 700, 900, 3.3], [3, "mountains", 0.35, 42, 330, 200, 5.1],
];
const OWL = { x: 166, y: 482, w: 71 };   // on the aspens' branch, halfway up the grove (aspens layer coordinates)
const PERCH = { x: 580, y: 627, w: 106 }; // the bluebird, on the juniper's lower branch (where she began)
// The lolo (the Madagascan sunset moth, a totem): it begins as a cocoon hanging from the juniper's
// upper branch; tapped, the cocoon pulses gold and splits, the moth unfolds its wings as light sweeps
// across them, then settles on the branch (juniper coordinates). After that a tap sends it fluttering.
const COCOON_AT = [583, 1025], COCOON_W = 120;
const HATCH_OFF = [-21, -17];   // the moth unfolds from the middle of the cocoon's body (measured on screen)   // hanging from the juniper's lowest branch, over the water
const BUTTERFLY_FLY_S = 9, HATCH_S = [1.3, 2.4];   // [unfolding, gliding down to the water]
// where Burnell's big butterfly used to wander, over the water (juniper coordinates), and its rest
// on the cactus flower once the lion forms (the roar sends it up from there)
// (the right side of the river, clear of the salmon's pool on the left)
const mothWander = (t) => ({ x: 440 + 55 * Math.sin(t * 0.55) + 16 * Math.sin(t * 1.7), y: 985 + 32 * Math.sin(t * 0.85), rot: 10 * Math.cos(t * 0.55),
  scale: 1 + 0.16 * Math.sin(t * 0.37 + 1) });   // drifting nearer and farther
const MOTH_REST = [565, 914];
const MOTH_ROAR_GROW = 0.6;
// The roar's scatter flights (bluebird, lolo) run at this speed, so at the finale's first frame (0.9 s in)
// the bluebird is just above and right of the lion and the lolo just right of him, as in the start frame
const ROAR_FLIGHT_K = 0.5;   // the roar sends the lolo up toward the camera: this much bigger (the finale flies past it)   // on the rocks right of the river, mid-frame: at the finale frame the roar has lifted it beside the lion
// its flight's wide loop swings out to the right, away from the lion (it used to swing left, across
// him). The roar's flight keeps its old path until the reference frame (0.9 s after the roar, where it
// sits just right of him), then bends off to the right the same way
const MOTH_REF_D = 0.9 * ROAR_FLIGHT_K;
const mothLeft = (d) => -150 + 150 * Math.cos(d * 0.8), mothRight = (d) => 90 * (1 - Math.cos(d * 0.8));
const mothLoopX = (d, roar) => (!roar ? mothRight(d) : d <= MOTH_REF_D ? mothLeft(d) : mothLeft(MOTH_REF_D) + mothRight(d) - mothRight(MOTH_REF_D));
const OWL_LOOK_MS = 600, OWL_HOLD_MS = 4200;
// One beat at a time, on the world's clock (T, seconds since the world opened), every 15s: the near
// flock crosses (every other beat).
const BEAT_S = 15, FLOCK_S = [0, 11], PUSHUP_S = [12, 13.2];
const inBeat = (T, [a, b]) => { const s = ((T % BEAT_S) + BEAT_S) % BEAT_S; return s >= a && s < b; };
// The salmon (a totem): once every SALMON_EVERY_S, when the near flock isn't crossing, a glint on the
// pool, then it leaps (rising, peak, diving poses) and is swallowed back under; tap it mid-leap to
// catch it. It's drawn in a window whose bottom edge is the water's surface (river coordinates).
const POOL = { x: 180, y: 606, w: 520, h: 270 },   /* its surface (y + h, river coordinates) lies in the open pool */ SALMON_AT = 12.5, SALMON_EVERY_S = 15,   /* leaps at 12.5s and 27.5s of each 30s: never while the near flock crosses (0-11s) */ SALMON_LEAP_S = 1.6;
const SALMON_X = [106.8, 409.3], SALMON_DEPTH = 40, SALMON_RISE = 432, SALMON_W = 120;   /* a smaller fish (~110 long), a longer, low leap: out of the pool at x 318, over the rock, back in at 558 (~2 body lengths), peaking ~68 above the surface */   // a low leap (60 above the surface): out of open water, back into open water
const SALMON_SURF_U = (1 - Math.sqrt(1 - 4 * SALMON_DEPTH / SALMON_RISE)) / 2;
const salmonU = (T) => { const s = ((T % SALMON_EVERY_S) + SALMON_EVERY_S) % SALMON_EVERY_S; return (s - SALMON_AT) / SALMON_LEAP_S; };
// the roar makes the salmon leap once on its own clock (c.roarAt), peaking at the finale's first frame
const leapU = (c, t, T) => (c.roarAt ? (t - c.roarAt) / SALMON_LEAP_S : salmonU(T));
const ROAR_LEAP_S = 0.9 - SALMON_LEAP_S / 2;   // leap starts this long after the roar: top of the arc at the finale's first frame (FINALE_AFTER_MS)
// the bison's abundance: flowers that bloom in the grass around its hooves when it's called
// ([x %, y % of the ground ring, size, delay s, petal colour])
const BLOOMS = [[0, 64, 1, .35, "#fff6e6"], [14, 26, .8, .5, "#ffe2a8"], [30, 84, 1.1, .2, "#fff6e6"], [46, 14, .75, .65, "#ffd9e4"],
  [60, 90, 1, .3, "#fff6e6"], [76, 28, .9, .55, "#ffe2a8"], [92, 74, 1.05, .25, "#ffd9e4"], [106, 42, .8, .7, "#fff6e6"],
  [-16, 36, .75, .8, "#ffe2a8"], [118, 70, .75, .75, "#fff6e6"], [22, 56, .7, .9, "#ffd9e4"], [72, 60, .75, .95, "#ffe2a8"],
  [-26, 74, .65, 1, "#fff6e6"], [128, 30, .65, 1.05, "#ffd9e4"]];
const BLOOM_SVG = '<svg viewBox="-12 -12 24 24"><g>' + Array.from({ length: 5 }, (_, i) =>
  `<ellipse rx="3.4" ry="6" cy="-5.6" transform="rotate(${i * 72})" fill="var(--c)" stroke="rgba(214,170,90,.7)" stroke-width=".5"/>`).join("")
  + '</g><circle r="2.6" fill="#f2b84a"/><circle r="1.2" fill="#fff3c4"/></svg>';
// the owl's sight: one continuous Flower of Life, every circle joined (radius 20px on a triangular lattice of
// spacing 20px, the same circles and line as before), tiled seamlessly with a lattice point at the tile's centre
const FLOWER_TILE = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"20\" height=\"34.641\" viewBox=\"-10.0 -17.321 20 34.641\"><g fill=\"none\" stroke=\"#ffd27a\" stroke-width=\"1.2\"><circle cx=\"-20.000\" cy=\"-34.641\" r=\"20\"/><circle cx=\"0.000\" cy=\"-34.641\" r=\"20\"/><circle cx=\"20.000\" cy=\"-34.641\" r=\"20\"/><circle cx=\"-30.000\" cy=\"-17.321\" r=\"20\"/><circle cx=\"-10.000\" cy=\"-17.321\" r=\"20\"/><circle cx=\"10.000\" cy=\"-17.321\" r=\"20\"/><circle cx=\"30.000\" cy=\"-17.321\" r=\"20\"/><circle cx=\"-20.000\" cy=\"0.000\" r=\"20\"/><circle cx=\"0.000\" cy=\"0.000\" r=\"20\"/><circle cx=\"20.000\" cy=\"0.000\" r=\"20\"/><circle cx=\"-30.000\" cy=\"17.321\" r=\"20\"/><circle cx=\"-10.000\" cy=\"17.321\" r=\"20\"/><circle cx=\"10.000\" cy=\"17.321\" r=\"20\"/><circle cx=\"30.000\" cy=\"17.321\" r=\"20\"/><circle cx=\"-20.000\" cy=\"34.641\" r=\"20\"/><circle cx=\"0.000\" cy=\"34.641\" r=\"20\"/><circle cx=\"20.000\" cy=\"34.641\" r=\"20\"/></g></svg>";
const FLOWER_TILE_WH = [20, 34.641];
const GLINTS = [[300, 865], [450, 875], [600, 865], [420, 1035]];
const CREATURES = [
  // Burnell's far flock, exactly as on his world
  ...FAR_FLOCK.map(([dx, dy], i) => ({ kind: "bird", bird: "swallow", layer: "mountains", w: 44, flap: 0.3 + i * 0.035,
    pose: (t) => { const u = (t / 34 + 0.12) % 1; return { x: -140 + u * 1240 + dx, y: 250 + dy + 7 * Math.sin(t * 1.1 + i) }; } })),
  // the second group: enters the sky as the world opens, a little lower
  ...SECOND_FLOCK.map(([dx, dy], i) => ({ kind: "bird", bird: "swallow", layer: "mountains", w: 40, flap: 0.32 + i * 0.035,
    pose: (t, p, c, T) => { const u = (T / 42.5 + 0.1) % 1; return { x: -140 + u * 1240 + dx, y: 340 + dy + 7 * Math.sin(t * 1.2 + i) }; } })),
  ...NEAR_FLOCK.map(([dx, dy], i) => ({ kind: "bird", bird: "swallow", flip: true, layer: "forest", w: 84, flap: 0.26 + i * 0.04,
    pose: (t, p, c, T) => { const u = ((T % (2 * BEAT_S)) - FLOCK_S[0]) / (FLOCK_S[1] - FLOCK_S[0]); if (u < 0 || u > 1) return null;
      return { x: 1150 - u * 1500 + dx, y: 300 + dy + 10 * Math.sin(t * 1.5 + i) }; } })),
  ...DOVE_FLOCK.map(([dx, dy], i) => ({ kind: "bird", bird: "dove", layer: "mountains", w: 56, flap: 0.42 + i * 0.04,
    pose: (t, p, c) => {
      if (!c.t0) c.t0 = t;   // the world's own clock
      const s = t - c.t0 - DOVES_AT_S; if (s < 0) return null;
      const u = (s % DOVES_EVERY_S) / DOVES_CROSS_S; if (u > 1) return null;
      return { x: -160 + u * 1260 + dx, y: 390 + dy - 60 * u + 8 * Math.sin(t * 1.2 + i) };
    } })),
  { kind: "falls", layer: "falls", x: 318, y: 440, w: 297, h: 372, pose: () => ({ x: 318, y: 440 }) },
  ...[[455, 565, 170, 0], [535, 805, 210, 2.2], [335, 748, 90, 4.1]].map(([x, y, w, d]) =>
    ({ kind: "mist", layer: "falls", w, delay: d, pose: () => ({ x, y }) })),
  ...GLINTS.map(([x, y], i) => ({ kind: "glint", layer: "river", w: 16 + (i % 3) * 5, delay: (i * 0.77) % 3.4, pose: () => ({ x, y }) })),
  { kind: "butterfly", layer: "forest", w: 30, pose: (t) => ({ x: 650 + 70 * Math.sin(t * 0.55 + 2.1) + 20 * Math.sin(t * 1.7 + 2.1),
    y: 1000 + 30 * Math.sin(t * 0.85 + 4.2), rot: 10 * Math.cos(t * 0.55 + 2.1) }) },
  { kind: "cocoon", layer: "juniper", w: COCOON_W, pose: (t, p, c) => (c.gone ? null : { x: COCOON_AT[0], y: COCOON_AT[1] }) },
  { kind: "butterfly", landed: true, layer: "juniper", w: 110, pose: (t, p, c) => {
    if (!c.emerged) {
      if (!c.hatchAt) return null;
      const d = t - c.hatchAt;
      if (d < HATCH_S[0]) return { x: COCOON_AT[0] + HATCH_OFF[0], y: COCOON_AT[1] + HATCH_OFF[1], scale: 0.55 + 0.45 * smooth(d / HATCH_S[0]), flying: false };
      const u = (d - HATCH_S[0]) / HATCH_S[1], e = smooth(u), w = mothWander(t);
      if (u >= 1) { c.emerged = true; c.el.classList.remove("unfolding"); return { ...w, flying: true }; }
      const hx = COCOON_AT[0] + HATCH_OFF[0], hy = COCOON_AT[1] + HATCH_OFF[1];
      return { x: hx + (w.x - hx) * e, y: hy + (w.y - hy) * e - 60 * Math.sin(Math.PI * e),
        rot: w.rot * e, flying: u > 0 };
    }
    // free, it drifts over the water; once the lion forms it comes to rest on the cactus flower
    const base = c.home ? { x: MOTH_REST[0], y: MOTH_REST[1], rot: 0, scale: 1 } : mothWander(t);
    if (c.returnAt) {
      const u = (t - c.returnAt) / RETURN_S;
      if (u >= 1 || u < 0) c.returnAt = 0;
      else { const e = smooth(u); return { x: base.x + c.fromDx * (1 - e), y: base.y + c.fromDy * (1 - e), flying: true }; }
    }
    const d = c.flyAt ? (t - c.flyAt) * (c.roarFly ? ROAR_FLIGHT_K : 1) : -1;   // (the roar's flight is slower: see ROAR_FLIGHT_K)
    if (d < 0 || d > BUTTERFLY_FLY_S) { c.flyAt = 0; c.roarFly = false; return { ...base, flying: !c.home }; }
    const e = smooth(d / 1.2) * smooth((BUTTERFLY_FLY_S - d) / 1.5);   // lifts off, loops wide, comes back down
    return { x: base.x + e * (mothLoopX(d, c.roarFly) + 40 * Math.sin(d * 2.3)),
      y: base.y - e * (130 + 60 * Math.sin(d * 1.3)), rot: base.rot + e * 12 * Math.cos(d * 0.9), flying: true,
      scale: base.scale * (c.roarFly ? 1 + MOTH_ROAR_GROW * smooth(d / 0.45) : 1 + e * (0.05 + 0.08 * Math.sin(d * 0.9 + 2.2))) };   // its loop swings toward the camera (the roar sends it right up close) and back
  } },
  ...LEAVES.map(([n, after, depth, w, x0, off, ph]) => ({ kind: "leaf", src: `trev-world-bleaf-${n}.webp`, after, depth, w,
    pose: (t, p) => ({
      x: x0 + 70 * Math.sin(t * 0.5 + ph) + 25 * Math.sin(t * 1.3 + ph * 2),
      y: wrap(off + t * (45 + 95 * depth) - p * (250 + 650 * depth), -220, 1890),
      rot: 30 * Math.sin(t * 0.7 + ph) + ph * 40,
      flip: Math.cos(t * (1.1 + 0.4 * depth) + ph),
      op: (depth < 0.5 ? 0.85 : 1) * smooth((p - 0.45) / 0.2),   // only once the trees have come in
    }) })),
  { kind: "perch", layer: "juniper", w: PERCH.w, pose: (t, p, c) => {
    if (c.returnAt) {   // called home (the lion's moment): flies in from the right onto its branch
      const u = (t - c.returnAt) / RETURN_S;
      if (u >= 1 || u < 0) c.returnAt = 0;
      else { const e = smooth(u); return { x: PERCH.x + 430 * (1 - e), y: PERCH.y - 170 * (1 - e) - 40 * Math.sin(Math.PI * e), flying: true, face: -1, scale: 0.7 + 0.3 * e }; }
    }
    const d = c.flyAt ? (t - c.flyAt) * (c.roarFly ? ROAR_FLIGHT_K : 1) : -1;   // (the roar's flight at half speed: it matches the finale video's first frame, should it come back)
    if (d < 0) return { x: PERCH.x, y: PERCH.y, flying: false };
    if (d < 2.6) { const e = Math.pow(d / 2.6, 1.5);
      // depth: she banks toward the camera as she goes, growing, then pulls away into the sky
      return { x: PERCH.x - 760 * e, y: PERCH.y - 420 * e + 22 * Math.sin(d * 9) * (1 - e), flying: true, face: -1, scale: 1 + 0.35 * Math.sin(Math.PI * Math.min(1, e * 1.25)) }; }
    if (d < 18) return null;
    if (d > 19) { c.flyAt = 0; c.roarFly = false; }       // back on its branch
    return { x: PERCH.x, y: PERCH.y, flying: false, op: Math.min(1, d - 18) };
  } },
  { kind: "owl", layer: "aspens", w: OWL.w, pose: () => ({ x: OWL.x, y: OWL.y }) },
  { kind: "aspen", layer: "aspens", w: 230, pose: () => ({ x: 120, y: 800 }) },
  { kind: "salmon", layer: "river", w: POOL.w, pose: (t, p, c, T) => {
    const u = leapU(c, t, T);
    if (u < -0.55 || u > 1) return null;
    return { x: POOL.x, y: POOL.y, u };
  } },
  // the glint before it breaks the surface, and the splash where it goes in and comes out
  ...[[-0.5, SALMON_X[0]], [SALMON_SURF_U, SALMON_X[0] + (SALMON_X[1] - SALMON_X[0]) * SALMON_SURF_U],
    [1 - SALMON_SURF_U, SALMON_X[0] + (SALMON_X[1] - SALMON_X[0]) * (1 - SALMON_SURF_U)]].map(([at, x], i) =>
    ({ kind: "splash", layer: "river", w: i ? 120 : 70, glint: !i, pose: (t, p, c, T) => {
      const r = (leapU(c, t, T) - at) * SALMON_LEAP_S / (i ? 1.1 : 0.7);
      if (r < 0 || r > 1) return null;
      return { x: POOL.x + x, y: POOL.y + POOL.h, scale: i ? 0.25 + 0.95 * r : 0.6 + 0.6 * Math.sin(Math.PI * r), op: i ? (1 - r) * 0.9 : Math.sin(Math.PI * r) };
    } })),
  { kind: "roarwave", layer: "bison", w: 150, pose: () => ({ x: 110, y: -2 }) },                // behind the lion
  { kind: "lion", layer: "bison", w: 156.5, pose: () => ({ x: 66, y: 54 }) },
  { kind: "roarwave", layer: "bison", top: true, over: true, w: 150, pose: () => ({ x: 110, y: -2 }) },   // faint, over him
  { kind: "rainbow", layer: "falls", w: 760, pose: () => ({ x: 470, y: 470 }) },
  ...[[330, 880], [470, 900], [600, 870], [400, 1030], [540, 960]].map(([x, y], i) =>
    ({ kind: "ripple", layer: "river", w: 70, delay: i * 0.45, pose: () => ({ x, y }) })),
  ...Array.from({ length: 3 }, (_, i) => ({ kind: "mote", after: "foreground", depth: 0.7, w: 7 + (i % 3) * 3, delay: i * 0.6,
    pose: (t, p) => ({ x: 120 + ((i * 263) % 700) + 22 * Math.sin(t * 0.4 + i), y: wrap(1500 - ((i * 397) % 1300) - t * 14 - p * 500, 150, 1650) }) })),
];
const BISON_TAP_S = 4, BISON_UP_MS = 4000;   // its first tap: head up this long (never to you), then back to grazing      // a tap lights the bison's aura this long (Burnell's deer: TAP_S)
// Flower of Life centres: a hexagonal lattice of circles out to three rings (as on Burnell's deer)
// (the Flower of Life round each animal is now a baked image: public/journey/trev-aura-geo-*.webp)

// TREV's story (the About copy, his own words): an opening, a prologue and nine chapters, read as an ordinary
// scrolling page over a still, softened painting of the world (the live world rests while you read).
// mode: "a" editorial (photo beside the words on a desktop) | "b" cinematic (larger, parallax or a push-in) |
// "quiet" (small or no photo, centred, still). lay: "left"/"right" (the photo's side on a desktop) or "stack".
// mood: the light behind it (aboutBg). Body lines: text, { em } (a held line), { reveal } (the story pauses on it),
// { statement }, { quote, cite }.
const STORY = [
  { kind: "open", eyebrow: "About", title: "My Story", media: "story-00-heart.webp", w: 1400, h: 933, pos: "44% 55%", mood: "open",
    alt: "TREV in Sedona, his hand over his heart" },
  { kind: "prologue", line: "This whole thing started the day I quit music.", media: "story-01-quit-music.webp", w: 1056, h: 1400, mood: "memory",
    alt: "TREV as a boy, holding a microphone beside another child" },
  { n: 1, title: "Not Chosen", m: "edit-l", media: "story-02-first-dream.webp", w: 1400, h: 1050, mode: "a", lay: "left", mood: "memory",
    alt: "TREV as a boy in his basketball jersey", body: [
    "Basketball was my religion and Michael Jordan was God.",
    "Then I didn’t make the high school team. The coach was the bishop, and every kid he picked was from his church.",
    "My first lesson on the “Kingdom of Heaven”: it was an exclusive club, and I wasn’t chosen."] },
  { n: 2, title: "Becoming Somebody", m: "edit-r", media: "story-03-the-room.webp", w: 414, h: 414, mode: "a", lay: "right", push: true, mood: "memory",
    alt: "TREV in his room, under his T-MENTAL graffiti", body: [
    "If I couldn’t find God in basketball, I’d find it through hip-hop.",
    "I locked myself in my room to meditate and write until I became the best rapper in the world.",
    "But behind all that ambition, I was caught in cycles of addiction. I was chasing the person I thought I needed to become, without learning how to be myself."] },
  { n: 3, title: "The Mirage", m: "cine", media: "story-04-the-leap.webp", w: 1400, h: 1400, mode: "b", lay: "left", para: true, mood: "mirage",
    alt: "TREV on a porch in Costa Rica, looking out at a rainbow over the hills", body: [
    "Years later, a few videos took off: over a million views, opening for artists I idolized.",
    "Believing “if you jump, the net will appear,” we took a one-way flight to Costa Rica.",
    "The net was a mirage.",
    { em: "And maybe I was too." }] },
  { n: 4, title: "Rock Bottom", m: "intimate", media: "story-14-couch.webp", w: 1290, h: 1714, mode: "quiet", lay: "stack", mood: "low",
    alt: "TREV on a couch in a hoodie and glasses", body: [
    "I gave up on music and ended up in my mom’s basement, working night shifts at the post office.",
    "My dream was dead for a second time.",
    "But in that basement, something finally changed.",
    "I stopped waiting for someone to believe in me.",
    "No label, no manager, no miracle was coming.",
    { reveal: "I was the one I’d been waiting for." },
    "So I wrote my way out."] },
  { n: 5, title: "Choosing Myself", m: "edit-w", media: "story-06-the-crowd.webp", w: 1120, h: 1400, mode: "a", lay: "right", push: true, mood: "warm",
    alt: "TREV singing in the middle of a packed house show", body: [
    "I started to build. I saved post office checks for my first tour and did every job myself.",
    "After that tour, I wasn’t trying to “make it” anymore.",
    { reveal: "I WAS making it." }] },
  { n: 6, title: "Remember Who You Are", m: "intimate", media: "story-12-eyes-closed.webp", video: "story-12-eyes-closed-fade.mp4", w: 1280, h: 720, mode: "a", lay: "left", mood: "sunset",
    alt: "TREV at sunset, his eyes closed", body: [
    "I spent my whole life trying to become somebody.",
    "Then I finally understood The Lion King.",
    { reveal: "Remember who you are." },
    "I’d spent years building identities around who I thought I needed to become. Chasing achievements, approval, and some future version of myself that would finally be enough.",
    "But the mission was never to become someone else.",
    "It was to strip away everything that wasn’t me. To speak my naked truth. To see how much more of myself I could bring into every moment.",
    { reveal: "To fully become who I AM." }] },
  { n: 7, title: "Living My Truth", m: "cine", media: "story-05-kingdom-sign.webp", w: 1400, h: 870, mode: "b", lay: "stack", push: true, mood: "open2",
    alt: "TREV holding a handmade cardboard sign: The Kingdom Is Within You", body: [
    "I stopped searching for a kingdom outside myself and started creating a life that reflected who I really am.",
    "Today, I tour internationally and make my living through music.",
    "Not because someone chose me. Because I chose to follow my own path."] },
  { n: 8, title: "Why I Make Music", m: "cine", media: "story-13-stage.webp", w: 960, h: 1280, mode: "b", lay: "right", para: true, mood: "stage",
    alt: "TREV performing under a glowing purple circle, the audience’s hands raised", body: [
    { statement: "My name is TREV." },
    "I believe in the infinite power of the spoken word.",
    "Through music, I turn my experiences into expressions of truth, love, and everything that makes us human.",
    "Every song carries a piece of my journey, in the hope that it might inspire someone else to stand in the knowing of all that they are."] },
  { n: 9, title: "The Greatest Story Ever Told", m: "quiet", media: "story-08-sword.webp", w: 1400, h: 939, mode: "quiet", lay: "stack", mood: "kingdom",
    alt: "TREV as a boy, trying to pull a sword from a stone", body: [
    "My story began with a boy who believed the Kingdom of Heaven was a place he hadn’t been chosen to enter.",
    "For years, I searched for my way in. Through greatness, success, and becoming somebody.",
    "But perhaps the greatest story ever told isn’t about becoming someone worthy of the Kingdom.",
    "It’s about remembering that we were never separate from it.",
    { quote: "“Except ye be converted, and become as little children, ye shall not enter into the kingdom of heaven.”", cite: "Matthew 18:3 (KJV)" },
    { reveal: "The Kingdom is within.", last: true }],
    song: "Hear this story in song", ctaHead: "The Story Continues.", ctaNote: "Your invitation to stay connected.", cta: "Join the Journey" },
];
const BUBBLE_AFTER_MS = 20000, BUBBLE_SHOW_MS = 7000;   // the texts card rises this long after the world's bottom is reached (not over the story)
const ROAR_MS = 3200;
// the climax: everything settles (FOCUS_MS) before the lion may roar; the finale clip would start
// FINALE_AFTER_MS into the roar, once the shake and the ripples have settled on the still frame
const FOCUS_MS = 120, FINALE_AFTER_MS = 900, CHARGE_MS = 380, SETTLE_MS = 450, RETURN_S = 1.6;
// simple line icons of each totem's face, drawn in gold
const TOTEM_ICON = Object.fromEntries(Object.entries({"bison": "<path d=\"M7 7.2C5 7.2 3.4 5.6 3.6 3.4M17 7.2c2 0 3.6-1.6 3.4-3.8\"/><path d=\"M7 7.2c1.5-.9 3-1.3 5-1.3s3.5.4 5 1.3c.8 2.5.5 5.1-1 7.5l-1.5 3.1c-.6 1.2-1.5 1.8-2.5 1.8s-1.9-.6-2.5-1.8L8 14.7C6.5 12.3 6.2 9.7 7 7.2z\"/><circle cx=\"9.6\" cy=\"10.6\" r=\".6\" fill=\"currentColor\"/><circle cx=\"14.4\" cy=\"10.6\" r=\".6\" fill=\"currentColor\"/><path d=\"M10.6 17.2h2.8\"/>", "bluebird": "<path d=\"M20.7 9.2L18.2 8C17.7 6.2 15.4 5.4 13.9 6.7C12.4 8 11.2 10.9 7.2 12.6L3 14.4L6.6 15.1C7.6 17.2 9.9 18.4 12.4 18.1C15.6 17.7 17.9 15 18.1 11.6Z\"/><path d=\"M8.6 13.8C10.6 12.6 13.2 12.5 15 13.9\"/><circle cx=\"16.1\" cy=\"8.2\" r=\".6\" fill=\"currentColor\" stroke=\"none\"/><path d=\"M11.4 18.1l-.4 2.3M13.6 17.8l-.1 2.6M8.4 20.4h8.8\"/>", "butterfly": "<path d=\"M12 8v10\"/><path d=\"M12 9.5C9.3 4.6 4.2 4.6 4.2 8.2c0 3 4 4.6 7.8 3.2\"/><path d=\"M12 9.5c2.7-4.9 7.8-4.9 7.8-1.3 0 3-4 4.6-7.8 3.2\"/><path d=\"M12 12.4c-2.8.7-5.5 2.6-4.8 5.1.7 2.4 3.6-.7 4.8-3.4\"/><path d=\"M12 12.4c2.8.7 5.5 2.6 4.8 5.1-.7 2.4-3.6-.7-4.8-3.4\"/><path d=\"M11.6 8.2L10 5.4M12.4 8.2L14 5.4\"/>", "owl": "<path d=\"M6.2 5.2l1.9 2.9M17.8 5.2l-1.9 2.9\"/><path d=\"M6 8.3c0-.8 2.6-1.7 6-1.7s6 .9 6 1.7v6c0 4-2.7 7-6 7s-6-3-6-7z\"/><circle cx=\"9.3\" cy=\"11.3\" r=\"2.1\"/><circle cx=\"14.7\" cy=\"11.3\" r=\"2.1\"/><path d=\"M12 13.4l-.8 1.2h1.6z\"/>", "lion": "<path d=\"M12.00 4.50Q13.31 1.36 15.41 2.06Q16.06 4.28 15.85 5.53L15.85 5.53Q18.55 3.47 20.03 5.12Q19.48 7.37 18.67 8.35L18.67 8.35Q22.04 7.91 22.49 10.09Q20.89 11.76 19.70 12.20L19.70 12.20Q22.84 13.51 22.14 15.61Q19.92 16.26 18.67 16.05L18.67 16.05Q20.73 18.75 19.08 20.23Q16.83 19.68 15.85 18.87L15.85 18.87Q16.29 22.24 14.11 22.69Q12.44 21.09 12.00 19.90L12.00 19.90Q10.69 23.04 8.59 22.34Q7.94 20.12 8.15 18.87L8.15 18.87Q5.45 20.93 3.97 19.28Q4.52 17.03 5.33 16.05L5.33 16.05Q1.96 16.49 1.51 14.31Q3.11 12.64 4.30 12.20L4.30 12.20Q1.16 10.89 1.86 8.79Q4.08 8.14 5.33 8.35L5.33 8.35Q3.27 5.65 4.92 4.17Q7.17 4.72 8.15 5.53L8.15 5.53Q7.71 2.16 9.89 1.71Q11.56 3.31 12.00 4.50Z\"/><path d=\"M12 6.9C14.7 6.9 16.7 8.4 16.7 10.9C16.7 13.7 14.8 16.6 12 17.5C9.2 16.6 7.3 13.7 7.3 10.9C7.3 8.4 9.3 6.9 12 6.9Z\"/><path d=\"M7.9 8.9A1.45 1.45 0 1 1 9.9 7.2M16.1 8.9A1.45 1.45 0 1 0 14.1 7.2\"/><path d=\"M9.3 10.7l1.6-.4M14.7 10.7l-1.6-.4\"/><path d=\"M11.1 11.2l-.5 1.9M12.9 11.2l.5 1.9\"/><path d=\"M10.5 13.1h3l-1.5 1.4z\"/><path d=\"M12 14.5v.8M10.4 15.6c.6.5 1.2.5 1.6 0 .4.5 1 .5 1.6 0\"/>", "salmon": "<path d=\"M3.5 12c2.4-3.4 6-5.2 10-5.2 2.8 0 4.9 1.4 6.5 3.2-1.6 1.8-3.7 3.2-6.5 3.2-1 0-2-.1-2.9-.4\"/><path d=\"M3.5 12c2.4 3.4 6 5.2 10 5.2 2.8 0 4.9-1.4 6.5-3.2\"/><path d=\"M3.5 12l-1.8-2.6M3.5 12l-1.8 2.6\"/><circle cx=\"16.6\" cy=\"10.8\" r=\".6\" fill=\"currentColor\"/><path d=\"M11 7.4l1.6-2.1M10 16.6l1.4 1.8\"/>"}).map(([k, d]) =>
  [k, `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`]));
const RAIN_MS = 6500, RAINBOW_MS = 9000;
const PROGRESS_IDLE_MS = 2200, MOUSE_LEAN = 0.6;
const USE_FINALE_VIDEO = true;   // the baked finale video (finale.js): the lion roars on the song's K, then the video takes over
const ROAR_EARLY_S = 0.05;   // the roar fires this much before the "K" by the song's clock (its first frame lands on the K)
// The card's frame: "clouds" (the world's clouds and rocks), or "thin": a fine double gold line with the
// canyon's strata flowing round each corner and a Sedona butte on the top (try it with ?frame=thin)
// or "ornate" (TREV's polished gold frame: buttes and a spire on top, saguaros and buttes at the foot; the default).
// ?frame=clouds or ?frame=thin shows the others
const UNLOCK_FRAME = (typeof location !== "undefined" && (location.search.match(/[?&]frame=(clouds|thin)/) || [])[1]) || "ornate";
const STRATA = `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-linecap="round">
  <path d="M5 62 C6 41 14 27 29 19 C39 14 50 11 62 10" stroke-width="1.2"/>
  <path d="M11 62 C12 47 20 35 33 28 C43 23 53 21 62 20.5" stroke-width="1" opacity=".7"/>
  <path d="M17.5 62 C19 52 26 43 37.5 37.5 C46 33.5 54 32 62 31.5" stroke-width=".9" opacity=".45"/>
  <circle cx="7" cy="7" r="1.6" fill="currentColor" stroke="none" opacity=".85"/></svg>`;
const THIN_FRAME = `<div class="tj-thinFrame" aria-hidden="true">
  ${["tl", "tr", "bl", "br"].map((k) => `<i class="tj-strata ${k}">${STRATA}</i>`).join("")}
  <svg class="tj-butte" viewBox="0 0 132 40" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-linecap="round">
    <rect x="17" y="35.2" width="88" height="4" fill="#1a1218" stroke="none"/>
    <circle cx="96" cy="11" r="5" stroke-width="1" opacity=".85"/>
    <path d="M103.8 11.0L106.6 11.0 M101.5 16.5L103.5 18.5 M96.0 18.8L96.0 21.6 M90.5 16.5L88.5 18.5 M88.2 11.0L85.4 11.0 M90.5 5.5L88.5 3.5 M96.0 3.2L96.0 0.4 M101.5 5.5L103.5 3.5" stroke-width=".9" opacity=".75"/>
    <path d="M2 37 H20 L25 30 H31 L34 19 L39 17 L41 9 H48 L50 17 L54 19 L57 30 H66 L70 22 H79 L83 30 H96 L102 37 H130" stroke-width="1.3"/>
    <path d="M36 30 H52 M72 30 H80" stroke-width=".8" opacity=".5"/></svg></div>`;
const BISON_AUTO_MS = [2600, 2800];   // after the fifth totem (the bison itself / another animal), its moment played: the bison turns to you
const INTRO_FADE_MS = 3000;   // the intro fades out (eased, sound.fadeIntro) over this from the fifth totem, as the lion comes
const ALIGN_MS = 600;
// the roar's rings over the video: the pulse rises RING_PULSES more times, RING_PULSE_GAP_MS apart, from the same
// spot (no camera tracking); full until 2.51 s, gone by 4.01 s on the video's own clock (FINALE.rings)
const RING_PULSES = 0, RING_PULSE_GAP_MS = 450;   // (none: only the roar's own rings, carried over the video so it doesn't cut them off)   // the world eases onto the finale video's frame over this, from the lion's tap
const TOTEMS_FROM = 0.7;   // the totems (and their quest) fade in this far down the descent
// Android: the painted layers (and the bison's pictures) as canvases, kept as whole pictures outside the tile budget
// Chrome on some Android phones runs short of (it dropped tiles: holes, misplaced patches, unmasked boxes; reproduced
// here with a squeezed budget, gone with canvases). Elsewhere images, as before (?cv=1 / ?cv=0 force either way)
const LAYER_CANVAS = typeof location !== "undefined" && (/[?&]cv=1/.test(location.search)
  || (!/[?&]cv=0/.test(location.search) && /Android/i.test(navigator.userAgent)));
const MANDALA_BEHIND = !(typeof location !== "undefined" && /[?&]mandala=front/.test(location.search));   // (behind the tree cutouts; ?mandala=front for the old way)
const TREE_TILT_PX = [7, 4];   // the portal's tree cutouts drift this far (screen px) at full tilt, with TREV (he moves most)
const GLIDE_MS = 2600;   // the glide down to "My Story" once the card is closed
const UNLOCK_AFTER_ROAR_MS = 4200;   // the unlock card begins its slow fade-in this long after the roar   // the unlock card rises this long after the roar (the shake is over by then)     // the baked finale video (finale.js), set aside for now: the lion's song and the unlock cards instead
const STORY_HINT_AT = 0.82;   // "My Story" rises on its own from here in the descent (just before the world settles)
// past the descent the world recedes behind its still (ABOUT_FADE_FROM..TO); the story rises in from there, and its
// opening fills the screen at STORY_START_SVH
const ABOUT_FADE_FROM = DESCENT_SVH + 4, ABOUT_FADE_TO = DESCENT_SVH + 44;
const STORY_START_SVH = ABOUT_FADE_TO + 100;

const NAV = [["Home", "/"], ["About", "/about"], ["Music", "/music"], ["Gallery", "/gallery"], ["Community", "/community"], ["Tour", "/tour"],
  ["Shop", "/shop"], ["EPK", "/epk"], ["Contact", "/contact"]];

const clamp01 = (t) => Math.min(1, Math.max(0, t));
// Burnell's portal Flower of Life (PortalFlower.jsx): 19 circles (1 + a ring of 6 + a ring of 12), each
// radius equal to its spacing; a soft pre-blurred copy behind fine lines, so only opacity ever animates
const PORTAL_FLOWER = (() => {
  const pts = [[0, 0]];
  for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; pts.push([Math.cos(a), Math.sin(a)], [2 * Math.cos(a), 2 * Math.sin(a)]); }
  for (let k = 0; k < 6; k++) { const a = Math.PI / 6 + k * Math.PI / 3; pts.push([Math.sqrt(3) * Math.cos(a), Math.sqrt(3) * Math.sin(a)]); }
  const svg = (sw, cls) => `<svg class="${cls}" viewBox="-3 -3 6 6">${pts.map(([x, y]) =>
    `<circle cx="${x.toFixed(4)}" cy="${y.toFixed(4)}" r="1" fill="none" stroke="#f1dcaa" stroke-width="${sw}"/>`).join("")}</svg>`;
  return svg(0.05, "glow") + svg(0.012, "lines");
})();
const smooth = (t) => { t = clamp01(t); return t * t * (3 - 2 * t); };

// A video stays invisible until it's actually playing, so iPhone's play button (shown when autoplay is
// held back, e.g. Low Power Mode) never appears; the still under it shows instead.
function showWhenPlaying(v) {
  v.addEventListener("playing", () => afterFirstFrame(v, () => v.classList.remove("tj-hidden")), { once: true });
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

const docEl0 = () => document.documentElement;
export function mountJourney(root, { start = "hero", navigate } = {}) {
  const off = [];
  const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); off.push(() => target.removeEventListener(type, fn, opts)); };
  const timers = [];
  const later = (fn, ms) => { const t = setTimeout(fn, ms); timers.push(t); return t; };
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const mouse = matchMedia("(hover: hover)").matches;
  let raf = 0, phase = start === "world" ? "world" : "hero";
  const sword = `${A}trev-t-sun.webp?v=2`;   // (TREV's golden T and sun: the landing's symbol, in the sword's place)
  const enterLabel = `${mouse ? "Click" : "Tap"} to enter`;

  root.classList.add("tj");
  // (test: ?flow=1 puts the hero in the page itself instead of a fixed layer, so iOS Safari can draw it behind
  // its status bar and toolbar, as on a normal page)
  // (while the homepage is up, every fixed layer becomes page content too, or Safari still paints its strips;
  // the tap puts them back: the transition and the world stay fixed, smooth)
  if (!/[?&]flow=0/.test(location.search) && start === "hero") docEl0().classList.add("tj-flowHero", "tj-heroPhase");
  // Test switches for a phone we can't reproduce (sent as links): ?lite=1 no animals, 2 no overlays,
  // 3 the painted layers not held as separate layers, 4 all three, 5 only the painted layers (no clouds, no rim light); ?lite=info shows the phone's details
  const liteM = location.search.match(/[?&]lite=(\w+)/);
  if (liteM) {
    const v = liteM[1], lite = v === "4" ? ["1", "2", "3"] : v === "5" ? ["1", "2", "3", "5"] : [v];
    lite.forEach((n) => docEl0().classList.add(`tj-lite-${n}`));
    off.push(() => lite.forEach((n) => docEl0().classList.remove(`tj-lite-${n}`)));
    if (v === "info") {
      let gpu = "?";
      try { const g = document.createElement("canvas").getContext("webgl"); const x = g && g.getExtension("WEBGL_debug_renderer_info"); gpu = x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : (g ? g.getParameter(g.RENDERER) : "no webgl"); } catch (e) { /* none */ }
      const box = document.createElement("div");
      box.style.cssText = "position:fixed;left:8px;right:8px;bottom:70px;z-index:99999;background:rgba(0,0,0,.85);color:#fff;font:12px/1.4 monospace;padding:10px;border-radius:8px;word-break:break-all;pointer-events:none";
      box.textContent = `${navigator.userAgent} | memory: ${navigator.deviceMemory || "?"} GB | cores: ${navigator.hardwareConcurrency || "?"} | gpu: ${gpu} | screen: ${innerWidth}x${innerHeight} @${devicePixelRatio}`;
      document.body.appendChild(box); off.push(() => box.remove());
    }
  }   // (the default; ?flow=0 for the old fixed homepage)
  // ...and leaving the homepage before the tap (the menu, the name) takes them off again: html.tj-heroPhase
  // holds the page still (overflow: hidden), so the next page wouldn't scroll at all
  off.push(() => docEl0().classList.remove("tj-flowHero", "tj-heroPhase"));
  // nothing may fade on the page's very first frames: an iPhone (WebKit) can start hidden things shown on
  // its first style pass and fade them out (the totems' words, "keep scrolling" flashed at load). So no
  // transitions until it has settled; then they're on
  root.classList.add("tj-settling");
  requestAnimationFrame(() => requestAnimationFrame(() => later(() => root.classList.remove("tj-settling"), 400)));
  root.innerHTML = `
    <div class="tj-scroller"><div class="tj-track"></div></div>
    <div class="tj-aboutEdge top" aria-hidden="true"></div><div class="tj-aboutEdge bottom" aria-hidden="true"></div>
    <div class="tj-svh" aria-hidden="true"></div>
    <div class="tj-worldStage" ${phase === "hero" ? 'style="visibility:hidden"' : ""}>
      <div class="tj-side"></div>
      <div class="tj-world"></div>
      <i class="tj-worldEdge l" aria-hidden="true"></i><i class="tj-worldEdge r" aria-hidden="true"></i>
      <div class="tj-veil" aria-hidden="true"></div>
      <div class="tj-shade"></div>
      <div class="tj-dawn" aria-hidden="true"></div>
      <div class="tj-sight" aria-hidden="true">${["sheet", "shimmer"].map((k) => `<i class="${k}" style="background-image:url('data:image/svg+xml;utf8,${encodeURIComponent(FLOWER_TILE)}')"></i>`).join("")}</div>
      <div class="tj-rain" aria-hidden="true"><i class="dark"></i><i class="drops" style="background-image:url(${A}trev-world-rain.webp)"></i><i class="drops b" style="background-image:url(${A}trev-world-rain.webp)"></i></div>
    </div>
    ${phase === "hero" ? `
    <div class="tj-trans"><div class="tj-transSide"></div><div class="tj-transShade" aria-hidden="true"></div><video class="tj-tv" muted playsinline preload="none" tabindex="-1"></video><div class="tj-keep" hidden></div></div>
    <div class="tj-hero">
      <div class="tj-heroSide" aria-hidden="true"></div>
      <div class="tj-box">
        <img class="tj-plate tj-plateStill" alt="">
        <video class="tj-plate tj-hidden" muted loop playsinline autoplay preload="auto"></video>
        <img class="tj-heroPatch" src="${A}trev-hero-mobile-patch.webp${MV}" alt="" aria-hidden="true">
        <img class="tj-tree left" src="${A}trev-portal-tree-left.webp${MV}" alt="" aria-hidden="true">
        <img class="tj-tree right" src="${A}trev-portal-tree-right.webp${MV}" alt="" aria-hidden="true">
        <canvas class="tj-me"></canvas>
        <img class="tj-meImg" alt="TREV" hidden>
      </div>
      <div class="tj-meBox"></div>
      <div class="tj-grade"></div>
      <div class="tj-heroShade" aria-hidden="true"></div>
      <img class="tj-heroMark" src="${A}trev-t-sun.webp?v=2" alt="TREV" width="792" height="1040">
      <div class="tj-flower tj-mandala" aria-hidden="true"><div class="in"><div class="breathe"><div class="turn"><img class="glow" src="${A}trev-bison-mandala-line.webp" alt=""><img src="${A}trev-bison-mandala-line.webp" alt=""></div></div></div></div>
    </div>` : ""}
    <div class="tj-vignette" aria-hidden="true"><canvas class="vigCv"></canvas></div>
    <div class="tj-lionFocus" aria-hidden="true"><i style="background-image:url(/trev-grain.webp)"></i></div>
    <div class="tj-aboutBg" aria-hidden="true" data-mood="open"><i class="still phone"></i><i class="still desk"></i><i class="tone"></i>
      ${["open", "memory", "mirage", "low", "warm", "sunset", "open2", "stage", "kingdom"].map((m) => `<i class="mood m-${m}"></i>`).join("")}<i class="photo soft"></i><i class="photo sharp"></i><i class="lion"></i></div>
    <div class="tj-landing">
      <div class="tj-landingCol">
        <img class="tj-landMark" src="${A}trev-wordmark.webp" alt="TREV" width="1200" height="711">
        <div class="tj-emblem" style="--sword:url(${sword})">
          <span class="halo" aria-hidden="true"></span>
          <div class="tj-swordTilt">
            <img class="glow" src="${sword}" alt="" aria-hidden="true">
            <img class="beat" src="${sword}" alt="" aria-hidden="true">
            <img class="face" src="${sword}" alt="TREV">
            <span class="sun" aria-hidden="true"></span>
            <span class="spark" aria-hidden="true"></span>
            <span class="glint" aria-hidden="true"></span>
          </div>
        </div>
        <div class="tj-landingText">
          <h1>Music for the<br><span class="tj-gold">Kingdom Within</span></h1>
          <span class="sub">Conscious Hip-Hop</span>
          <p>TREV makes music from the heart, using masterful lyricism and the power of the spoken word to inspire authenticity and the courage to stand in the knowing of all that we are.</p>
        </div>
      </div>
      <div class="tj-cue">
        <div class="tj-cueInner">
          <span class="pool" aria-hidden="true"></span>
          <span class="label">Scroll to Explore</span>
          <span class="capsule" aria-hidden="true"><span class="drop"></span></span>
          <span class="chevrons" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="animation-delay:.25s"><path d="M6 9l6 6 6-6"/></svg>
          </span>
        </div>
      </div>
    </div>
    ${phase === "hero" ? `<div class="tj-enterLayer"><button class="tj-enter" type="button" aria-label="${enterLabel}"><span class="halo"></span><span class="glow" aria-hidden="true">${enterLabel}</span><span class="word tj-gold" aria-hidden="true">${enterLabel}</span></button></div>` : ""}
    <div class="tj-unlock" hidden>
      <div class="tj-unlockCard tj-unlockVideo${UNLOCK_FRAME !== "clouds" ? " " + UNLOCK_FRAME : ""}" role="dialog" aria-label="The Kingdom, Director's Cut: the full cinematic music video in 4K, unreleased" style="--sky:url(${A}trev-unlock-sky.webp);--frame:url(${A}trev-unlock-frame-gold.webp)">
        ${UNLOCK_FRAME === "thin" ? THIN_FRAME : UNLOCK_FRAME === "ornate" ? '<div class="tj-ornateFrame" aria-hidden="true"></div>' : ""}
        <img class="tj-unlockDeco clouds" src="${A}trev-unlock-clouds.webp" alt="" aria-hidden="true">
        <img class="tj-unlockDeco clouds side left" src="${A}trev-unlock-clouds.webp" alt="" aria-hidden="true">
        <img class="tj-unlockDeco clouds side right" src="${A}trev-unlock-clouds.webp" alt="" aria-hidden="true">
        ${["tl", "tr", "bl", "br"].map((k) => `<img class="tj-unlockDeco corner ${k}" src="${A}trev-unlock-corner.webp" alt="" aria-hidden="true">`).join("")}
        <div class="tj-unlockInner">
          <div class="tj-unlockPhoto">
            <img src="${A}trev-unlock-photo.webp" alt="TREV on a red rock ledge above Sedona">
            <div class="tj-flower tj-unlockFlower" aria-hidden="true"><div class="in"><div class="breathe"><div class="turn">${PORTAL_FLOWER}</div></div></div></div>
          </div>
          <span class="tj-unlockHand">you've unlocked</span>
          <p class="tj-unlockTitle">The Kingdom<small>Director's Cut <span class="tj-4k">4K</span></small></p>
          <p class="tj-unlockSub">The full cinematic music video · unreleased</p>
          <a class="tj-unlockGo" href="${LAYLO_URL}" target="_blank" rel="noopener noreferrer">Get the 4K film<svg class="tj-tapHint" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13.5V5a1.6 1.6 0 0 1 3.2 0v6.2"/><path d="M13.2 10.4a1.6 1.6 0 0 1 3.2 0v1.2"/><path d="M16.4 11.2a1.6 1.6 0 0 1 3.2 0v3.3a6.5 6.5 0 0 1-6.5 6.5h-1.3c-2 0-3.3-.7-4.5-1.9l-3-3a1.6 1.6 0 0 1 2.3-2.3l1.4 1.4"/><path d="M8 4.2l-1.3-1.1M11.6 2.2V.9M15.2 4.2l1.3-1.1" opacity=".7"/></svg></a>
        </div>
        <img class="tj-unlockDeco rocks" src="${A}trev-unlock-rocks.webp" alt="" aria-hidden="true">
        <button class="tj-unlockClose" type="button" aria-label="Close">&times;</button>
      </div>
    </div>
    <a class="tj-bubble" href="${LAYLO_URL}" target="_blank" rel="noopener noreferrer" aria-label="Get high-vibe texts from TREV">
      <span class="tj-bubbleIcon" aria-hidden="true">✦</span>
      <span class="tj-bubbleText"><b>Receive high-vibe texts</b><span>Messages of inspiration, unreleased songs and meditations from TREV.</span></span>
      <button class="tj-bubbleClose" type="button" aria-label="Close">&times;</button>
    </a>
    <div class="tj-progress" aria-hidden="true"><div class="tj-progressHint"><span>Keep scrolling</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></div>
      <div class="tj-progressLine"><i class="tj-progressFill"></i><i class="tj-progressDrop"></i></div></div>
    <div class="tj-readLine" aria-hidden="true"><i></i></div>
    <div class="tj-totems">
      <div class="tj-quest" aria-live="polite">
        <p class="tj-questTitle">Find the animal totems</p>
        <p class="tj-questSub">Unlock them all to reveal the secret.</p>
        <p class="tj-questCount"><span class="n">0</span>/5</p>
      </div>
      <div class="tj-totemRow">${["bison", "bluebird", "butterfly", "owl", "salmon"].map((k) => `<span class="tj-totem" data-k="${k}">${TOTEM_ICON[k]}</span>`).join("")}
      <button class="tj-totem tj-lionTotem" type="button" aria-label="The white lion">${TOTEM_ICON.lion}</button></div></div>
    
    <div class="tj-dust" aria-hidden="true"></div>
    <header class="tj-header">
      <div class="tj-headLeft">
        <span class="tj-soundSlot" aria-hidden="true"></span>
        <a class="tj-name" href="/"><img src="${A}trev-logo-letters.webp" alt="TREV"></a>
      </div>
      <button class="tj-menuBtn" type="button" aria-label="Open menu"><span></span><span></span><span></span></button>
    </header>
    <nav class="tj-menu" hidden>
      ${NAV.map(([l, h]) => `<a href="${h}"${h === "/" ? ' aria-current="page"' : ""}>${l}</a>`).join("")}
    </nav>`;
  const $ = (s) => root.querySelector(s);

  // ---------- header + menu (client-side navigation) ----------
  const menu = $(".tj-menu");
  const menuBtn = $(".tj-menuBtn");
  const setMenu = (open) => {
    menu.hidden = !open;
    menuBtn.classList.toggle("open", open);
    menuBtn.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    menuBtn.setAttribute("aria-expanded", String(open));
    document.documentElement.classList.toggle("tj-menuOpen", open);
  };
  off.push(() => document.documentElement.classList.remove("tj-menuOpen"));
  const go = (e, to) => { e.preventDefault(); setMenu(false); if (navigate) navigate(to); else window.location.href = to; };
  on(menuBtn, "click", () => { const open = menu.hidden; setMenu(open); if (open) requestMotion(); });   // (iPhone's motion permission, asked here as at the speaker; never at Tap to Enter)
  on(menu, "click", (e) => { const a = e.target.closest("a"); if (a) go(e, a.getAttribute("href")); });
  on($(".tj-name"), "click", (e) => go(e, "/"));

  // once the landing is fully in, a muted speaker glows gold and rises a touch to invite a press
  const beckon = () => sound.setBeckon(true);
  off.push(() => sound.setBeckon(false));

  // ---------- Soleil's: the page never scrolls, the world scrolls inside its own fixed frame ----------
  const docEl = document.documentElement;
  const scroller = $(".tj-scroller"), track = $(".tj-track"), svhEl = $(".tj-svh");
  // the page itself never scrolls in the journey (its scroller does)... except the homepage, which scrolls a touch
  // (so Safari shows it behind its toolbar): locked from "Tap to Enter" on
  const lockPage = () => { docEl.style.overflow = "hidden"; docEl.style.overscrollBehaviorY = "none"; document.body.style.overscrollBehaviorY = "none"; };
  if (!docEl.classList.contains("tj-heroPhase")) lockPage();
  off.push(() => { docEl.style.overflow = ""; docEl.style.overscrollBehaviorY = ""; document.body.style.overscrollBehaviorY = ""; });
  // Sizes are measured once and again only when the screen changes: reading one mid-frame, after the world has
  // moved, makes the phone lay the whole world (700 elements) out again, every frame (that was most of the
  // descent's cost on a phone)
  const sizes = { svh: 0, sw: 0, sh: 0, scrollMax: 0, progW: 0 };
  let scrollNow = 0;   // (the scroll position, read once at the start of each frame: loop)
  const measure = () => {
    sizes.svh = svhEl.clientHeight || innerHeight;
    sizes.sw = worldStage.clientWidth || innerWidth; sizes.sh = worldStage.clientHeight || innerHeight;
    const sc = root.querySelector(".tj-scroller"), pr = root.querySelector(".tj-progress");
    sizes.scrollMax = sc ? sc.scrollHeight - sc.clientHeight : 0; sizes.progW = pr ? pr.clientWidth : 0;
  };
  let measured = false;
  const ensure = () => { if (!measured) { measured = true; measure(); } };
  const remeasure = () => { measured = false; };
  on(window, "resize", remeasure); on(window, "orientationchange", remeasure);
  if (typeof ResizeObserver !== "undefined") { const ro = new ResizeObserver(remeasure); ro.observe(root); off.push(() => ro.disconnect()); }
  const Hs = () => { ensure(); return sizes.svh; };   // the visible screen with Safari's toolbars showing
  off.push(() => docEl.classList.remove("tj-bison-hover", "tj-inWorld"));

  // ======================================================================================
  // WORLD
  // ======================================================================================
  const worldStage = $(".tj-worldStage"), world = $(".tj-world");
  const landing = $(".tj-landing"), shade = $(".tj-shade"), veilEl = $(".tj-veil");
  const swordTilt = $(".tj-swordTilt"), swordBeat = $(".tj-emblem .beat"), vignette = $(".tj-vignette");
  // the animals' baked auras (journeyEngine.css reads these)
  for (const [k, list] of [["glow", ["gold", "bison", "blue", "lion", "rainbow"]], ["geo", ["gold", "bison", "blue", "lion", "white", "owl"]]])
    for (const n of list) root.style.setProperty(`--tj-aura-${k}-${n}`, `url(${A}trev-aura-${k}-${n}.webp?v=1)`);
  const aboutBg = $(".tj-aboutBg");
  aboutBg.querySelector(".still.phone").style.backgroundImage = `url(${A}trev-about-world-phone.webp)`;
  aboutBg.querySelector(".still.desk").style.backgroundImage = `url(${A}trev-about-world-desk.webp)`;
  // the sacred-geometry lion, set into the lower left of the world behind the story (the bison's diagonal
  // partner on the portal); it surfaces from "Remember Who You Are" on, fuller for those who woke the lion
  aboutBg.querySelector(".lion").style.backgroundImage = `url(${A}trev-about-lion.webp)`;
  // the opening's photograph (TREV in Sedona, hand on heart): out of the dark it comes in soft, then into focus;
  // its sky held down by a veil of dark so nothing flares; it gives way to the world again as the story goes on
  const photoShade = "linear-gradient(180deg, rgba(8,6,5,.82) 0%, rgba(8,6,5,.42) 30%, rgba(8,6,5,.16) 52%, rgba(8,6,5,.38) 76%, rgba(8,6,5,.86) 100%)";
  const photoSoft = aboutBg.querySelector(".photo.soft"), photoSharp = aboutBg.querySelector(".photo.sharp");
  photoSoft.style.backgroundImage = `${photoShade}, url(${A}story-00-heart-soft.webp)`;
  photoSharp.style.backgroundImage = `${photoShade}, url(${A}story-00-heart.webp)`;
  const aboutEl = document.createElement("div"); aboutEl.className = "tj-about";
  let worldBuilt = false, layersLoaded = 0, layersReady = false;
  const layersWanted = LAYERS.length + CLOUDS.length + 1;
  // the sunset's dusk: a plain tinted sheet over the world, see-through to 6% at most (it was a full-size
  // canvas, a whole extra drawing surface held in graphics memory, for one flat colour)
  const sunsetEl = document.createElement("div"); sunsetEl.className = "tj-sunset";
  const rimEl = document.createElement("img"); rimEl.className = "tj-rim";
  let aboutVideo = null;

  function onLayer() { if (++layersLoaded >= layersWanted) layersReady = true; }
  // The white bison, with Burnell's deer treatment in gold and white: a slow golden glow and a faint
  // open Flower of Life turning behind it, a fine gold outline and a soft shadow just behind its
  // silhouette (masked copies, not filters, so scrolling stays smooth), and its outline pulsing out
  // into the world. Hover (or a tap, for BISON_TAP_S) brightens it all and widens the aura.
  // the golden aura + Flower of Life behind a sacred animal (the bison, the bluebird): each turns
  // slowly, and swells a little above its resting glow and back every 5s, so it reads as tappable
  // (the glow and the Flower of Life are baked images, turned: they used to be a live colour wheel and live
// geometry each faded by a mask, and some Android phones drew those masks as plain squares)
const sacredAura = () => `<div class="aura" aria-hidden="true"><div class="glow"><i></i></div><div class="geo"><i class="gi"></i></div></div>`;
  let bison = null;
  function bisonRig(L) {
    const src = `${A}w3-bison-body.webp`, tail = `${A}w3-bison-tail.webp`;
    const rig = document.createElement("div");
    rig.className = "tj-bison"; rig.style.width = L.w + "px";
    // his outline, shadow and pulse: baked images cut to his shape (they were masked copies, and some Android
    // phones drew those masks as plain cream rectangles round him)
    const silVars = (n) => ["outline", "shadow", "pulse"].map((x) => `--sil-${x}:url(&quot;${A}w3-bison-${n}-${x}.webp?v=1&quot;)`).join(";");
    rig.style.cssText += ";" + silVars("body").replace(/&quot;/g, '"') + `;--tail-outline:url("${A}w3-bison-tail-outline.webp?v=1")`;
    rig.innerHTML = `
      ${sacredAura()}
      <div class="pulse" aria-hidden="true"></div><div class="pulse" aria-hidden="true" style="animation-delay:2s"></div>
      <div class="groundRing" aria-hidden="true"><i></i><i></i><div class="flat">${Array.from({ length: 9 }, (_, i) => `<b style="--a:${i * 40}deg;--d:${(0.15 + (i % 3) * 0.12).toFixed(2)}s"></b>`).join("")}</div>
        ${BLOOMS.map(([x, y, s, d, c]) => `<u style="left:${x}%;top:${y}%;--s:${s};--d:${d}s;--c:${c}">${BLOOM_SVG}</u>`).join("")}</div>
      <div class="shadow" aria-hidden="true"></div><div class="outline" aria-hidden="true"></div>
      <div class="tail" aria-hidden="true"><div class="tailOutline"></div><img class="tailImg" src="${tail}" alt="" decoding="async"></div>
      <img class="body" alt="The white bison" decoding="async">
      ${["graze", "up"].map((k) => `<div class="pose ${k}" style="${silVars(k)}" aria-hidden="true"><i class="pulse"></i><i class="shadow"></i><i class="outline"></i><img src="${A}w3-bison-${k}.webp?v=2" alt="" decoding="async"></div>`).join("")}
      <img class="grass" src="${A}trev-world-grass.webp" alt="" decoding="async">`;   // the tuft he grazes, at his nose
    const body = rig.querySelector(".body");
    body.addEventListener("load", onLayer, { once: true }); body.addEventListener("error", onLayer, { once: true });
    body.src = src;
    bison = rig;
    return rig;
  }
  // Everything visual sits above the scroller and lets touches through, so the page listens and
  // checks the bison's box (with a margin: it's small on a phone). Touch and pointer both, as
  // iPhone doesn't always send pointer events.
  let bisonTapAt = -1e9, bisonHover = false, bisonOnTimer = 0;
  const overBison = (x, y, margin) => {
    if (!bison || phase !== "world") return false;
    if (lionMode) return overLion(x, y);
    const r = bison.getBoundingClientRect(); if (!r.width) return false;
    const pad = Math.max(margin, r.width * 0.25);
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };
  // Once every totem is awake the world lights up, the totems leave the row, the bison transforms into
  // the white lion and the lion alone takes the row, twice the size. Tap the lion (in the world or in
  // the row): it roars to the sky, the world shakes and the sky flares gold, and (once it's made) the
  // finale into the lion's eye begins.
  let lion = null, lionMode = false, roaring = false;
  const overLion = (x, y) => {
    if (!lion || !lionMode) return false;
    const r = lion.el.firstChild.getBoundingClientRect(); if (!r.width) return false;
    return x > r.left && x < r.right && y > r.top + r.height * 0.1 && y < r.bottom;
  };
  function transform() {
    if (lionMode) return;
    lionMode = true; paintQuest(); bison.classList.add("is-on", "facing"); finale.prepare(); sound.preload();   // (his song loaded, ready for his tap)   // (the finale video loaded, ready for his tap)   // the bison turns to you, aura blazing, then...
    root.classList.add("transforming");
    callHome();   // the bluebird, butterfly and owl come back to their places as the lion forms
    later(() => root.classList.add("lion"), 900);
    later(() => root.classList.remove("transforming"), 1900);
  }
  // The focus: every animal settles in a fixed place (so the finale's first frame always matches),
  // the birds and leaves leave the sky, the page glides to the bottom of the world and holds, the
  // tilt eases to centre, and everything but the lion goes muted and soft as the vignette closes in.
  let frozen = false, focusAt = 0, chargeAt = 0, alignT = null, alignStart = 0, alignMs = ALIGN_MS;
  // where the finale video's frame will sit, relative to the world's stage
  const videoFrameOnStage = () => {
    const f = USE_FINALE_VIDEO && finale.frameFit ? finale.frameFit() : null, sr = worldStage.getBoundingClientRect();
    return f ? { k: f.k, ox: f.ox - sr.left, oy: f.oy - sr.top } : null;
  };
  // (all of this starts at the lion tap; until then the world carries on as ever)
  // The roar sets the world off: the bluebird takes flight, the butterfly lifts from its flower, the
  // owl turns and opens its eyes, and a burst of leaves falls from the aspens. Each one runs on a fixed
  // path timed from the roar, so the frame FINALE_AFTER_MS in is the same every time (the finale's
  // first frame).
  function scatter() {
    const now = performance.now() / 1000;
    // every looping animation in the world (wing beats, spinning auras, the falls) restarts with the
    // roar, so nothing on its own clock changes that frame
    if (perch) { perch.returnAt = 0; perch.flyAt = now + 0.15; perch.roarFly = true; perch.el.classList.remove("is-on"); }
    if (butterfly && butterfly.emerged) { butterfly.returnAt = 0; butterfly.flyAt = now; butterfly.roarFly = true; butterfly.el.classList.remove("is-on"); }
    if (owl) { owl.classList.add("look"); later(() => owl.classList.add("open"), 450); }
    for (const c of CREATURES) if (c.kind === "salmon" || c.kind === "splash") { c.roarAt = now + ROAR_LEAP_S; c.burst = true; }
    // (the leaves' burst a couple of frames on: the roar's first frames, the shake, come first)
    requestAnimationFrame(() => requestAnimationFrame(() => leafBurst(now)));
  }
  function leafBurst(now) {
    const ref = layerOf.aspens.el.nextSibling;
    for (let i = 0; i < 10; i++) {
      const lx = 120 + (i * 53) % 150, ly = 300 + (i * 137) % 520;
      const c = { kind: "leaf", src: `trev-world-bleaf-${1 + (i % 4)}.webp`, layer: "aspens", w: 30 + (i * 7) % 28, born: now + 0.1 + i * 0.05,
        dx: 40 + (i * 37) % 140, ph: i * 1.3, burst: true };
      c.pose = (t) => {
        const d = t - c.born; if (d < 0) return null;
        if (d > 7) { c.dead = true; return null; }
        return { x: lx + c.dx * Math.min(1, d * 1.4) + 24 * Math.sin(d * 1.6 + c.ph), y: ly + 16 * d * d + 60 * d,
          rot: 40 * Math.sin(d * 1.1 + c.ph) + c.ph * 30, flip: Math.cos(d * 2.2 + c.ph), op: d > 6 ? 7 - d : 1 };
      };
      c.el = creatureEl(c); world.insertBefore(c.el, ref); CREATURES.push(c);
    }
  }
  function callHome() {
    const now = performance.now() / 1000;
    for (const c of CREATURES) {
      c.pushUntil = 0;
      if (c === butterfly && c.emerged && !c.home) {   // the moth leaves the water for its flower
        const q = c.pose(now, 1, c); c.home = true; c.flyAt = 0; c.fromDx = q.x - MOTH_REST[0]; c.fromDy = q.y - MOTH_REST[1]; c.returnAt = now; continue;
      }
      if (!c.flyAt) continue;
      if (c.kind === "butterfly") { const q = c.pose(now, 1, c); if (!q) { c.flyAt = 0; continue; } c.fromDx = q.x - MOTH_REST[0]; c.fromDy = q.y - MOTH_REST[1]; }
      c.flyAt = 0; c.returnAt = now;
    }
    if (owl) owl.classList.remove("look", "open");
  }
  function focus() {
    if (frozen) return;
    frozen = true; focusAt = performance.now();
    callHome();   // (they're normally home already, since the lion formed)
    const H = Hs(), top = DESCENT_SVH / 100 * H;
    scroller.scrollTo({ top, behavior: Math.abs(scroller.scrollTop - top) > 4 ? "smooth" : "auto" });
    later(() => scroller.classList.add("locked"), 650);
    aimFocus(); root.classList.add("frozen", "focus");
    // (where the video's frame will be, relative to the world's stage)
    if (!alignT) { alignStart = focusAt; alignT = videoFrameOnStage(); alignMs = ALIGN_MS; }
    later(aimFocus, 300); later(aimFocus, 700);   // again as the page and the world settle (a few aims, never every frame:
    // each one makes a phone lay the whole page out again)
  }
  // the focus vignette closes in around the lion
  function aimFocus() {
    if (!lion) return;
    const r = lion.el.firstChild.getBoundingClientRect();
    const f = $(".tj-lionFocus");
    f.style.setProperty("--lx", `${(r.left + r.width / 2).toFixed(0)}px`);
    f.style.setProperty("--ly", `${(r.top + r.height * 0.45).toFixed(0)}px`);
  }
  // a buzz: Android vibrates; on iPhone (no vibration for websites) a hidden switch toggle gives the
  // light haptic tick iOS 18+ plays for switches
  let hapticSwitch = null;
  function haptic(pattern) {
    try {
      if (navigator.vibrate) { navigator.vibrate(pattern); return; }
      if (!hapticSwitch) {
        hapticSwitch = document.createElement("label");
        hapticSwitch.setAttribute("aria-hidden", "true");
        hapticSwitch.style.cssText = "position:fixed;left:-99px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
        hapticSwitch.innerHTML = `<input type="checkbox" switch tabindex="-1">`;
        root.appendChild(hapticSwitch);
      }
      const ticks = Array.isArray(pattern) ? Math.ceil(pattern.length / 2) : 1;
      for (let i = 0; i < ticks; i++) later(() => hapticSwitch.click(), i * 70);
    } catch (e) { /* no haptics here */ }
  }
  // The finale (finale.js): the lion's tap starts the song (the lion's cut) and the baked video, loaded
  // beforehand, silent and hidden, kept on the song. The roar lands on the song's "K-ingdom", by the
  // song's own clock (as without the video); the video takes over at its reveal frame and the world
  // waits under it. If the video won't get going, the world simply carries on, and the card comes.
  if (USE_FINALE_VIDEO) { sound.setLionSrc(FINALE.song); sound.setIntroAfterLion(false); }   // the lion's tap plays the video's own edit of the song
  const finale = !USE_FINALE_VIDEO ? { active: false, preload() {}, prepare() {}, start() {}, stop() {}, kick() {}, destroy() {}, failed: false } : createFinale(root, {
    onReveal: (wrap) => { root.classList.add("finale"); carryRings(wrap); },
    clock: () => sound.lionTime(),   // the video follows the song (the lion's cut, heard from the site's player)
    onOutro: () => showUnlocks(0),   // (the song plays on under the card and fades away: 5 s past the video's end)   // the card rises over the video's last frame (held there until the card is closed)
    onEnd: (played) => { root.classList.remove("finale"); docEl.classList.remove("tj-finale-on"); release(); if (!played) showUnlocks(1200); },   // (it never got going: the card anyway)
  });
  // The roar's rings at the takeover (the world sits exactly on the video's frame by then): copied over the
  // video as they are, each on its own animation, and the same pulse rises from the lion again, from the same
  // spot; they fade on the video's own clock (finale.js, FINALE.rings).
  // The set from behind the lion stays clear of him (in the world he hides its middle).
  function carryRings(wrap) {
    const layer = document.createElement("div");
    layer.className = "tj-finaleRings";
    const lionBox = $(".tj-cr-lion .tj-crBody"), L = lionBox && lionBox.getBoundingClientRect();
    for (const src of CREATURES.filter((c) => c.kind === "roarwave" && c.el)) {
      const body = src.el.querySelector(".tj-crBody"); if (!body) continue;
      const b = body.getBoundingClientRect(), set = document.createElement("div"), at = document.createElement("div");
      set.className = "tj-finaleRingSet"; set.style.opacity = getComputedStyle(body).opacity;
      if (L && !src.over) { const cx = L.left + L.width / 2, cy = L.top + L.height / 2, rad = Math.min(L.width, L.height) * 0.5;
        set.style.webkitMaskImage = set.style.maskImage = `radial-gradient(circle at ${cx.toFixed(0)}px ${cy.toFixed(0)}px, transparent ${(rad * 0.7).toFixed(0)}px, #000 ${(rad * 1.05).toFixed(0)}px)`; }
      Object.assign(at.style, { position: "absolute", left: b.left + "px", top: b.top + "px", width: b.width + "px", height: b.height + "px" });
      set.appendChild(at);
      body.querySelectorAll(".wave").forEach((w) => {
        const an = w.getAnimations().find((x) => x.animationName === "tj-roarWave"); if (!an) return;
        const kf = an.effect.getKeyframes(), tm = an.effect.getTiming();
        if (an.playState !== "finished") { const ring = w.cloneNode(true); at.appendChild(ring); ring.animate(kf, tm).currentTime = an.currentTime; }
        for (let k = 0; k < RING_PULSES; k++)   // the same pulse again (the same rings, motion and spacing), each made only as it begins
          later(() => { const again = w.cloneNode(true); at.appendChild(again); again.animate(kf, { ...tm, delay: Math.max(0, tm.delay - 100) }); }, k * RING_PULSE_GAP_MS);
      });
      layer.appendChild(set);
    }
    wrap.appendChild(layer);   // (its fade follows the video's own clock: finale.js, FINALE.rings)
  }
  off.push(() => finale.destroy());
  // the unlock cards (after the roar): the new song, then the unreleased music video (Laylo)
  const unlock = $(".tj-unlock"), unlockVideo = $(".tj-unlockVideo");
  let unlockShown = false, cardUp = false;   // (while the card is up the world behind it rests: it's dark and blurred)
  function showUnlocks(after = UNLOCK_AFTER_ROAR_MS) {   // (called as he roars, or at the finale video's end)
    if (unlockShown) return; unlockShown = true;
    // the card rises right after the roar, once the shake has settled; the hook plays on under it
    later(() => {
      unlock.hidden = false; unlockVideo.style.setProperty("--h", unlockVideo.offsetHeight + "px");
      void unlock.offsetWidth; unlock.classList.add("show"); unlockVideo.classList.add("show");
      later(() => { if (unlock.classList.contains("show")) { cardUp = true; root.classList.add("carded"); } }, 1300);   // (once the dark has come in over it)
    }, after);
  }
  // the card closed (their X, or off to Laylo): once it's gone, a gentle glide down to "My Story"
  const closeUnlock = () => { finale.stop(); cardUp = false; root.classList.remove("carded"); unlock.classList.remove("show");   // (and the held video gives way to the world)
    later(() => glideTo(STORY_START_SVH / 100 * Hs(), GLIDE_MS), 900);
    later(() => { unlock.hidden = true; unlockVideo.classList.remove("show"); unlockShown = false; }, 600); };
  on($(".tj-unlockClose"), "click", (e) => { e.preventDefault(); e.stopPropagation(); closeUnlock(); });
  on($(".tj-unlockGo"), "click", () => later(closeUnlock, 400));
  // a slow, eased scroll (the browser's own smooth scroll is quick and abrupt)
  let glideRaf = 0;
  function glideTo(top, ms) {
    cancelAnimationFrame(glideRaf);
    scroller.classList.remove("locked");
    const from = scroller.scrollTop, t0 = performance.now();
    const step = () => { const u = Math.min(1, (performance.now() - t0) / ms), e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
      scroller.scrollTop = from + (top - from) * e; if (u < 1) glideRaf = requestAnimationFrame(step); };
    glideRaf = requestAnimationFrame(step);
  }
  const stopGlide = () => cancelAnimationFrame(glideRaf);   // (their own touch or wheel takes over)
  on(scroller, "touchstart", stopGlide, { passive: true }); on(scroller, "wheel", stopGlide, { passive: true });
  let summonAt = 0;
  // The lion's tap: kept light. "Welcome to my K-ingdom" (the lion's cut of the song) starts; the
  // spotlight closes in, he charges and roars on the song's "K" (read from the song's own clock each
  // frame), and the unlock card follows the roar.
  function summon() {
    if (summonAt || roaring || frozen) return;
    summonAt = performance.now(); root.classList.add("summoned");
    sound.lion();
    if (USE_FINALE_VIDEO) finale.start();   // (already loaded and running hidden: it's taken back to its start, kept on the song)
    focus();
    awaitDrop();
  }
  let songLed = false;
  function awaitDrop() {
    const since = (performance.now() - summonAt) / 1000, t = sound.lionTime();
    if (t != null && t > LION_START_S + 0.02) {   // (the song is really playing: past where the tap starts it)
      songLed = true;
      if (!root.classList.contains("charging") && !roaring && t >= LION_DROP_S - CHARGE_MS / 1000) roar();   // the charge
      if (t >= LION_DROP_S - ROAR_EARLY_S) { songLed = false; return roar(true); }                           // the roar, on the K
      return requestAnimationFrame(awaitDrop);
    }
    // sound off, or it never starts: by the clock from the tap (a slow start is waited for a while)
    const lead = Math.max(CHARGE_MS / 1000, (FOCUS_MS + CHARGE_MS) / 1000 - since);
    if ((t == null && since >= LION_DROP_S - LION_START_S - lead) || since > 2) { songLed = false; return roar(); }
    requestAnimationFrame(awaitDrop);
  }
  function release() {
    root.classList.remove("frozen"); scroller.classList.remove("locked"); frozen = false; summonAt = 0; alignT = null;
  }
  function roar(force) {
    if (roaring) return;
    if (force) { roaring = true; root.classList.add("roaring"); root.classList.remove("focus", "charging"); return roarNow(); }
    if (!frozen) { focus(); return later(roar, FOCUS_MS); }
    const wait = FOCUS_MS - (performance.now() - focusAt);
    if (wait > 0) return later(roar, wait);
    // the charge: the vignette drops hard around the lion at once, then he roars
    if (!root.classList.contains("charging")) {
      aimFocus(); root.classList.add("charging"); haptic(25); chargeAt = performance.now();
      return songLed ? undefined : later(roar, CHARGE_MS);   // (led by the song: its clock fires the roar)
    }
    if (performance.now() - chargeAt < CHARGE_MS - 40) return;   // a second tap mid-charge waits for it
    roaring = true; root.classList.add("roaring"); root.classList.remove("focus", "charging");
    roarNow();
  }
  function roarNow() {
    if (!USE_FINALE_VIDEO) showUnlocks();   // the card, once he's roared (UNLOCK_AFTER_ROAR_MS on)
    haptic([70, 30, 90, 30, 120, 40, 180]);
    scatter();
    // the roar sound plays here, and FINALE_AFTER_MS later (once made) the clip into the lion's eye
    later(() => {
      root.classList.remove("roaring"); roaring = false;
      if (!finale.active) release();   // (with the finale, the world waits under it until it ends)
    }, ROAR_MS);
  }
  let bisonCallAt = -1e9;
  const lightBison = () => {
    const now = performance.now();
    if (now - bisonCallAt < 350) return;   // one tap sends both a touch and a pointer event
    bisonCallAt = now;
    if (lionMode) return summon();
    // the last tap: every other totem is awake and the bison has lifted its head. It turns to you,
    // its totem fills, and the Kingdom awakens (it becomes the lion)
    if (bisonReady() && now - bisonTapAt > 600) return bisonMoment();
    if (now - bisonTapAt < BISON_TAP_S * 1000) return;
    // the first tap: it lifts its head from the grass (its totem half lit) and gives its gift
    bisonTapAt = now; bison.classList.add("is-on", "up"); wake("bison");
    later(() => { if (!bison.classList.contains("facing")) bison.classList.remove("up"); }, BISON_UP_MS);   // ...and back to the grass: unresolved
    // its gift: a ring of gold light across the ground from its hooves, flowers glinting along it
    bison.classList.remove("blessing"); void bison.offsetWidth; bison.classList.add("blessing");
    later(() => { bison.classList.add("bloomed"); bison.classList.remove("blessing"); }, 4600);   // its flowers stay
    clearTimeout(bisonOnTimer);
    bisonOnTimer = later(() => { if (!bisonHover) bison.classList.remove("is-on"); }, BISON_TAP_S * 1000);
  };
  on(window, "pointerdown", (e) => { if (overBison(e.clientX, e.clientY, 30)) lightBison(); }, { passive: true, capture: true });
  // (on iPhone only some touches let audio start: any touch after the lion's tap may get the song going)
  on(window, "touchend", () => { finale.kick(); if (summonAt) sound.kick(); }, { passive: true, capture: true });
  on(window, "click", () => { finale.kick(); if (summonAt) sound.kick(); }, { capture: true });
  on(window, "touchstart", (e) => { const t = e.touches[0]; if (t && overBison(t.clientX, t.clientY, 30)) lightBison(); }, { passive: true, capture: true });
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) on(window, "mousemove", (e) => {
    const h = overBison(e.clientX, e.clientY, 10);
    if (h === bisonHover) return;
    bisonHover = h; bison.classList.toggle("is-on", h || performance.now() - bisonTapAt < BISON_TAP_S * 1000 || bison.classList.contains("facing"));
    docEl.classList.toggle("tj-bison-hover", h);
  }, { passive: true });
  // The owl: a tap (or hover) turns its head to you, then it opens its eyes; a while later it
  // closes them and looks back out over the world.
  let owl = null, owlBusy = false, owlHover = false, perch = null, butterfly = null, salmon = null, homeward = null, cocoon = null;
  // the lolo's cocoon: tapped, it pulses gold and splits, and the moth unfolds into the light
  const overCocoon = (x, y) => {
    if (!cocoon || cocoon.gone || cocoon.hatching || phase !== "world") return false;
    const r = cocoon.el.firstChild.getBoundingClientRect(), pad = 18;
    return r.width && x > r.left + r.width * 0.25 - pad && x < r.right - r.width * 0.25 + pad && y > r.top + r.height * 0.15 && y < r.bottom + pad;
  };
  function hatch() {
    cocoon.hatching = true; cocoon.el.classList.add("hatching"); haptic(30);
    later(() => {
      butterfly.hatchAt = performance.now() / 1000; butterfly.el.classList.add("unfolding"); wake("butterfly");
      later(() => { cocoon.gone = true; }, 900);
    }, 650);
  }
  // a moving target: the leaping salmon is hit-tested where it is right now (with some forgiveness)
  const overSalmon = (x, y) => {
    if (!salmon || phase !== "world" || salmon.el.style.opacity === "0" || salmon.fish.style.opacity === "0") return false;
    const r = salmon.fish.getBoundingClientRect(), pad = 34;
    return r.width && x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };
  const catchSalmon = () => {
    if (salmon.el.classList.contains("caught")) return;
    salmon.el.classList.add("caught"); wake("salmon"); haptic(40);
    homeward.classList.remove("run"); void homeward.getBoundingClientRect(); homeward.classList.add("run");
    later(() => homeward.classList.remove("run"), 3600);
    later(() => salmon.el.classList.remove("caught"), 1400);
  };
  // the bluebird and the landed butterfly: a tap sends it flying (hover on desktop lights it a touch)
  const overFlier = (c, x, y) => {
    if (!c || c.flyAt || phase !== "world" || c.el.style.opacity === "0" || (c === butterfly && !c.emerged)) return false;
    const r = c.el.firstChild.getBoundingClientRect(); if (!r.width) return false;
    const pad = Math.max(22, r.width * 0.4);
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };
  const fly = (c) => {
    c.flyAt = performance.now() / 1000; c.el.classList.remove("is-on"); wake(c === perch ? "bluebird" : "butterfly");
    if (c === perch) dawn(c);
  };
  // the bluebird's gift: a breath of dawn over the world, and a song of gold motes rising from it
  function dawn(c) {
    root.classList.remove("dawning"); void root.offsetWidth; root.classList.add("dawning");
    later(() => root.classList.remove("dawning"), 2800);
    const now = performance.now() / 1000, ref = c.el.nextSibling;
    for (let i = 0; i < 7; i++) {
      const m = { kind: "note", layer: "juniper", w: 9 + (i % 3) * 3, born: now + i * 0.11, burst: true, ph: i * 1.7 };
      m.pose = (t) => {
        const d = t - m.born; if (d < 0) return null;
        if (d > 2.4) { m.dead = true; return null; }
        return { x: PERCH.x - 10 + 18 * Math.sin(d * 3 + m.ph) - 30 * d, y: PERCH.y - 40 - 70 * d, op: Math.sin(Math.PI * d / 2.4) };
      };
      m.el = creatureEl(m); world.insertBefore(m.el, ref); CREATURES.push(m);
    }
  }
  const fliers = () => [perch, butterfly];
  // one finger fires touchstart and pointerdown: the second must not fall through to the sky behind
  let lastTap = { t: -1e9, x: 0, y: 0 };
  const tapFliers = (x, y) => {
    const now = performance.now();
    if (now - lastTap.t < 400 && Math.abs(x - lastTap.x) < 30 && Math.abs(y - lastTap.y) < 30) return;
    lastTap = { t: now, x, y };
    if (overCocoon(x, y)) return hatch();
    if (overSalmon(x, y)) return catchSalmon();   // first: it's only out of the water a moment, and the lolo wanders the same water
    for (const c of fliers()) if (overFlier(c, x, y)) return fly(c);
    if (overBison(x, y, 30)) return;
    if (tapAspens(x, y)) return;
    tapClouds(x, y);
  };
  const hovering = new Set();
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) on(window, "mousemove", (e) => {
    for (const c of fliers()) {
      if (!c) continue;
      const h = overFlier(c, e.clientX, e.clientY);
      if (h === hovering.has(c)) continue;
      if (h) hovering.add(c); else hovering.delete(c);
      c.el.classList.toggle("is-on", h);
    }
    docEl.classList.toggle("tj-flier-hover", hovering.size > 0);
  }, { passive: true });
  off.push(() => docEl.classList.remove("tj-flier-hover"));
  on(window, "pointerdown", (e) => tapFliers(e.clientX, e.clientY), { passive: true, capture: true });
  on(window, "touchstart", (e) => { const t = e.touches[0]; if (t) tapFliers(t.clientX, t.clientY); }, { passive: true, capture: true });
  const overOwl = (x, y, margin) => {
    if (!owl || phase !== "world" || owl.style.opacity === "0") return false;
    const r = owl.firstChild.getBoundingClientRect(); if (!r.width) return false;
    const pad = Math.max(margin, r.width * 0.3);
    return x > r.left - pad && x < r.right + pad && y > r.top - pad && y < r.bottom + pad;
  };
  const owlLook = () => {
    if (owlBusy) return; owlBusy = true; wake("owl");
    later(() => {   // the sheet of the Flower of Life ripples out across the whole world from the owl's eyes
      const sight = $(".tj-sight"), sr = sight.getBoundingClientRect(), r = owl.firstChild.getBoundingClientRect();
      const ox = r.left + r.width / 2 - sr.left, oy = r.top + r.height * 0.22 - sr.top;
      sight.style.setProperty("--ox", ox.toFixed(1) + "px"); sight.style.setProperty("--oy", oy.toFixed(1) + "px");
      sight.style.setProperty("--bx", (ox - FLOWER_TILE_WH[0] / 2).toFixed(1) + "px"); sight.style.setProperty("--by", (oy - FLOWER_TILE_WH[1] / 2).toFixed(1) + "px");
      root.classList.remove("owlsight"); void sight.offsetWidth; root.classList.add("owlsight");
      later(() => root.classList.remove("owlsight"), 4200);
    }, OWL_LOOK_MS);
    owl.classList.add("look");
    later(() => owl.classList.add("open"), OWL_LOOK_MS);
    const rest = () => {
      if (owlHover) return later(rest, 500);
      owl.classList.remove("open");
      later(() => { owl.classList.remove("look"); later(() => { owlBusy = false; }, 600); }, 350);
    };
    later(rest, OWL_LOOK_MS + OWL_HOLD_MS);
  };
  on(window, "pointerdown", (e) => { if (overOwl(e.clientX, e.clientY, 24)) owlLook(); }, { passive: true, capture: true });
  on(window, "touchstart", (e) => { const t = e.touches[0]; if (t && overOwl(t.clientX, t.clientY, 24)) owlLook(); }, { passive: true, capture: true });
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) on(window, "mousemove", (e) => {
    const h = overOwl(e.clientX, e.clientY, 6);
    if (h === owlHover) return;
    owlHover = h; if (h) owlLook();
    docEl.classList.toggle("tj-owl-hover", h);
  }, { passive: true });
  off.push(() => docEl.classList.remove("tj-owl-hover"));
  function creatureEl(c) {
    const el = document.createElement("div");
    c.t0 = 0;
    el.className = `tj-cr tj-cr-${c.kind}${c.over ? " over" : ""}${c.glint ? " glint" : ""}`; el.style.opacity = "0"; el.setAttribute("aria-hidden", "true");
    if (offObs) offObs.observe(el);
    const body = document.createElement("div"); body.className = "tj-crBody"; body.style.width = c.w + "px";
    if (c.delay) body.style.setProperty("--delay", `-${c.delay}s`);
    if (c.kind === "aspen") body.innerHTML = sacredAura();
    else if (c.kind === "salmon") {
      body.style.height = POOL.h + "px";
      body.innerHTML = `<div class="fish" style="width:${SALMON_W}px"><i class="halo"></i>` + ["rise", "peak", "dive"].map((k) =>
        `<img class="${k}" src="${A}trev-world-salmon-${k}.webp" alt="">`).join("") + `</div>`;
      salmon = c; c.fish = body.firstChild; c.imgs = [...c.fish.querySelectorAll("img")];
      c.update = (pose) => {
        const u = pose.u, ok = u >= 0;
        c.fish.style.opacity = ok ? "1" : "0";
        if (!ok) return;
        const x = SALMON_X[0] + (SALMON_X[1] - SALMON_X[0]) * u, y = POOL.h + SALMON_DEPTH - SALMON_RISE * u * (1 - u);
        c.fish.style.transform = `translate3d(${(x - SALMON_W / 2).toFixed(1)}px, ${(y - SALMON_W / 2).toFixed(1)}px, 0) rotate(${(-8 + 16 * u).toFixed(1)}deg)`;
        const k = u < 0.36 ? 0 : u < 0.64 ? 1 : 2;
        if (k !== c.stage) { c.stage = k; c.imgs.forEach((im, i) => { im.style.opacity = i === k ? "1" : "0"; }); }
      };
    }
    else if (c.kind === "splash") body.innerHTML = c.glint ? "<span></span>" : "<span></span><span></span>";
    else if (c.kind === "lion") {
      body.innerHTML = sacredAura() + `<i class="burst"></i><img class="stand" src="${A}trev-world-lion.webp" alt="The white lion">`
        + `<img class="roar" src="${A}trev-world-lion-roar.webp" alt="">`;
      lion = c;
    }
    else if (c.kind === "rainbow") body.innerHTML = `<i></i>`;
    // the roar's rings: one pre-drawn Flower of Life image each (the GPU just scales it), not live vector
    // circles, which phones re-draw at every size as they grow (that's what made the line work stutter)
    else if (c.kind === "roarwave") body.innerHTML = [0, 1, 2, 3].map((i) => `<div class="wave" style="--i:${i}"><img src="${A}trev-roar-ring.webp" alt="" decoding="async"></div>`).join("");
    else if (c.kind === "bird") body.innerHTML = `<div class="frames" style="--flap:${c.flap}s;aspect-ratio:${FLYER[c.bird].join(" / ")}${c.flip ? ";transform:scaleX(-1)" : ""}">`
      + (c.bird === "swallow"   // Burnell's two frames, each centred
        ? `<img class="up mid" src="${A}trev-world-swallow-up.webp" alt=""><img class="down mid" src="${A}trev-world-swallow-down.webp" alt=""></div>`
        : `<img class="up" src="${A}trev-world-${c.bird}-a.webp" alt=""><img class="down" src="${A}trev-world-${c.bird}-b.webp" alt=""></div>`);
    else if (c.kind === "perch") {
      body.innerHTML = sacredAura() + `<img class="sit" src="${A}trev-world-bluebird-perched.webp" alt="">`
        + `<div class="frames"><img class="up" src="${A}trev-world-bluebird-a.webp" alt=""><img class="down" src="${A}trev-world-bluebird-b.webp" alt=""></div>`;
      c.flyAt = 0; c.flying = false; perch = c;
    }
    else if (c.kind === "lizard") body.innerHTML = `<div class="frames"><img class="rest" src="${A}trev-world-lizard-a.webp" alt=""><img class="up" src="${A}trev-world-lizard-b.webp" alt=""></div>`;
    else if (c.kind === "owl") {
      body.innerHTML = `<div class="aura"><div class="glow"></div><i class="geo"></i></div>`   // (its geometry baked: trev-aura-geo-owl.webp)
        + ["away", "closed", "open"].map((k) => `<img class="${k}" src="${A}trev-world-owl-${k}.webp" alt="">`).join("");
      owl = el;
    }
    else if (c.kind === "cocoon") { body.innerHTML = sacredAura() + `<img class="pod" src="${A}trev-world-lolo-cocoon.webp" alt="A glowing cocoon"><i class="flash"></i>`; cocoon = c; }
    else if (c.kind === "butterfly") {
      body.innerHTML = c.landed
        ? sacredAura() + `<div class="moth"><img class="open" src="${A}trev-world-lolo-open.webp" alt="The lolo"><img class="raised" src="${A}trev-world-lolo-raised.webp" alt=""><i class="sweep" style="-webkit-mask-image:url(${A}trev-world-lolo-open.webp);mask-image:url(${A}trev-world-lolo-open.webp)"></i></div>`
        : `<img class="wings" src="${A}trev-world-butterfly.webp" alt="">`;
      if (c.landed) { el.classList.add("landed"); c.flyAt = 0; c.flying = false; butterfly = c; }
    }
    else if (c.kind === "leaf") body.innerHTML = `<img src="${A + c.src}" alt="">`;
    else if (c.kind === "falls") {   // streaks running down, seen only through the falls' own water
      body.style.height = c.h + "px";
      // drawn on a small canvas: the streaks, then cut to the water's shape (it was a moving texture behind an
      // image mask, a mask some Android phones fail to draw)
      const W = c.w, H = c.h, cv = document.createElement("canvas"); cv.width = W; cv.height = H; cv.className = "flowCv";
      body.appendChild(cv);
      const g = cv.getContext("2d"), streaks = new Image(), water = new Image();
      let pat = null, ready = 0, shown = -1;
      const still = matchMedia("(prefers-reduced-motion: reduce)").matches, t0 = performance.now();
      const draw = (now) => {
        if (!el.isConnected) return;
        if (ready === 2 && !el.classList.contains("tj-off") && document.visibilityState === "visible") {
          const off = still ? 0 : Math.round(((now - t0) / 1600 * 256) % 256);   // (the old animation: 256px every 1.6s)
          if (off !== shown) {
            shown = off;
            g.globalCompositeOperation = "source-over"; g.clearRect(0, 0, W, H);
            g.setTransform(1, 0, 0, 1, 0, off - 256); g.fillStyle = pat; g.fillRect(0, 0, W, H + 256); g.setTransform(1, 0, 0, 1, 0, 0);
            g.globalCompositeOperation = "destination-in"; g.drawImage(water, 0, 0, W, H);
          }
        }
        if (!still || shown < 0) requestAnimationFrame(draw);
      };
      const loaded = () => {
        if (++ready < 2) return;
        pat = g.createPattern(streaks, "repeat");
        if (pat.setTransform) pat.setTransform(new DOMMatrix().scale(64 / streaks.naturalWidth, 256 / streaks.naturalHeight));   // (the tile was 64x256)
        requestAnimationFrame(draw);
      };
      streaks.onload = loaded; water.onload = loaded;
      streaks.src = `${A}trev-world-falls-streaks.webp`; water.src = `${A}trev-world-falls-mask.webp`;
    } else body.innerHTML = "<span></span>";
    el.appendChild(body);
    return el;
  }
  // creatures off screen: their looping animations (wings, auras, glints) pause until they're back in view
  const offObs = typeof IntersectionObserver !== "undefined"
    ? new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("tj-off", !e.isIntersecting)), { rootMargin: "120px" }) : null;
  if (offObs) off.push(() => offObs.disconnect());
  // ---------- the About story: an ordinary page in the scroller, below the world ----------
  function buildAbout() {
    const fig = (c, cls = "") => {
      if (!c.media) return "";
      const img = `<img src="${A + c.media}" alt="${c.alt}" width="${c.w}" height="${c.h}" loading="lazy" decoding="async"${c.pos ? ` style="object-position:${c.pos}"` : ""}>`;
      const inner = c.video
        ? `<div class="ab-vid">${img}<video class="tj-hidden" muted loop playsinline preload="none" aria-hidden="true" src="${A + c.video + MV}"></video></div>`
        : img;
      // (--r, its shape: a desktop sizes it from that, so it has its size before it loads)
      return `<figure class="ab-fig ab-rv${c.push ? " push" : ""}${c.para ? " para" : ""}${c.w && c.w < c.h ? " tall" : ""} ${cls}" style="--r:${(c.w / c.h).toFixed(4)}">${inner}</figure>`;
    };
    const line = (b) => typeof b === "string" ? `<p>${b}</p>`
      : b.reveal ? `<p class="ab-reveal ab-rv${b.last ? " last" : ""}">${b.reveal}</p>`
      : b.em ? `<p class="ab-em">${b.em}</p>`
      : b.statement ? `<p class="ab-statement">${b.statement}</p>`
      : b.quote ? `<blockquote class="ab-quote ab-rv"><p>${b.quote}</p><cite>${b.cite}</cite></blockquote>` : "";
    let html = "";
    for (const c of STORY) {
      if (c.kind === "open") {   // (its photograph is in the background: aboutBg .photo)
        html += `<section class="ab-open" data-mood="${c.mood}" aria-label="About"><span class="ab-openAlt" role="img" aria-label="${c.alt}"></span>`
          + `<div class="ab-openText ab-rv"><span class="ab-eyebrow">${c.eyebrow}</span><h2 class="ab-metal ab-title-xl">${c.title}</h2></div></section>`;
      } else if (c.kind === "prologue") {
        html += `<section class="ab-prologue" data-mood="${c.mood}">${fig(c, "archival")}<p class="ab-line ab-rv">${c.line}</p></section>`;
      } else {
        // the chapter in three pieces (its title, photograph and words), so each can be composed on its own
        const head = `<header class="ab-head"><span class="ab-num ab-rv">${String(c.n).padStart(2, "0")}</span><h3 class="ab-metal ab-rv">${c.title}</h3></header>`;
        const body = `<div class="ab-body">${c.body.map(line).join("")}`
          // the story, ended, in song (We Are The I Am): a small card under the last line
          + (c.song ? `<div class="ab-song ab-rv"><button class="ab-play" type="button" aria-pressed="false"><span class="ic" aria-hidden="true"></span><span class="lb">${c.song}</span></button></div>` : "")
          + (c.cta ? `<div class="ab-cta ab-rv"><p class="ab-ctaHead">${c.ctaHead}</p><span class="tj-ctaNote">${c.ctaNote}</span>`
            + `<a class="tj-cta" href="${LAYLO_URL}" target="_blank" rel="noopener noreferrer">${c.cta}</a></div>` : "")
          + `</div>`;
        html += `<article class="ab-ch mode-${c.mode} lay-${c.lay} m-${c.m}${c.media ? "" : " nofig"}" data-mood="${c.mood}" data-ch="${c.n}">${head}${fig(c)}${body}</article>`;
      }
    }
    aboutEl.innerHTML = html;
    const play = aboutEl.querySelector(".ab-play");
    if (play) {
      const paint = () => { const on = sound.storyPlaying; play.classList.toggle("on", on); play.setAttribute("aria-pressed", String(on));
        play.querySelector(".lb").textContent = on ? "Pause" : "Hear this story in song"; };
      on(play, "click", (e) => { e.preventDefault(); sound.story(); paint(); });
      off.push(sound.subscribe(paint)); paint();
    }
    const v = aboutEl.querySelector(".ab-vid video");
    if (v) { v.muted = true; showWhenPlaying(v); aboutVideo = v; }
    const reduce = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof IntersectionObserver === "undefined") { aboutEl.querySelectorAll(".ab-rv").forEach((e) => e.classList.add("in")); return; }
    // things rise in once as they come into view (the titles' glint with them)
    const rv = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); rv.unobserve(e.target);
      if (e.target.classList.contains("ab-cta")) haptic([15, 60, 25]); } }),   // (the story's end: a soft double buzz)
      { root: scroller, rootMargin: "0px 0px -10% 0px", threshold: 0.12 });
    aboutEl.querySelectorAll(".ab-rv").forEach((e) => rv.observe(e));
    // phones: the story's words warm from soft grey to full cream as each one reaches the middle of the screen
    if (!reduce && matchMedia("(hover: none), (pointer: coarse)").matches) {
      aboutEl.classList.add("ab-lightup");
      const lu = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("lit"); lu.unobserve(e.target); } }),
        { root: scroller, rootMargin: "0px 0px -42% 0px", threshold: 0 });
      aboutEl.querySelectorAll(".ab-body > p:not(.ab-rv), .ab-quote p").forEach((e) => lu.observe(e));
      off.push(() => lu.disconnect());
    }
    // the light behind the story follows the chapter crossing the middle of the screen
    const mo = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) aboutBg.dataset.mood = e.target.dataset.mood; }),
      { root: scroller, rootMargin: "-48% 0px -48% 0px", threshold: 0 });
    aboutEl.querySelectorAll("[data-mood]").forEach((e) => mo.observe(e));
    // chapter 6's loop plays only while it's on screen (never with reduced motion)
    const vo = aboutVideo && !reduce ? new IntersectionObserver(([e]) => { if (e.isIntersecting) aboutVideo.play().catch(() => {}); else aboutVideo.pause(); },
      { root: scroller, threshold: 0.3 }) : null;
    if (vo) vo.observe(aboutVideo.parentElement);
    // the page's height follows the story's (images settle in their boxes, fonts load)
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(remeasure) : null;
    if (ro) ro.observe(aboutEl);
    off.push(() => { rv.disconnect(); mo.disconnect(); if (vo) vo.disconnect(); if (ro) ro.disconnect(); });
  }
  function buildWorld() {
    if (worldBuilt) return; worldBuilt = true;
    const img = (src, w) => {
      const el = document.createElement("img");
      el.alt = ""; el.decoding = "async"; el.style.width = w + "px";
      el.addEventListener("load", onLayer, { once: true }); el.addEventListener("error", onLayer, { once: true });
      el.src = src; return el;
    };
    // each painted layer as a canvas holding the painting at its own resolution: the phone keeps it as one picture,
    // where an image is redrawn in tiles at the screen's full sharpness, tiles a phone short of graphics memory
    // drops (the holes and misplaced patches some Android phones showed)
    const layerCanvas = (src, w) => {
      const cv = document.createElement("canvas"), im = new Image(); cv.style.width = w + "px"; im.decoding = "async";
      im.onload = () => {
        cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.style.height = (w * im.naturalHeight / im.naturalWidth).toFixed(1) + "px";
        cv.getContext("2d").drawImage(im, 0, 0); onLayer(); };
      im.onerror = onLayer; im.src = src; return cv;
    };
    rimEl.alt = ""; Object.assign(rimEl.style, { width: RIM.w + "px", mixBlendMode: "screen", opacity: 0 });
    rimEl.addEventListener("load", onLayer, { once: true }); rimEl.addEventListener("error", onLayer, { once: true });
    rimEl.src = A + "w3-rim.webp";
    for (const L of LAYERS) {
      const lsrc = `${A}w3-${L.key}.webp${L.key === "juniper" ? "?v=2" : ""}`;
      L.el = L.key === "bison" ? bisonRig(L) : (LAYER_CANVAS ? layerCanvas(lsrc, L.w) : img(lsrc, L.w)); L.el.classList.add(`tj-lyr-${L.key}`); world.appendChild(L.el);
      if (L.key === "mountains") world.appendChild(rimEl);
      for (const c of CLOUDS) if (c.after === L.key) {
        c.el = LAYER_CANVAS ? layerCanvas(A + c.src, c.w) : img(A + c.src, c.w); c.el.classList.add("tj-cloud"); c.el.style.opacity = c.op; world.appendChild(c.el);
      }
      for (const c of CREATURES) if (!c.top && (c.layer || c.after) === L.key) { c.el = creatureEl(c); world.appendChild(c.el); }
    }
    world.appendChild(sunsetEl);
    // the salmon's way home, drawn in canvas coordinates (pool -> cascades -> the falls)
    world.insertAdjacentHTML("beforeend", `<svg class="tj-homeward" viewBox="0 0 941 1672" aria-hidden="true">`
      + `<path pathLength="1" d="M438 1300 C 425 1250 400 1190 392 1150 S 470 1060 530 1000 S 520 900 488 820 S 462 700 458 640 S 456 590 456 575"/>`
      + `<path class="core" pathLength="1" d="M438 1300 C 425 1250 400 1190 392 1150 S 470 1060 530 1000 S 520 900 488 820 S 462 700 458 640 S 456 590 456 575"/></svg>`);
    homeward = world.lastChild;
    for (const c of CREATURES) if (c.top) { c.el = creatureEl(c); world.appendChild(c.el); }
    // the bison's pictures as canvases too (same classes and styles), for the same reason as the layers
    if (LAYER_CANVAS) for (const im of [...world.querySelectorAll(".tj-bison img")]) {   // (the bison: a dozen pieces, the one that faded)
      const cv = document.createElement("canvas"); cv.className = im.className; cv.style.cssText = im.style.cssText;
      if (im.alt) { cv.setAttribute("role", "img"); cv.setAttribute("aria-label", im.alt); } else cv.setAttribute("aria-hidden", "true");
      const draw = () => { if (!im.naturalWidth) return; cv.width = im.naturalWidth; cv.height = im.naturalHeight; cv.getContext("2d").drawImage(im, 0, 0); };
      if (im.complete && im.naturalWidth) draw(); else im.addEventListener("load", draw, { once: true });
      im.replaceWith(cv);
    }
    $(".tj-side").style.backgroundImage = `url(${A}w3-sky.webp)`;
    buildAbout();
  }

  // Sized by the stage itself (max(100lvh, 100vh): it doesn't change as Safari's toolbars come and
  // go), never by the live window height.
  // Wide screens: the painting stretched edge to edge (soft, as the phone's painting is). It's then much
  // taller than the screen, so the world assembles over the first DESK_BUILD of the descent and the rest
  // of it travels down the finished painting (DESK_FOCUS, canvas y at the screen's middle): from the owl
  // high in the aspens down to where the bison, the bluebird, the cocoon and the salmon all sit together
  function worldFit(p = 0) {
    ensure(); const W = sizes.sw, H = sizes.sh;
    const narrow = W / H <= 0.8;
    if (!narrow) {
      const k = W / CANVAS.w, colW = W;
      const fy = DESK_FOCUS[0] + (DESK_FOCUS[1] - DESK_FOCUS[0]) * smooth((p - DESK_PAN_FROM) / (1 - DESK_PAN_FROM));
      const oy = Math.min(0, Math.max(H - CANVAS.h * k, H / 2 - fy * k));
      return { W, H, narrow, colW, k, ox: (W - colW) / 2, oy };
    }
    const colW = W, k = Math.max(colW / CANVAS.w, H / CANVAS.h);
    return { W, H, narrow, colW, k, ox: (W - CANVAS.w * k) / 2, oy: (H - CANVAS.h * k) / 2 };
  }
  let tx = 0, ty = 0;   // the eased phone tilt (Burnell's: it glides rather than jitters)
  // write a style only when its value changes (an unchanged write still makes the browser re-check)
  const put = (el, prop, v) => { const k = "_" + prop; if (el[k] !== v) { el[k] = v; el.style[prop] = v; } };
  let sideEl = null, edgeEls = null;
  function worldLayout(p) {
    sideEl = sideEl || $(".tj-side");
    const { W, H, narrow, colW, k, ox, oy: oy0 } = worldFit(p);
    if (!narrow) p = Math.min(1, p / DESK_BUILD);   // (wide: the world is whole before the view travels down it)
    // the stage runs under Safari's bottom toolbar; over the second half of the descent the world
    // rises by that much, so at the bottom the whole painting is in view above the toolbar
    const oy = oy0 - Math.max(0, H - Hs()) * smooth((p - 0.5) / 0.5);
    setVignette(VIG_LANDED - (VIG_LANDED - VIG_BOTTOM) * clamp01(p));   // 85% on the landing to 15% at the bottom
    put(sideEl, "display", narrow ? "none" : "block");
    if (!narrow) { const e = edgeEls || (edgeEls = [...worldStage.querySelectorAll(".tj-worldEdge")]); const ew = colW >= W - 1 ? 0 : Math.min(160, colW * 0.14);   // (edge to edge: no seam to soften)
      put(e[0], "transform", `translateX(${(ox - 1).toFixed(1)}px)`); put(e[1], "transform", `translateX(${(ox + colW - ew + 1).toFixed(1)}px)`);
      put(e[0], "width", ew.toFixed(0) + "px"); put(e[1], "width", ew.toFixed(0) + "px"); }
    // the lion's moment, with the finale video: the world eases onto exactly where the video's first
    // picture will sit on this screen (its fit, Safari's bars and all), so the takeover doesn't jump
    let wx = ox, wy = oy, wk = k;
    if (alignT) {   // (only at the bottom of the descent, where his reveal is)
      const e = smooth((performance.now() - alignStart) / alignMs) * smooth((p - 0.92) / 0.08), tk = alignT.k * FINALE.w / CANVAS.w;
      wk = k + (tk - k) * e; wx = ox + (alignT.ox - ox) * e; wy = oy + (alignT.oy - oy) * e;
    }
    put(world, "transform", `translate(${wx}px, ${wy}px) scale(${wk})`);
    put(world, "clipPath", narrow ? "" : `inset(0 ${(CANVAS.w * k - colW) / 2 / k}px)`);
    const ty0 = (L) => L.y + L.from[1] * (1 - smooth((p - L.span[0]) / (L.span[1] - L.span[0])));
    const gx = (L) => tx * (L.depth - 0.3) * TILT_X, gy = (L) => ty * Math.max(0, L.depth - 0.1) * TILT_Y;
    for (const L of LAYERS) {
      const t = 1 - smooth((p - L.span[0]) / (L.span[1] - L.span[0]));
      L.cx = L.x + L.from[0] * t + gx(L); L.cy = L.y + L.from[1] * t + gy(L);
      put(L.el, "transform", `translate3d(${L.cx.toFixed(1)}px, ${L.cy.toFixed(1)}px, 0)`);
    }
    const sunY = SUN_SKY_Y + ty0(LAYERS[0]), ridgeY = RIDGE_Y + ty0(LAYERS[1]);
    const hid = clamp01((sunY + SUN_R - ridgeY) / (2 * SUN_R));
    const sk = smooth((sunY + SUN_R - ridgeY) / (SUN_R + 64));
    if (sunsetEl._k !== sk.toFixed(4)) {
      sunsetEl._k = sk.toFixed(4);
      sunsetEl.style.opacity = (0.06 * sk).toFixed(3); sunsetEl.style.visibility = sk > 0 ? "visible" : "hidden";
    }
    const mt = LAYERS[1];
    rimEl.style.transform = `translate3d(${(RIM.x + gx(mt)).toFixed(1)}px, ${(RIM.y + ty0(mt) + gy(mt)).toFixed(1)}px, 0)`;
    const rimO = clamp01((hid - 0.05) / 0.5);
    put(rimEl, "opacity", rimO.toFixed(3)); put(rimEl, "visibility", rimO > 0.005 ? "visible" : "hidden");
    const now = performance.now() / 1000;
    CLOUDS.forEach((c, i) => {
      // they part with the same gentle ease as the rest of the world (they used to start at full speed)
      const t = Math.min(1, p / PART_RANGE), e = smooth(t), kk = 1 + 0.3 * c.spd;
      const x = c.x0 - c.w / 2 + c.dir * 640 * kk * e + 8 * Math.sin(now * 0.3 + i) * (frozen ? clamp01(1 - (performance.now() - focusAt) / SETTLE_MS) : 1) + tx * TILT_X * CLOUD_TILT * c.depth;
      const y = c.y0 - c.w * (c.ar || 0.438) / 2 - smooth(p) * 600 * kk + ty * TILT_Y * CLOUD_TILT * c.depth;   // eased, like the layers
      put(c.el, "transform", `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${c.flip ? " scaleX(-1)" : ""}`);
      if (c.leaves && worldAt && !c.gone) {
        const o = c.op * (1 - smooth((now - worldAt - CLOUD_LEAVE_S[0]) / CLOUD_LEAVE_S[1]));
        c.el.style.opacity = o.toFixed(3); if (o <= 0) c.gone = true;
      }
    });
    if (!still) placeCreatures(now, p);
    // landing: blurred + dimmed under the copy (the video ends in exactly this state), clearing as you descend
    const veil = 1 - smooth(p / 0.3);
    // (one blur of a fixed strength over the world, faded out: a blur on the world itself, its strength
    // changing every frame, flattened and re-blurred every layer each frame on a phone, so the clouds lagged)
    const vb = `blur(${(6 * k).toFixed(1)}px)`;
    put(veilEl, "backdropFilter", vb); put(veilEl, "webkitBackdropFilter", vb);
    put(veilEl, "opacity", veil.toFixed(3));
    put(veilEl, "visibility", veil > 0.02 ? "visible" : "hidden");
    put(shade, "opacity", (0.5 * veil).toFixed(3));
    // the landing copy dissolves on the very first bit of scroll
    const o = 1 - Math.min(1, scrollNow / (Hs() * 0.14));
    put(landing, "opacity", o.toFixed(3));
    put(landing, "filter", o < 0.999 ? `blur(${((1 - o) * 8).toFixed(1)}px)` : "none");
    landing.classList.toggle("is-gone", o < 0.05);
  }
  const layerOf = Object.fromEntries(LAYERS.map((L) => [L.key, L]));
  const GONE_WHEN_FROZEN = new Set(["bird", "leaf", "mote", "ripple", "salmon", "splash"]);
  // a creature's own size change (depth) happens about its centre, not its top-left corner
  const scaleAbout = (c, k) => {
    if (!c.half || !c.half[0] || !c.half[1]) c.half = [c.el.offsetWidth / 2, c.el.offsetHeight / 2];
    const [hx, hy] = c.half;
    return ` translate(${hx.toFixed(1)}px, ${hy.toFixed(1)}px) scale(${k.toFixed(3)}) translate(${(-hx).toFixed(1)}px, ${(-hy).toFixed(1)}px)`;
  };
  function placeCreatures(t, p) {
    // the lion's moment: over SETTLE_MS the animals that roam fade out (the leaves quickest) while the
    // rest come home, then every pose holds at one fixed moment (the finale's first frame)
    const k = frozen ? clamp01((performance.now() - focusAt) / SETTLE_MS) : 0, settled = k >= 1;
    for (let i = CREATURES.length - 1; i >= 0; i--) if (CREATURES[i].dead || (settled && CREATURES[i].born && !CREATURES[i].burst)) { CREATURES[i].el.remove(); CREATURES.splice(i, 1); }
    for (const c of CREATURES) {
      const roams = !c.burst && (GONE_WHEN_FROZEN.has(c.kind) || (c.kind === "butterfly" && !c.landed) || c.born);
      if (settled && roams) { if (c.el.style.opacity !== "0") c.el.style.opacity = "0"; continue; }
      const fade = roams && frozen ? clamp01(1 - k * (c.kind === "leaf" ? 2.5 : 1.2)) : 1;
      const live = c.burst || c.flyAt || c.returnAt;   // the roar's movers and anyone flying home keep real time
      const T = USE_FINALE_VIDEO && settled && !live ? 0 : t - worldAt, tt = USE_FINALE_VIDEO && settled && !live ? 0 : t;   // (held still only for the finale video's first frame; without it the world lives on)
      const pose = c.pose(tt, p, c, T), el = c.el;
      if (pose && pose.pushing !== undefined && pose.pushing !== c.pushing) { c.pushing = pose.pushing; el.classList.toggle("pushing", pose.pushing); }
      if (pose && pose.flying !== undefined && pose.flying !== c.flying) { c.flying = pose.flying; el.classList.toggle("flying", pose.flying); }
      if (!pose) { if (el.style.opacity !== "0") el.style.opacity = "0"; continue; }
      let x = pose.x, y = pose.y;
      if (c.layer) { const L = layerOf[c.layer]; x += L.cx; y += L.cy; }
      else { x += tx * TILT_X * CLOUD_TILT * c.depth; y += ty * TILT_Y * CLOUD_TILT * c.depth; }
      const op = ((pose.op ?? 1) * fade).toFixed(2);
      if (el.style.opacity !== op) el.style.opacity = op;
      if (c.update) c.update(pose);
      const sx = pose.flip != null ? pose.flip : pose.face;
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)${pose.rot ? ` rotate(${pose.rot.toFixed(1)}deg)` : ""}${sx != null ? ` scaleX(${sx.toFixed(3)})` : ""}${pose.scale && pose.scale !== 1 ? scaleAbout(c, pose.scale) : ""}`;
    }
  }
  // Past the descent the world recedes: its still (softened, dimmed) fades in over it; once that covers it,
  // the live world is hidden (nothing in it is drawn while you read) and the story, an ordinary page in the
  // scroller, comes up over it (the scroller rises above the world from there)
  let bgShown = -1, worldResting = false, aboutUp = false, softShown = -1, sharpShown = -1;
  function aboutLayout() {
    const o = smooth(clamp01((cur - ABOUT_FADE_FROM) / (ABOUT_FADE_TO - ABOUT_FADE_FROM)));
    if (o !== bgShown && (Math.abs(o - bgShown) > 0.003 || o === 0 || o === 1)) {
      bgShown = o; aboutBg.style.opacity = o.toFixed(3); aboutBg.style.visibility = o > 0 ? "visible" : "hidden";
    }
    const rest = o >= 0.999;
    if (rest !== worldResting) { worldResting = rest; worldStage.style.visibility = rest ? "hidden" : "visible"; root.classList.toggle("tj-worldRest", rest); }
    // the opening photograph: soft out of the dark, then sharp (a little settling of scale with it), then
    // away again as the prologue comes up
    const away = 1 - smooth((cur - STORY_START_SVH - 35) / 60);
    const so = smooth((cur - ABOUT_FADE_TO + 4) / 40) * away, sh = smooth((cur - ABOUT_FADE_TO - 26) / 50) * away;
    if (Math.abs(so - softShown) > 0.003 || (so === 0) !== (softShown === 0)) { softShown = so; photoSoft.style.opacity = so.toFixed(3); photoSoft.style.visibility = so > 0 ? "visible" : "hidden"; }
    if (Math.abs(sh - sharpShown) > 0.003 || (sh === 0) !== (sharpShown === 0)) { sharpShown = sh; photoSharp.style.opacity = sh.toFixed(3); photoSharp.style.visibility = sh > 0 ? "visible" : "hidden";
      photoSharp.style.transform = `scale(${(1.035 - 0.035 * Math.min(1, sh / Math.max(away, 0.001))).toFixed(4)})`; }
    const up = scrolled() >= ABOUT_FADE_TO - 2;
    if (up !== aboutUp) { aboutUp = up; scroller.classList.toggle("tj-aboutUp", up); }
  }
  // the vignette: full on the portal, 15% lighter by the end of the transition (following the video's
  // clock), then down to 15% through the descent, coming back as you scroll up; one opacity, set only
  // when it changes
  let vigShown = -1;
  // the vignette (top and sides) drawn once into a small canvas the screen stretches: two soft gradients, so a
  // quarter-size picture looks the same, and it's kept as one picture, not tiles a phone short of memory drops
  const vigCv = vignette.querySelector(".vigCv");
  function drawVignette() {
    const W = innerWidth, H = Math.max(innerHeight, vignette.clientHeight || 0), svh = innerHeight, q = 4;
    const cw = Math.max(8, Math.ceil(W / q)), ch = Math.max(8, Math.ceil(H / q)); vigCv.width = cw; vigCv.height = ch;
    const g = vigCv.getContext("2d"), sh = svh / H;
    // sides: radial-gradient(ellipse 85% 75% at 50% 48%, transparent 52%, rgba(10,4,4,.45) 100%), over 100svh
    g.save(); g.beginPath(); g.rect(0, 0, cw, ch * sh); g.clip();
    g.translate(cw * 0.5, ch * sh * 0.48); g.scale(cw * 0.85, ch * sh * 0.75);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1); rg.addColorStop(0, "rgba(10,4,4,0)"); rg.addColorStop(0.52, "rgba(10,4,4,0)"); rg.addColorStop(1, "rgba(10,4,4,0.45)");
    g.fillStyle = rg; g.fillRect(-3, -3, 6, 6); g.restore();
    // top: linear-gradient(to bottom, rgba(10,4,4,.49) 0%, rgba(10,4,4,.28) 42%, transparent 100%), 46svh tall
    const th = ch * sh * 0.46, lg = g.createLinearGradient(0, 0, 0, th);
    lg.addColorStop(0, "rgba(10,4,4,0.49)"); lg.addColorStop(0.42, "rgba(10,4,4,0.28)"); lg.addColorStop(1, "rgba(10,4,4,0)");
    g.fillStyle = lg; g.fillRect(0, 0, cw, th);
  }
  drawVignette(); on(window, "resize", drawVignette);
  const setVignette = (o) => { if (Math.abs(o - vigShown) > 0.004) { vigShown = o; vignette.style.opacity = o.toFixed(3); } };
  let worldAt = 0;   // when the world opened (s)
  // the text-list bubble: rises in BUBBLE_AFTER_MS after the world opens; closed, it stays closed this visit
  const bubble = $(".tj-bubble");
  let bubbleClosed = false;
  try { bubbleClosed = sessionStorage.getItem("tj-bubble-closed") === "1"; } catch (e) { /* private mode */ }
  on($(".tj-bubbleClose"), "click", (e) => {
    e.preventDefault(); e.stopPropagation(); bubble.classList.remove("show"); bubbleClosed = true;
    try { sessionStorage.setItem("tj-bubble-closed", "1"); } catch (err) { /* private mode */ }
  });
  // ---------- the living world: totems, aspens, clouds and rain ----------
  // Every sacred thing is a totem: waking one fills its gold icon in the row at the top. Wake them all
  // and the Kingdom awakens (for now a gold flare; the lion, the roar and the eye come next).
  // (the aspens and the sky answer a tap too, but they aren't totems: the totems are the animals)
  const TOTEMS = ["bison", "bluebird", "butterfly", "owl", "salmon"];
  const totemRow = $(".tj-totems");
  let awake = new Set(), climaxed = false;
  // progress lasts one visit (this tab): every new visit starts with the bison and the cocoon. (It used to
  // be kept forever in localStorage, which some browsers carry into private tabs; that's cleared here.)
  try { localStorage.removeItem("tj-totems"); localStorage.removeItem("tj-awake"); } catch (e) { /* private mode */ }
  try { awake = new Set(JSON.parse(sessionStorage.getItem("tj-totems") || "[]")); climaxed = sessionStorage.getItem("tj-awake") === "1"; } catch (e) { /* private mode */ }
  // the bison's totem is only half lit by its first tap; it fills at its moment (the last tap)
  const bisonReady = () => !climaxed && TOTEMS.every((t) => awake.has(t));
  // the quest above the totems: how many are found (each once, from the same state as the icons), and,
  // once all five are, where the secret is
  const QUEST = { find: ["Find the animal totems", "Unlock them all to reveal the secret."] };
  const paintQuest = () => {
    const q = $(".tj-quest"); if (!q) return;
    const n = TOTEMS.filter((t) => awake.has(t)).length, [title, sub] = QUEST.find;
    const set = (sel, v) => { const e = q.querySelector(sel); if (e.textContent !== v) e.textContent = v; };
    set(".tj-questTitle", title); set(".tj-questSub", sub); set(".n", String(n));
    q.classList.toggle("done", n >= TOTEMS.length);
  };
  const paintTotems = () => {
    paintQuest();
    TOTEMS.forEach((k) => totemRow.querySelector(`[data-k="${k}"]`).classList.toggle("on", awake.has(k)));
    const b = totemRow.querySelector('[data-k="bison"]');
    b.classList.remove("half");
    b.classList.toggle("ready", bisonReady());
    if (bison) {
      bison.classList.toggle("ready", bisonReady());
      if (awake.has("bison") && !bison.classList.contains("blessing")) bison.classList.add("bloomed");   // a visit under way
    }
  };
  paintTotems();
  let momentDone = false;
  function bisonMoment() {
    if (momentDone) return; momentDone = true;
    totemRow.classList.add("allGlow");   // all five totems glow as he turns...
    // ...and the screen glides to where his reveal happens (the bottom of the descent), so his tap shifts nothing,
    // the world easing onto the video's frame there
    glideTo(DESCENT_SVH / 100 * Hs(), 2200);
    alignStart = performance.now(); alignT = videoFrameOnStage(); alignMs = 2200;
    bisonTapAt = performance.now(); clearTimeout(bisonOnTimer);
    bison.classList.remove("ready"); bison.classList.add("is-on", "up", "facing");
    const icon = totemRow.querySelector('[data-k="bison"]'); icon.classList.remove("half", "ready"); icon.classList.add("on", "pop");
    haptic([40, 40, 80]);
    bison.classList.remove("blessing"); void bison.offsetWidth; bison.classList.add("blessing");
    later(awaken, 1100);   // it holds your gaze a moment, then the Kingdom awakens
  }
  function wake(k) {
    if (!TOTEMS.includes(k) || awake.has(k)) return;
    awake.add(k); paintTotems(); finale.preload(); haptic(18);   // the finale video starts downloading at the first totem
    if (bisonReady()) {   // all five: the intro fades away (in this tap), and the bison turns to you by itself
      sound.fadeIntro(INTRO_FADE_MS);
      later(() => { if (bisonReady()) bisonMoment(); }, k === "bison" ? BISON_AUTO_MS[0] : BISON_AUTO_MS[1]);
    }
    const icon = totemRow.querySelector(`[data-k="${k}"]`); icon.classList.add("pop"); later(() => icon.classList.remove("pop"), 1200);
    try { sessionStorage.setItem("tj-totems", JSON.stringify([...awake])); } catch (e) { /* private mode */ }
  }
  function awaken() {
    climaxed = true; paintTotems(); root.classList.add("awakening");
    try { sessionStorage.setItem("tj-awake", "1"); } catch (e) { /* private mode */ }
    later(() => totemRow.classList.add("lion"), 1600);      // the totems leave; the lion takes the row
    later(transform, 2200);                                  // ...as the bison becomes the lion (the world stays alive)
    later(() => root.classList.remove("awakening"), 4800);
  }
  on($(".tj-lionTotem"), "click", () => { if (lionMode) summon(); });
  // the screen point -> a layer's own coordinates
  const toLayer = (x, y, key) => {
    const r = world.getBoundingClientRect(), k = r.width / CANVAS.w, L = layerOf[key];
    return [(x - r.left) / k - L.cx, (y - r.top) / k - L.cy];
  };
  // a tapped aspen sheds a burst of leaves from where you touched it
  let aspenAt = -1e9;
  function tapAspens(x, y) {
    if (phase !== "world" || !worldBuilt) return false;
    const [lx, ly] = toLayer(x, y, "aspens");
    if (lx < 0 || lx > 270 || ly < 0 || ly > 1150) return false;
    if (overOwl(x, y, 20)) return true;   // the owl answers its own tap
    const now = performance.now() / 1000;
    if (now - aspenAt < 1.2) return true;
    aspenAt = now;
    const asp = CREATURES.find((c) => c.kind === "aspen"); asp.el.classList.add("is-on"); later(() => asp.el.classList.remove("is-on"), 2500);
    const ref = layerOf.aspens.el.nextSibling;
    for (let i = 0; i < 9; i++) {
      const c = { kind: "leaf", src: `trev-world-bleaf-${1 + (i % 4)}.webp`, layer: "aspens", w: 34 + (i * 7) % 30, born: now + i * 0.06,
        dx: (i % 2 ? 1 : -1) * (30 + (i * 37) % 120), ph: i * 1.3 };
      c.pose = (t) => {
        const d = t - c.born; if (d < 0) return null;
        if (d > 7) { c.dead = true; return null; }
        return { x: lx + c.dx * Math.min(1, d) + 26 * Math.sin(d * 1.6 + c.ph), y: ly + 18 * d * d + 70 * d,
          rot: 40 * Math.sin(d * 1.1 + c.ph) + c.ph * 30, flip: Math.cos(d * 2.2 + c.ph), op: d > 6 ? 7 - d : 1 };
      };
      c.el = creatureEl(c); world.insertBefore(c.el, ref); CREATURES.push(c);
    }
    return true;
  }
  // a tapped sky: the world darkens, it rains (and the pool ripples), it clears into a rainbow
  let raining = false;
  function tapClouds(x, y) {
    if (phase !== "world" || raining || !landing.classList.contains("is-gone")) return;
    // the clouds are painted into the sky, so the whole sky above the ridge answers (below the header)
    const [, my] = toLayer(x, y, "mountains");
    if (y < 110 || my > RIDGE_Y - 40) return;
    raining = true;
    root.classList.add("raining");
    later(() => { root.classList.remove("raining"); root.classList.add("rainbow"); }, RAIN_MS);
    later(() => { root.classList.remove("rainbow"); raining = false; }, RAIN_MS + RAINBOW_MS);
  }

  function openWorld() {
    phase = "world"; worldAt = performance.now() / 1000;
    docEl.classList.add("tj-inWorld");   // (the film grain holds still over the moving world: index.css)
    if (awake.has("butterfly") && butterfly && cocoon) { butterfly.emerged = true; cocoon.gone = true; }
    if (climaxed && butterfly) butterfly.home = true;
    if (!climaxed && TOTEMS.every((t) => awake.has(t))) later(() => { if (bisonReady()) bisonMoment(); }, 2500);
    if (climaxed) { totemRow.classList.add("lion"); lionMode = true; root.classList.add("lion"); later(() => finale.prepare(), 8000); sound.preload(); }   // already awake (the finale loads once the world has settled)
    paintTotems();   // (the bison's pose and its half-lit totem, for a visit already under way)
    // (the texts card: see bubbleTick)
    for (const c of CLOUDS) c.gone = false;
    worldStage.style.visibility = "visible";
    if (!aboutEl.parentNode) {
      const spacer = document.createElement("div"); spacer.className = "tj-trackSpacer"; spacer.style.height = `${ABOUT_FADE_TO + 100}svh`;
      track.style.height = "auto"; track.append(spacer, aboutEl);
    }
    remeasure();
    scroller.classList.add("live");
    scroller.scrollTop = 0; scrollNow = 0;
    worldLayout(0);
  }
  const showLanding = () => landing.classList.add("show");

  // ======================================================================================
  // HERO + TRANSITION
  // ======================================================================================
  let hero = null;
  if (phase === "hero") hero = initHero();
  else { buildWorld(); openWorld(); showLanding(); later(beckon, 2400); }

  function initHero() {
    const heroEl = $(".tj-hero"), box = $(".tj-box"), plate = $("video.tj-plate"), plateStill = $(".tj-plateStill");
    const canvas = $(".tj-me"), meImg = $(".tj-meImg"), grade = $(".tj-grade");
    const trees = [...root.querySelectorAll(".tj-tree")];
    const enter = $(".tj-enter"), enterLayer = $(".tj-enterLayer");
    const meBox = $(".tj-meBox");
    let plateFit = { k: 1, ox: 0, oy: 0 };
    const heroSide = $(".tj-heroSide"), heroShade = $(".tj-heroShade"), heroMark = $(".tj-heroMark"), transShade = $(".tj-transShade");
    let readyAt = 0;
    const trans = $(".tj-trans"), keep = $(".tj-keep");
    const tv = $(".tj-tv");
    // HEVC (smaller) for phones; desktop browsers get H.264, which every one of them plays smoothly
    const phone = matchMedia("(pointer: coarse)").matches;
    const transUrl = A + (phone ? (tv.canPlayType('video/mp4; codecs="hvc1"') ? TRANS.hevc : TRANS.h264Phone) : TRANS.h264) + MV;
    let set = null, fit = { k: 1, ox: 0, oy: 0 }, gl = null, prog = null, nIdx = 0, uOff, uBreath;
    docEl.classList.add("tj-face-grain");
    off.push(() => { docEl.classList.remove("tj-face-grain"); docEl.style.removeProperty("--tj-face"); });
    let warm = false, blobUrl = null, fetchAbort = null, recovered = null, landingShown = false, playing = false, started = false;

    function initGL() {
      gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: true });
      if (!gl) return false;
      const vs = `attribute vec2 p; attribute vec2 uv; attribute vec2 w; uniform vec2 off; uniform float breath; uniform vec2 size;
        varying vec2 v; void main(){ vec2 q = p + off * w + vec2(0.0, -breath * w.y);
        gl_Position = vec4(q.x / size.x * 2.0 - 1.0, 1.0 - q.y / size.y * 2.0, 0.0, 1.0); v = uv; }`;
      const fs = `precision mediump float; varying vec2 v; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, v); }`;
      const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
      prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
      gl.linkProgram(prog);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { gl = null; return false; }
      gl.useProgram(prog);
      uOff = gl.getUniformLocation(prog, "off"); uBreath = gl.getUniformLocation(prog, "breath");
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      return true;
    }
    function buildMesh(img) {
      const c = set.cut, N = 48, CW = c.w + 2 * MARGIN, CH = c.h + MARGIN;
      canvas.width = CW; canvas.height = CH;
      Object.assign(canvas.style, { left: c.x - MARGIN + "px", top: c.y - MARGIN + "px", width: CW + "px", height: CH + "px" });
      gl.viewport(0, 0, CW, CH);
      gl.uniform2f(gl.getUniformLocation(prog, "size"), CW, CH);
      const data = [], idx = [];
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const u = i / N, v = j / N, fx = c.x + u * c.w, fy = c.y + v * c.h;
        data.push(MARGIN + u * c.w, MARGIN + v * c.h, u, v, 1, 1);         // every point moves together
      }
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
        const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1);
      }
      const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
      const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
      nIdx = idx.length;
      const at = (name, n, o) => { const l = gl.getAttribLocation(prog, name); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 24, o); };
      at("p", 2, 0); at("uv", 2, 8); at("w", 2, 16);
      const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]])
        gl.texParameteri(gl.TEXTURE_2D, p, v);
    }
    function drawMe(x, y, breath) {
      if (!gl) return;
      gl.uniform2f(uOff, x, y); gl.uniform1f(uBreath, breath);
      gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawElements(gl.TRIANGLES, nIdx, gl.UNSIGNED_SHORT, 0);
    }
    // the hero is the same height as the world's stage, so its first frame and the video's line up
    const heroW = () => heroEl.clientWidth || innerWidth, heroH = () => heroEl.clientHeight || innerHeight;
    function pick() {
      const next = heroW() / heroH() < 0.9 ? HERO_SETS.mobile : HERO_SETS.desktop;
      if (next === set) return;
      set = next;
      // Desktop is Soleil's: the phone plate (the transition's own first frame) fills the screen edge to
      // edge, and TREV (his desktop cutout) stands on his own on the right, in meBox; so Click to enter
      // hands straight to the video, same picture, same framing
      const P = HERO_SETS.mobile, desk = set === HERO_SETS.desktop;
      box.classList.remove("ready");
      box.style.width = P.w + "px"; box.style.height = P.h + "px";
      Object.assign(plate.style, { width: P.w + "px", height: P.h + "px" });
      plateStill.src = A + P.poster + MV; plate.src = A + P.video + MV; showWhenPlaying(plate);
      Object.assign(plateStill.style, { width: P.w + "px", height: P.h + "px" });
      // the two trees (cut from the phone plate): the middle plane, between the still sky and TREV (phones)
      trees.forEach((tr) => { tr.hidden = desk; Object.assign(tr.style, { width: P.w + "px", height: P.h + "px" }); });
      $(".tj-heroPatch").hidden = false;   // (the phone plate's patch)
      const meHome = desk ? meBox : box;
      if (canvas.parentNode !== meHome) { meHome.appendChild(canvas); meHome.appendChild(meImg); }
      meBox.style.width = set.w + "px"; meBox.style.height = set.h + "px";

      plate.play().then(() => afterFirstFrame(plate, () => later(warmUp, WARM_DELAY_MS))).catch(() => {});  // Low Power Mode: the poster stays
      let loaded = 0; const done = () => { if (++loaded === 2) { box.classList.add("ready"); readyAt = readyAt || performance.now(); } };
      const p = new Image(); p.onload = done; p.onerror = done; p.src = A + P.poster;
      const img = new Image();
      img.onload = () => {
        // (the plain image is placed in both cases: it's what fades out at the tap, see swapMeToImg)
        meImg.src = img.src;
        Object.assign(meImg.style, { left: set.cut.x + "px", top: set.cut.y + "px", width: set.cut.w + "px", height: set.cut.h + "px" });
        if (gl || initGL()) { buildMesh(img); canvas.hidden = false; meImg.hidden = true; }
        else { canvas.hidden = true; meImg.hidden = false; }
        done();
      };
      img.src = A + set.cut.src + MV;
    }
    function layout() {
      pick();
      // framed in the visible screen (above Safari's bottom toolbar), so TREV is never cut off by it
      const W = heroW(), H = Math.min(heroH(), Hs()), k = Math.max(W / set.w, H / set.h);
      // (framed in the visible screen, so he's never cut off by the bottom toolbar; under the toolbar, where
      // the page shows through it, a soft blurred continuation of the same photo: .tj-hero::before)
      heroEl.style.setProperty("--tj-heroFill", `url(${A}${HERO_SETS.mobile.poster})`);
      const desk = set === HERO_SETS.desktop;
      fit = { k,
        // (desktop: TREV to the right, DESK_HEAD_X across; the left, where the photo runs out, is the wordmark's)
        ox: desk ? Math.min(W * DESK_HEAD_X - set.headX * k, W * 0.45) : Math.min(0, Math.max(W - set.w * k, W / 2 - set.fx * set.w * k)),
        oy: Math.min(0, H - set.h * k) };   // the portrait sits on the bottom of the screen, never cut off by it (any crop comes off the sky)
      root.classList.toggle("tj-deskHero", desk);
      // a soft dark on the left that holds the T (the same dark lies under the transition, then lifts)
      const shadeW = Math.max(0, fit.ox + set.w * k * 0.26);
      heroShade.style.width = transShade.style.width = (desk ? shadeW : 0).toFixed(0) + "px";
      heroSide.style.backgroundImage = "";
      if (desk) {   // the phone plate, edge to edge (its own scale), TREV in meBox at his
        const P = HERO_SETS.mobile, pk = Math.max(W / P.w, H / P.h);
        plateFit = { k: pk, ox: (W - P.w * pk) / 2, oy: Math.min(0, Math.max(H - P.h * pk, H / 2 - DESK_PLATE_FY * P.h * pk)) };
        box.style.transform = `translate(${plateFit.ox}px, ${plateFit.oy}px) scale(${pk})`;
        meBox.style.transform = `translate(${fit.ox}px, ${fit.oy}px) scale(${k})`;
      } else {
        plateFit = fit;
        box.style.transform = `translate(${fit.ox}px, ${fit.oy}px) scale(${k})`;
      }
      // (?mandala=behind: the mandala inside the photo, behind the two tree cutouts; placed in the photo's own
      // pixels so it sits exactly where it does in front)
      const mf = MANDALA_BEHIND && heroEl.querySelector(".tj-flower");
      if (mf && desk) {   // desktop: the mandala in the top-left corner, over the dark, clear of his head
        if (mf.parentNode !== heroEl) heroEl.insertBefore(mf, heroMark.nextSibling);
        const topF = matchMedia("(hover: hover) and (pointer: fine)").matches ? 0.10 : 0.14;
        Object.assign(mf.style, { left: "0px", top: (H * topF).toFixed(1) + "px", width: (0.55 * Math.max(W, H)).toFixed(1) + "px" });
      } else if (mf) {
        if (mf.parentNode !== box) box.insertBefore(mf, box.querySelector(".tj-tree"));
        const topF = matchMedia("(hover: hover) and (pointer: fine)").matches ? 0.10 : 0.14;
        Object.assign(mf.style, { left: ((W - fit.ox) / k).toFixed(1) + "px", top: ((H * topF - fit.oy) / k).toFixed(1) + "px",
          width: (0.55 * Math.max(W, H) / k).toFixed(1) + "px" });
      }
      // where his face is on screen: the film grain is at half strength there (FilmGrain.jsx)
      const [fx, fy, rx, ry] = set.face;
      docEl.style.setProperty("--tj-face", `${(rx * k).toFixed(0)}px ${(ry * k).toFixed(0)}px at ${(fit.ox + fx * k).toFixed(0)}px ${(fit.oy + fy * k).toFixed(0)}px`);
      const nameR = $(".tj-name").getBoundingClientRect();
      const headTop = fit.oy + set.cut.y * k, mid = (nameR.bottom + headTop) / 2;
      const hx = fit.ox + set.headX * k, half = enter.offsetWidth / 2;
      // between the name and his head; a screen too short for that (a phone on its side): low, over him
      const roomy = headTop - nameR.bottom > 70;
      if (desk) {   // his golden T and sun, large, centred in the space left of him; Click to enter under it
        const cx = Math.max(W * 0.24, Math.min(W * 0.3, (fit.ox + set.cut.x * k) / 2 + W * 0.04));
        const mh = Math.min(H * 0.5, W * 0.4 / 0.762, 560), mw = mh * 0.762, my = H * 0.42 - mh / 2;
        Object.assign(heroMark.style, { left: (cx - mw / 2).toFixed(1) + "px", top: my.toFixed(1) + "px", width: mw.toFixed(1) + "px" });
        enter.style.left = cx.toFixed(1) + "px"; enter.style.top = (my + mh + Math.max(44, H * 0.075)).toFixed(1) + "px";
      } else {
      enter.style.left = (roomy ? Math.min(W - 16 - half, Math.max(16 + half, hx)) : W / 2).toFixed(1) + "px";
      enter.style.top = (roomy ? mid : H - Math.max(56, H * 0.13)).toFixed(1) + "px";
      }
      if (phase === "trans") placeVideo(recovered || tv);
    }

    // Once the hero is up: download the transition whole into memory and load it (load only, never
    // play-and-pause it to warm it up: that froze it partway on iPhone), and start loading the world
    // (mounted underneath, not painted). If they tap before the download is done it plays from the network.
    function warmUp() {
      if (warm) return; warm = true;
      buildWorld();
      const loadIt = () => { tv.preload = "auto"; tv.load(); };
      fetchAbort = typeof AbortController !== "undefined" ? new AbortController() : null;
      fetching = true;
      fetch(transUrl, fetchAbort ? { signal: fetchAbort.signal } : undefined)
        .then((r) => (r.ok ? r.blob() : Promise.reject()))
        .then((b) => { if (phase !== "hero" || started) return; blobUrl = URL.createObjectURL(b); tv.src = blobUrl; loadIt(); inMemory = true; })
        .catch(() => { if (phase === "hero" && !started && !tv.src) { tv.src = transUrl; loadIt(); } })
        .finally(() => { fetching = false; sound.preload(); });   // then the song (the transition gets the line first)
    }
    later(warmUp, WARM_FALLBACK_MS);
    off.push(() => { if (fetchAbort) fetchAbort.abort(); if (blobUrl) URL.revokeObjectURL(blobUrl); });

    // input: mouse on desktop; on phones the shared tilt (asked for at the speaker or at Enter);
    // a slow drift underneath both
    let inX = 0, inY = 0;
    on(window, "pointermove", (e) => { if (e.pointerType === "mouse") { inX = e.clientX / innerWidth * 2 - 1; inY = e.clientY / innerHeight * 2 - 1; } });

    let px = 0, py = 0, vx = 0, vy = 0, t0 = null, last = 0, leaving = false; let meScale = "", treeT = "";
    // A second, gentler layer on the same tilt (or the mouse): "Tap to Enter", the logo, the menu and the
    // speaker float a little with it, in front; the Flower of Life drifts the other way, behind; the
    // background loop stays still. The CSS translate property, so it never fights their transforms.
    // With the tilt (or the mouse) only the scene moves: TREV's portrait (heroFrame) and, a little, the two tree
    // cutouts in front of the sky; the words, the header and the mandala stay put
    let lx = 0, ly = 0;
    const setTr = (el, v) => { if (el._tr !== v) { el._tr = v; el.style.translate = v; } };
    function layer(dt) {
      const ix = tilt.live ? tilt.x : inX, iy = tilt.live ? tilt.y : inY, m = still ? 0 : 1;
      lx += (ix - lx) * Math.min(1, dt * 4); ly += (iy - ly) * Math.min(1, dt * 4);
      const k = fit.k || 1;   // (the trees are in the scaled photo: their drift in its pixels)
      const v = `${(lx * TREE_TILT_PX[0] * m / k).toFixed(1)}px ${(ly * TREE_TILT_PX[1] * m / k).toFixed(1)}px`;
      trees.forEach((el) => setTr(el, v));
    }
    const unlayer = () => trees.forEach((el) => setTr(el, ""));
    off.push(unlayer);
    function heroFrame(now) {
      if (t0 === null) { t0 = now; last = now; }
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = (now - t0) / 1000;
      if (!leaving) layer(dt);
      // One movement, in depth: he comes toward you on a diagonal (growing, rising off the bottom edge
      // he sinks below when back) to one side, eases back to centre, then comes forward to the other side.
      // On a phone with motion, or a mouse, you lead it: the side you tilt or point to, nearer the further.
      if (tilt.live) { inX = tilt.x; inY = tilt.y; }
      // the drift: 10s toward you and to the left and back, a 5s pause, then the same exactly mirrored to
      // the right, a 5s pause (30s in all); one eased curve, so both sides take the same time
      const ph = t % (2 * (ME_MOVE_S + ME_PAUSE_S)), half = ME_MOVE_S + ME_PAUSE_S;
      const inMove = (ph % half) < ME_MOVE_S, u = (ph % half) / ME_MOVE_S;
      const autoNear = inMove ? (1 - Math.cos(2 * Math.PI * u)) / 2 : 0, autoSide = (ph < half ? -1 : 1) * autoNear;
      const led = tilt.live || inX !== 0 || inY !== 0, w = led ? 0.45 : 1;   // led: the drift carries on beneath, smaller
      const aSide = Math.max(-1, Math.min(1, autoSide * w + (led ? inX : 0)));
      const aNear = Math.max(0, Math.min(1, autoNear * w + (led ? Math.abs(inX) * 0.85 + Math.max(0, -inY) * 0.4 : 0)));
      vx += ((aSide - px) * 26 - vx * 8.5) * dt; vy += ((aNear - py) * 26 - vy * 8.5) * dt;
      px += vx * dt; py += vy * dt;
      const m = still ? 0 : 1, k = fit.k, near = Math.max(0, Math.min(1, py));
      if (readyAt && now - readyAt > (still ? 0 : ENTER_AFTER_MS) && !leaving) enter.classList.add("show");
      // never lifts off the bottom edge: back, he sinks a little below it; forward, he rises and grows
      // (about his bottom edge). One rigid photo: his face never warps
      meAt = [px * ME_PX * ME_SIDE * m / k, (1 - near) * ME_PX * 0.585 * m / k];
      drawMe(meAt[0], meAt[1], 0);
      const sc = (1 + ME_SCALE * near * m).toFixed(4);
      if (sc !== meScale) { meScale = sc; (gl ? canvas : meImg).style.transform = `scale(${sc})`; }
      // the trees: they only grow (no sliding), each from its own edge of the frame, in step with him and
      // by less: the sky still, the trees a little, TREV the most
      const tt = `scale(${(1 + TREE_SCALE * near * m).toFixed(4)})`;   // in step with him: as he comes in, they grow too
      if (tt !== treeT) { treeT = tt; trees.forEach((tr) => { tr.style.transform = tt; }); }
    }

    // ---------- the transition ----------
    // its first frame is the hero plate exactly (same crop), its last frame the world's landing
    function placeVideo(v) {
      const wf = worldFit(), W = wf.W, H = wf.H, H0 = Math.min(H, Hs());
      const u = v.duration ? clamp01(v.currentTime / v.duration) : 0;
      v.style.width = TRANS.w + "px"; v.style.height = TRANS.h + "px";
      if (set === HERO_SETS.mobile) {               // full screen, gliding from the hero's crop to the world's
        const k = Math.max(W / TRANS.w, H0 / TRANS.h);
        const hx = Math.min(0, Math.max(W - TRANS.w * k, W / 2 - set.fx * TRANS.w * k));
        const hy = Math.min(0, Math.max(H0 - TRANS.h * k, H0 / 2 - set.fy * TRANS.h * k));
        const kw = wf.k * CANVAS.w / TRANS.w, e = smooth(u);
        v.style.transform = `translate(${(hx + (wf.ox - hx) * e).toFixed(1)}px, ${(hy + (wf.oy - hy) * e).toFixed(1)}px) scale(${(k + (kw - k) * e).toFixed(5)})`;
      } else {
        // Desktop (Soleil's): the video starts exactly on the plate's framing (it is the same picture),
        // edge to edge, and pans down to the world's framing as it plays: the same scale throughout, no
        // column, no blur; the dark behind the T lifts as it goes
        const S = plateFit, Wd = { k: wf.k * CANVAS.w / TRANS.w, x: wf.ox, y: wf.oy }, e = smooth(u);
        v.style.transform = `translate(${(S.ox + (Wd.x - S.ox) * e).toFixed(1)}px, ${(S.oy + (Wd.y - S.oy) * e).toFixed(1)}px) scale(${(S.k + (Wd.k - S.k) * e).toFixed(5)})`;
        const g = smooth((v.currentTime || 0) / DESK_SNAP_FADE_S);
        transShade.style.opacity = (1 - g).toFixed(3);
      }
    }
    let failsafe = 0, stallIv = 0, freezeIv = 0, snap = null;
    function stopWatch() { clearTimeout(failsafe); clearInterval(stallIv); clearInterval(freezeIv); }
    off.push(stopWatch);
    function beginLanding(v) {                        // from LANDING_AT: veil the video exactly like the world's landing, raise the copy
      if (landingShown) return; landingShown = true;
      v.style.transition = "filter 2s ease";
      v.style.filter = "blur(6px) brightness(0.5)";
      showLanding();
    }
    function enterWorld() {
      if (phase === "world") return;
      stopWatch();
      const v = recovered || tv;
      if (!landingShown) beginLanding(v);
      openWorld();
      later(beckon, 400);                                // the landing is fully in at the video's end
      keep.hidden = true;
      heroEl.hidden = true; enterLayer.hidden = true; plate.pause();
      // the video holds its last frame (= the veiled landing) until the layers are in, then fades out
      let faded = false;
      const fade = () => { if (faded) return; faded = true;
        v.style.transition = "opacity .9s ease, filter 1.2s ease"; v.style.filter = "blur(6px) brightness(0.5)"; trans.style.opacity = "0";
        later(() => { trans.hidden = true; try { v.pause(); } catch (e) { /* gone */ } }, 1000); };
      // ...and only once every layer is decoded and the (now visible) world has actually been painted
      // underneath it a couple of frames: fading over a world that's still being drawn showed a quick
      // black flash (the whole stage, or a single layer)
      const whenPainted = () => {
        const decodes = [...world.querySelectorAll("img")].map((i) => (i.decode ? i.decode().catch(() => {}) : null));
        Promise.all(decodes).then(() => requestAnimationFrame(() => requestAnimationFrame(() => later(fade, 60))));
      };
      const waitLayers = () => (layersReady ? whenPainted() : later(waitLayers, 120));
      later(fade, 6000); waitLayers();
    }
    function fallbackToWorld() {                      // the video can't play: cross-fade straight into the world
      if (phase === "world") return;
      stopWatch(); buildWorld(); openWorld(); showLanding(); landingShown = true; later(beckon, 2400);
      docEl.classList.remove("tj-face-grain");
      heroEl.classList.add("out"); enterLayer.hidden = true; trans.hidden = true;
      later(() => { heroEl.hidden = true; plate.pause(); }, 800);
    }
    function wire(v) {
      on(v, "timeupdate", () => { if (v.currentTime >= LANDING_AT) beginLanding(v); });
      on(v, "ended", enterWorld);
    }
    // Keeps it moving: resume if paused, re-seek once if the clock sticks, then give up and go on.
    function watchStall() {
      let lastT = -1, lastMove = performance.now(), kicks = 0;
      stallIv = setInterval(() => {
        const v = recovered || tv;
        if (v.ended) return clearInterval(stallIv);
        const now = performance.now();
        if (v.paused) v.play().catch(() => {});
        if (v.currentTime !== lastT) { lastT = v.currentTime; lastMove = now; }
        if (now - lastMove < STALL_MS) return;
        if (kicks++ < 1) { lastMove = now; try { v.currentTime += 0.001; } catch (e) { /* ignore */ } v.play().catch(() => {}); }
        else enterWorld();
      }, 250);
    }
    // iPhone can keep the clock running while the picture stops: compare a 24x24 sample every 300ms;
    // frozen for 0.6s -> a fresh player over it from the same spot; frozen again -> on to the world.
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
    function recover(v) {
      const t = v.currentTime;
      const nv = document.createElement("video");
      nv.muted = true; nv.playsInline = true; nv.setAttribute("playsinline", ""); nv.preload = "auto";
      nv.className = v.className; nv.style.cssText = v.style.cssText; nv.style.opacity = "0"; nv.src = v.src;
      nv.addEventListener("loadedmetadata", () => { try { nv.currentTime = t; } catch (e) { /* ignore */ } nv.play().catch(enterWorld); }, { once: true });
      nv.addEventListener("playing", () => afterFirstFrame(nv, () => { nv.style.opacity = "1"; v.pause(); v.style.visibility = "hidden"; }), { once: true });
      wire(nv);
      v.parentNode.insertBefore(nv, v.nextSibling);
      recovered = nv;
      clearTimeout(failsafe); failsafe = setTimeout(enterWorld, FAILSAFE_MS);
    }
    function playTransition() {
      started = true;
      if (!tv.src) { tv.src = transUrl; tv.preload = "auto"; }
      placeVideo(tv);
      $(".tj-transSide").style.display = "none";   // (the video fills the screen on every device)
      on(tv, "playing", () => afterFirstFrame(tv, () => {
        if (playing) return; playing = true;
        phase = "trans"; keep.hidden = false;
        if (!fadeFrom) fadeFrom = performance.now();   // from the network: TREV fades once it's actually playing
        // the plate lifts off the identical first frame; TREV's real photo stays over the playing
        // video, fading (see fadeMe) — the artist is never in the AI video itself
        heroEl.classList.add("thru");
        plate.pause(); watchStall(); watchFreeze();
      }), { once: true });
      const begin = () => tv.play().catch(() => {
        if (!tv.src.startsWith("blob:")) return fallbackToWorld();
        tv.src = transUrl; tv.play().catch(fallbackToWorld);                 // in-memory copy won't play: the network copy, once
      });
      try { tv.currentTime = 0; } catch (e) { /* not loaded yet */ }
      begin();
      failsafe = setTimeout(() => { if (!playing) fallbackToWorld(); else enterWorld(); }, FAILSAFE_MS);
    }
    // The tap: the song starts (inside the tap, so phones allow it) and, when the transition is in
    // memory, it plays at once with TREV fading over it. On a slow connection it isn't yet: TREV and
    // the portal stay up and "Tap to enter" breathes while the one download finishes (never a second,
    // competing one) for up to ENTER_WAIT_MS; then it plays from the network (the stall watchdog and failsafe still cover a dead connection). If the
    // download failed outright, it plays from the network and TREV fades once a frame is on screen.
    let inMemory = false, fetching = false;
    function onEnter() {
      if (leaving) return; leaving = true;
      swapMeToImg();   // (the photo in the canvas's place: it holds still and fades smoothly from here)
      unlayer();   // (the journey starts: the floating layer settles back)
      window.scrollTo(0, 0); docEl.classList.remove("tj-heroPhase"); lockPage(); remeasure();   // (the fixed layers fixed again, the page locked)
      sound.enter(); haptic(15);
      if (!warm) warmUp();
      const go = (fadeNow) => {
        enter.classList.remove("waiting"); enter.classList.add("leave"); grade.style.opacity = 0; heroMark.classList.add("leave");
        if (fadeNow) fadeFrom = performance.now();
        playTransition();
      };
      if (inMemory) return go(true);
      enter.classList.add("waiting");
      const t0 = performance.now();
      const check = () => {
        if (inMemory) return go(true);
        if (!fetching) return go(false);                            // the download failed: from the network
        if (performance.now() - t0 > ENTER_WAIT_MS) return go(false);   // play it from the network (TREV fades once it's up)
        later(check, 100);
      };
      check();
    }
    wire(tv);
    on(enterLayer, "click", onEnter);   // anywhere on the hero, not just the words
    on(tv, "error", () => { if (phase !== "world" && !playing) fallbackToWorld(); });
    on(window, "resize", layout);
    // the hero's own size, whenever it really changes (as the page settles on loading, and after the
    // phone is turned: iPhone reports the new size a moment after the turn)
    if (typeof ResizeObserver !== "undefined") { const ro = new ResizeObserver(() => layout()); ro.observe(heroEl); off.push(() => ro.disconnect()); }
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (phase === "hero") layout(); });
    layout();
    // TREV fades out over FADE_ME_MS from the moment the video starts, set frame by frame (a CSS
    // transition on the WebGL canvas didn't show on iPhone: it held, then cut)
    // Now: at the tap the WebGL canvas gives way to the plain photo, placed exactly where the canvas drew him
    // (one rigid picture: the same offset and scale), and the photo fades by a CSS transition, which the phone
    // runs on its own, smoothly, even while the page is busy starting the video (in Low Power Mode, fading
    // frame by frame from the page stalled, then dropped in steps)
    let fadeFrom = 0, faded = false, fadeStarted = false, meAt = [0, 0];
    function swapMeToImg() {
      if (!gl || canvas.hidden) return;   // (no WebGL: the photo is already what's showing)
      meImg.style.transform = `scale(${meScale || 1}) translate(${meAt[0].toFixed(2)}px, ${meAt[1].toFixed(2)}px)`;
      meImg.style.opacity = "1"; meImg.hidden = false; canvas.hidden = true;
    }
    function fadeMe(now) {
      if (!fadeFrom || faded) return;
      if (!fadeStarted) {
        fadeStarted = true; swapMeToImg();
        void meImg.offsetWidth;   // (its starting opacity applied first, so the transition runs)
        meImg.style.transition = `opacity ${FADE_ME_MS}ms ease-out`; meImg.style.opacity = "0";
        later(() => docEl.classList.remove("tj-face-grain"), FADE_ME_MS / 2);
      }
      if (now - fadeFrom >= FADE_ME_MS + 80 && playing) { faded = true; heroEl.hidden = true; }
    }
    return {
      frame(now) {
        fadeMe(now);
        if (phase === "hero") heroFrame(now);
        else if (phase === "trans") {
          const vv = recovered || tv;
          if (vv.duration) setVignette(1 - (1 - VIG_LANDED) * clamp01(vv.currentTime / vv.duration));
          const v = recovered || tv;
          placeVideo(v);
          if (v.currentTime >= LANDING_AT) beginLanding(v);   // checked every frame, so it starts right on 6.0s
        }
      },
    };
  }

  // ======================================================================================
  // one loop drives everything
  // ======================================================================================
  let target = 0, cur = 0, lastT = performance.now(), beatSm = 0, beatShown = -1, mouseX = 0, mouseY = 0;
  // About opens straight on the first chapter of the story (the world is still there above it)
  if (start === "world") { scroller.scrollTop = STORY_START_SVH / 100 * Hs(); scrollNow = scroller.scrollTop; target = cur = Math.max(0, scroller.scrollTop / Math.max(1, Hs()) * 100); }
  if (matchMedia("(hover: hover) and (pointer: fine)").matches) {
    // and a faint trail of gold dust follows the pointer, now and then a Flower of Life drifting off
    // it, and a click sends one thin gold ripple out (desktop's answer to Burnell's water cursor)
    const dust = $(".tj-dust");
    const bloom = `<svg viewBox="-30 -30 60 60"><g fill="none" stroke="#f3d48e" stroke-width=".8">`
      + [[0, 0], ...Array.from({ length: 6 }, (_, i) => [10 * Math.cos(i * Math.PI / 3), 10 * Math.sin(i * Math.PI / 3)])]
        .map(([x, y]) => `<circle r="10" cx="${x.toFixed(2)}" cy="${y.toFixed(2)}"/>`).join("") + `<circle r="20"/></g></svg>`;
    let dustAt = 0, dustN = 0;
    const spawn = (cls, x, y, html) => {
      const d = document.createElement(cls === "bloom" ? "b" : "i");
      if (cls !== "dust") d.className = cls;
      d.style.left = x + "px"; d.style.top = y + "px";
      d.style.setProperty("--dx", `${(Math.random() * 24 - 12).toFixed(0)}px`);
      if (html) d.innerHTML = html;
      d.addEventListener("animationend", () => d.remove(), { once: true });
      dust.appendChild(d);
    };
    on(window, "mousemove", (e) => {
      mouseX = e.clientX / innerWidth * 2 - 1; mouseY = e.clientY / innerHeight * 2 - 1;
      const now = performance.now();
      if (still || now - dustAt < 70 || dust.childElementCount > 16) return;
      dustAt = now;
      spawn("dust", e.clientX, e.clientY);
      if (++dustN % 14 === 0) spawn("bloom", e.clientX, e.clientY, bloom);
    }, { passive: true });
    on(window, "pointerdown", (e) => { if (!still && e.pointerType === "mouse") spawn("ring", e.clientX, e.clientY); }, { passive: true });
  }

  // Burnell's scroll guide: a thin line along the bottom fills as you go, a glowing drop riding its
  // edge; stop partway and "My Story" (in the world) or "Keep scrolling" (in the story) rises above it
  const prog = $(".tj-progress"), progFill = $(".tj-progressFill"), progDrop = $(".tj-progressDrop"), progHint = $(".tj-progressHint");
  const progHintLabel = progHint.querySelector("span");
  let progShown = -1, idleT = 0;
  const readLine = $(".tj-readLine"), readFill = readLine.querySelector("i"); let readOn = false, readShown = -1;
  const readPhone = typeof matchMedia !== "undefined" && matchMedia("(hover: none), (pointer: coarse)").matches;
  // just before the world settles (the end of the descent, until the story comes up), "My Story" and its
  // arrow rise on their own and breathe, so nobody thinks the world is the end
  let hintNear = false;
  // "Receive high-vibe texts": a small card, bottom left, in the world only. It rises BUBBLE_AFTER_MS after the
  // bottom of the world is reached, stays BUBBLE_SHOW_MS (longer while the pointer is on it), then fades; it
  // fades at once if they scroll on into the story. Once a visit. (The story ends on its own sign-up.)
  let bottomAt = 0, bubbleAt = 0, bubbleDone = false, bubbleHover = false;
  on(bubble, "pointerenter", () => { bubbleHover = true; }); on(bubble, "pointerleave", () => { bubbleHover = false; bubbleAt = performance.now() - BUBBLE_SHOW_MS + 2500; });
  function bubbleTick() {
    if (bubbleClosed || bubbleDone) return;
    const now = performance.now(), inStory = cur > ABOUT_FADE_FROM;
    if (!bottomAt && cur / DESCENT_SVH >= 0.97) bottomAt = now;
    if (!bubbleAt) {
      if (bottomAt && now - bottomAt > BUBBLE_AFTER_MS && !inStory) { bubbleAt = now; bubble.classList.add("show"); }
      return;
    }
    if (inStory || (!bubbleHover && now - bubbleAt > BUBBLE_SHOW_MS)) { bubble.classList.remove("show"); bubbleDone = true; }
  }
  function storyHint() {
    const near = phase === "world" && cur / DESCENT_SVH > STORY_HINT_AT && cur < ABOUT_FADE_FROM + 20;
    if (near === hintNear) return;
    hintNear = near;
    if (near) { progHintLabel.textContent = "My Story"; progHint.classList.add("show", "call"); clearTimeout(idleT); }
    else progHint.classList.remove("show", "call");
  }
  on(scroller, "scroll", () => {
    if (hintNear) return;
    if (progHint.classList.contains("show")) progHint.classList.remove("show"); clearTimeout(idleT);
    ensure(); const max = sizes.scrollMax, p = max > 0 ? scrollNow / max : 0;
    if (p > 0.02 && p < 0.97) idleT = later(() => {
      // in the world it names what's below; inside the story, between chapters, it just says to go on
      if (scrolled() >= ABOUT_FADE_FROM) return;   // (the story is a page you read: no cue over its words)
      const label = "My Story";
      if (progHintLabel.textContent !== label) progHintLabel.textContent = label;
      progHint.classList.add("show");
    }, PROGRESS_IDLE_MS);
  }, { passive: true });
  function progress() {
    ensure(); const max = sizes.scrollMax;
    const p = max > 0 ? clamp01(scrollNow / max) : 0;
    if (Math.abs(p - progShown) < 0.0005) return;
    progShown = p;
    progFill.style.transform = `scaleX(${p.toFixed(4)})`;
    // phones: inside the story, a thin golden line down its left edge fills as you read (the sun rising)
    // (phones only, and only written inside the story, when it has moved: never a write per frame in the world)
    if (readPhone) {
      const pct = scrolled(), inStory = pct > ABOUT_FADE_FROM + 12;
      if (inStory !== readOn) { readOn = inStory; readLine.classList.toggle("on", inStory); }
      if (inStory) {
        const maxPct = max / Math.max(1, Hs()) * 100, sp = clamp01((pct - ABOUT_FADE_FROM - 12) / Math.max(1, maxPct - ABOUT_FADE_FROM - 12));
        if (Math.abs(sp - readShown) > 0.002) { readShown = sp; readFill.style.transform = `scaleY(${sp.toFixed(3)})`; }
      }
    }
    progDrop.style.transform = `translate3d(${(p * sizes.progW).toFixed(1)}px, 0, 0)`;
  }
  const scrolled = () => Math.max(0, scrollNow / Math.max(1, Hs()) * 100);
  // Safari (iOS 26) paints the strip behind the status bar, and around its floating toolbar, in the
  // page's own colour: keep that the colour of the scene's top edge (the hero's sky, then the world's
  // sky as it rises), never black. (theme-color too, for older Safari)
  const TOP_TINTS = [[0, [41, 36, 43]], [0.21, [66, 65, 82]], [0.42, [85, 80, 104]], [0.76, [60, 71, 113]], [1, [57, 74, 116]]];
  const HERO_TINT = [0, 0, 0];   // (deep black: the hero's top fades into it)
  let tintShown = "", themeMeta = document.querySelector('meta[name="theme-color"]');
  function topTint() {
    let c = HERO_TINT;
    if (phase === "world") {
      const p = Math.min(1, cur / DESCENT_SVH); let i = 0;
      while (i < TOP_TINTS.length - 2 && TOP_TINTS[i + 1][0] <= p) i++;
      const [p0, a] = TOP_TINTS[i], [p1, b] = TOP_TINTS[i + 1], f = Math.max(0, Math.min(1, (p - p0) / (p1 - p0)));
      c = a.map((v, j) => Math.round((v + (b[j] - v) * f) / 6) * 6);   // (in steps: a handful of changes over the descent, not one every frame)
    }
    const v = `rgb(${c.join(",")})`;
    if (v === tintShown) return; tintShown = v;
    // (set on the two layers that use it, never on <html>: a variable there is inherited by the whole page, so
    // changing it restyled every element; the page's own colour is only for Safari's strips)
    worldStage.style.setProperty("--tj-top", v); const hr = root.querySelector(".tj-hero"); if (hr) hr.style.setProperty("--tj-top", v);
    document.body.style.backgroundColor = v; docEl.style.backgroundColor = v;
    if (themeMeta) themeMeta.setAttribute("content", v);
  }
  off.push(() => { document.body.style.backgroundColor = ""; docEl.style.backgroundColor = ""; if (themeMeta) themeMeta.setAttribute("content", "#0b0c0f"); });
  // the scroll position, read once at the very start of each frame, before anything is written (read later,
  // after styles have changed, it makes the phone lay the page out again first)
  function loop(now) {
    raf = requestAnimationFrame(loop);
    scrollNow = scroller.scrollTop;
    topTint();
    if (cardUp) { lastT = now; return; }   // the world rests under the card
    if (hero) hero.frame(now);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    // the tilt, eased so it glides (Burnell's)
    // on a computer the mouse leans the world instead (Burnell's desktop), easing in over the first
    // part of the descent so nothing shifts at the hand-off from the video
    const mlean = tilt.live ? 1 : MOUSE_LEAN * smooth(cur / DESCENT_SVH / 0.12);
    const still0 = frozen || (alignT && cur / DESCENT_SVH > 0.92);   // (the lion's moment, and while he waits: the video's frame has no lean)
    const aimX = still0 ? 0 : tilt.live ? tilt.x : mouseX * mlean, aimY = still0 ? 0 : tilt.live ? tilt.y : mouseY * mlean;
    const te = frozen ? 0.3 : alignT ? 0.03 : TILT_EASE;   // (to centre: at once at his tap; slowly while he waits)   // (the lion's moment: the tilt settles to centre quickly, as the video's frame has none)
    tx += (aimX - tx) * te; ty += (aimY - ty) * te;
    // The bass, from the drop on: only the emblem answers it (its glow, and a touch of lift).
    // Opacity and transform only, on one small layer.
    beatSm = Math.max(sound.beat(), beatSm * Math.exp(-dt * 7));
    if (Math.abs(beatSm - beatShown) > 0.004) {
      beatShown = beatSm < 0.005 ? 0 : beatSm;
      swordBeat.style.opacity = (0.75 * beatShown).toFixed(3);
    }
    // the sword leans with the tilt like the world, a little less, and lifts a touch on each hit
    if (landing.classList.contains("show") && !landing.classList.contains("is-gone"))
      swordTilt.style.transform = still ? `scale(${(1 + 0.025 * beatShown).toFixed(4)})`
        : `rotateY(${(tx * 27 * SWORD_TILT).toFixed(2)}deg) rotateX(${(ty * -20 * SWORD_TILT).toFixed(2)}deg) scale(${(1 + 0.025 * beatShown).toFixed(4)})`;
    if (phase !== "world" || !worldBuilt) return;
    if (!prog.classList.contains("on")) prog.classList.add("on");
    { const pd = cur / DESCENT_SVH, on = totemRow.classList.contains("show");   // (from 85% of the way down; away again above 80%)
      if (!on && pd >= TOTEMS_FROM) totemRow.classList.add("show"); else if (on && pd < TOTEMS_FROM - 0.05) totemRow.classList.remove("show"); }
    progress(); storyHint(); bubbleTick();
    const inStory = cur > ABOUT_FADE_FROM + 10;
    if (inStory !== totemRow.classList.contains("away")) totemRow.classList.toggle("away", inStory);   // the lion (and totems) fade out over the story
    target = scrolled();
    cur += (target - cur) * (1 - Math.exp(-dt * SCROLL_EASE));
    if (Math.abs(target - cur) < 0.03) cur = target;
    if (!worldResting) worldLayout(Math.min(1, cur / DESCENT_SVH));   // (resting behind the story: nothing to lay out)
    aboutLayout();
  }
  raf = requestAnimationFrame(loop);
  on(window, "resize", () => { if (phase === "world") worldLayout(Math.min(1, cur / DESCENT_SVH)); });
  // a turned phone: iPhone's sizes settle a moment after the turn, so everything lays out again then
  on(window, "orientationchange", () => { [150, 450, 1000].forEach((ms) => later(() => window.dispatchEvent(new Event("resize")), ms)); });

  off.push(() => docEl.classList.remove("tj-finale-on"));
  return () => {
    cancelAnimationFrame(raf);
    timers.forEach(clearTimeout);
    off.forEach((f) => f());
    root.querySelectorAll("video").forEach((v) => { try { v.pause(); v.removeAttribute("src"); v.load(); } catch (e) { /* gone */ } });
    root.innerHTML = "";
    root.classList.remove("tj");
  };
}
