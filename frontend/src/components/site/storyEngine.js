// TREV's About page: his story on its own page (in the menu), no longer at the bottom of the world.
// Burnell's way: one page at a time over a still, softened painting of the world. Each page fades in as it
// comes to the middle of its stretch of scrolling and out as the next comes; a photo stays while its chapter's
// pages turn. The page scrolls normally (the window); opacity and transform only, written on change.
// mountStory(root) builds it inside `root` and returns a cleanup.
import { sound } from "@/utils/sound";
import { LAYLO_URL } from "@/data/site";

const A = "/journey/";
const PAGE_CHARS = 250;   // a chapter longer than this goes on over a second page (the photo stays): every page fits a phone
const OPEN_SVH = 30, STEP_SVH = 70, TAIL_SVH = 40;   // the opening holds this long, then a page every STEP_SVH of scrolling
const SCROLL_EASE = 6, IDLE_MS = 2200;

// TREV's story (the About copy, his own words): an opening, a prologue and nine chapters.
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

export function mountStory(root) {
  const off = [], on = (el, ev, fn, o) => { el.addEventListener(ev, fn, o); off.push(() => el.removeEventListener(ev, fn, o)); };
  root.classList.add("tj", "tj-aboutPage");
  root.innerHTML = `
    <div class="tj-aboutBg" aria-hidden="true">
      <i class="still phone" style="background-image:url(${A}trev-about-world-phone.webp)"></i>
      <i class="still desk" style="background-image:url(${A}trev-about-world-desk.webp)"></i>
      <i class="tone"></i>
    </div>
    <div class="tj-story" aria-label="About"><div class="tj-storyShade"></div></div>
    <div class="tj-aboutTrack" aria-hidden="true"></div>
    <div class="tj-progress on" aria-hidden="true"><div class="tj-progressHint"><span>Keep scrolling</span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></div>
      <div class="tj-progressLine"><i class="tj-progressFill"></i><i class="tj-progressDrop"></i></div></div>`;
  const $ = (s) => root.querySelector(s);
  const storyEl = $(".tj-story"), track = $(".tj-aboutTrack");
  const prog = $(".tj-progress"), progFill = $(".tj-progressFill"), progDrop = $(".tj-progressDrop"), progHint = $(".tj-progressHint");
  const pages = [], photos = [];

  // each page: its photo (feathered, baked: no masks), its title and words. A long chapter goes on over a second
  // page with the same photo, cut where the longest page comes out shortest.
  const line = (b) => typeof b === "string" ? `<p>${b}</p>`
    : b.reveal ? `<p class="st-reveal">${b.reveal}</p>`
    : b.em ? `<p class="st-em">${b.em}</p>`
    : b.statement ? `<p class="st-statement">${b.statement}</p>`
    : b.quote ? `<blockquote class="st-quote"><p>${b.quote}</p><cite>${b.cite}</cite></blockquote>` : "";
  const len = (b) => (typeof b === "string" ? b : b.reveal || b.em || b.statement || (b.quote || "") + " " + (b.cite || "")).length;
  const addPhoto = (c) => {
    const el = document.createElement("img"); el.className = "st-photo"; el.alt = c.alt || ""; el.decoding = "async";
    el.loading = photos.length < 2 ? "eager" : "lazy";
    el.src = `${A}${c.media.replace(/\.webp$/, "-f.webp")}`; storyEl.appendChild(el);
    photos.push({ el, from: pages.length, to: pages.length, shown: -1 }); return photos.length - 1;
  };
  const addPage = (ph, html, cls = "") => {
    const el = document.createElement("section"); el.className = `st-page ${cls}`; el.innerHTML = `<div class="st-text">${html}</div>`;
    storyEl.appendChild(el); photos[ph].to = pages.length; pages.push({ el, shown: -1 });
  };
  for (const c of STORY) {
    const ph = addPhoto(c);
    if (c.kind === "open") { addPage(ph, `<span class="st-eyebrow">${c.eyebrow}</span><h1 class="st-title xl tj-gold">${c.title}</h1>`, "open"); continue; }
    if (c.kind === "prologue") { addPage(ph, `<p class="st-lead">${c.line}</p>`, "prologue"); continue; }
    const head = `<span class="st-num">${String(c.n).padStart(2, "0")}</span><h2 class="st-title">${c.title}</h2>`;
    const L = c.body.map(len); L[0] += c.title.length + 40;
    const total = L.reduce((t, x) => t + x, 0), k = Math.min(L.length, Math.ceil(total / PAGE_CHARS));
    let best = null;
    const tryCuts = (from, left, cuts) => {
      if (left === 1) { const all = [...cuts, L.length], sizes = all.map((e, i) => L.slice(i ? all[i - 1] : 0, e).reduce((t, x) => t + x, 0));
        const worst = Math.max(...sizes); if (!best || worst < best.worst) best = { worst, all }; return; }
      for (let e = from + 1; e <= L.length - left + 1; e++) tryCuts(e, left - 1, [...cuts, e]);
    };
    tryCuts(0, k, []);
    let html = head;
    c.body.forEach((b, i) => {
      if (i && best.all.includes(i)) { addPage(ph, html); html = `<span class="st-num">${String(c.n).padStart(2, "0")}</span>`; }
      html += line(b);
    });
    addPage(ph, html);
    if (c.cta) {   // the end: the story in song, and the invitation
      addPage(ph, `<p class="st-ctaHead">${c.ctaHead}</p><span class="tj-ctaNote">${c.ctaNote}</span>`
        + `<a class="tj-cta st-act" href="${LAYLO_URL}" target="_blank" rel="noopener noreferrer">${c.cta}</a>`
        + (c.song ? `<button class="ab-play st-act" type="button" aria-pressed="false"><span class="ic" aria-hidden="true"></span><span class="lb">${c.song}</span></button>` : ""), "end");
    }
  }
  const play = storyEl.querySelector(".ab-play");
  if (play) {
    const paint = () => { const p = sound.storyPlaying; play.classList.toggle("on", p); play.setAttribute("aria-pressed", String(p));
      play.querySelector(".lb").textContent = p ? "Pause" : "Hear this story in song"; };
    on(play, "click", (e) => { e.preventDefault(); sound.story(); paint(); });
    off.push(sound.subscribe(paint)); paint();
  }

  // the scroll: OPEN_SVH for the opening, then STEP_SVH per page, and a little tail after the last
  track.style.height = `${100 + OPEN_SVH + (pages.length - 1) * STEP_SVH + TAIL_SVH}svh`;
  const svh = () => Math.max(1, track.offsetHeight / (100 + OPEN_SVH + (pages.length - 1) * STEP_SVH + TAIL_SVH));
  const layout = (s) => {
    pages.forEach((pg, i) => {
      const d = s - i, o = Math.min(1, Math.max(0, 1 - Math.abs(d) * 1.7));
      if (o !== pg.shown && (Math.abs(o - pg.shown) > 0.004 || o === 0 || o === 1)) {
        pg.shown = o; pg.el.style.opacity = o.toFixed(3); pg.el.style.visibility = o > 0 ? "visible" : "hidden";
        pg.el.classList.toggle("on", o > 0.5);
      }
      if (o > 0) { const t = `translate3d(0, ${(-d * 22).toFixed(1)}px, 0)`; if (pg.el._t !== t) { pg.el._t = t; pg.el.style.transform = t; } }
    });
    for (const ph of photos) {
      const d = s < ph.from ? ph.from - s : s > ph.to ? s - ph.to : 0, o = Math.min(1, Math.max(0, 1 - d * 1.7));
      if (o !== ph.shown && (Math.abs(o - ph.shown) > 0.004 || o === 0 || o === 1)) { ph.shown = o; ph.el.style.opacity = o.toFixed(3); ph.el.style.visibility = o > 0 ? "visible" : "hidden"; }
    }
  };
  // stop partway and "Keep scrolling" rises above the line (never on the last page)
  let idleT = 0, progShown = -1;
  const target = () => Math.min(pages.length - 1, Math.max(0, (scrollY / svh() - OPEN_SVH) / STEP_SVH));   // (the tail holds the last page)
  on(window, "scroll", () => {
    progHint.classList.remove("show"); clearTimeout(idleT);
    idleT = setTimeout(() => { if (target() < pages.length - 1.6) progHint.classList.add("show"); }, IDLE_MS);
  }, { passive: true });
  const firstHint = setTimeout(() => { if (scrollY < 4) progHint.classList.add("show"); }, IDLE_MS);
  let cur = target(), lastT = performance.now(), raf = 0;
  const loop = (now) => {
    raf = requestAnimationFrame(loop);
    const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
    const t = target(); cur += (t - cur) * (1 - Math.exp(-dt * SCROLL_EASE)); if (Math.abs(t - cur) < 0.002) cur = t;
    layout(cur);
    const max = document.documentElement.scrollHeight - innerHeight, p = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
    if (Math.abs(p - progShown) >= 0.0005) {
      progShown = p; progFill.style.transform = `scaleX(${p.toFixed(4)})`;
      progDrop.style.transform = `translate3d(${(p * prog.clientWidth).toFixed(1)}px, 0, 0)`;
    }
  };
  storyEl.style.visibility = "visible"; $(".tj-storyShade").style.opacity = "0.78";
  layout(cur); raf = requestAnimationFrame(loop);

  return () => {
    cancelAnimationFrame(raf); clearTimeout(idleT); clearTimeout(firstHint);
    off.forEach((f) => f());
    root.innerHTML = ""; root.classList.remove("tj", "tj-aboutPage");
  };
}
