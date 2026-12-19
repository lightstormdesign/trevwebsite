import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { cameFrom } from "@/utils/track";

// ManyChat visitors only (they came in on trevworld.com/?utm_source=manychat_full; the UTM is kept by
// utils/track.js, so it still counts after they move between pages), and only until they find the music: a small golden arrow (soft glow, a gentle bounce) points at the menu with "find the music";
// once the menu is open it moves to the Music item (just the arrow there). Tapping Music (or the arrow's ×, or arriving on /music) ends
// it for good (localStorage, wrapped: with storage blocked it simply shows again next visit).
// It never blocks anything: the arrow and its words let every tap through; only the small × takes one.
// It works with the journey's own menu (home, About) and the site navbar (every other page; on a desktop the
// Music link sits in the bar, so the arrow points straight at it).

const DONE_KEY = "trev-music-hint-done";
const SOURCE = "manychat_full";   // the only link that gets the arrow
const START_MS = 1800;   // after the hero has come up
const TICK_MS = 250;     // how often it looks for its target (a few reads a second; nothing per frame)

const isDone = () => { try { return localStorage.getItem(DONE_KEY) === "1"; } catch (e) { return false; } };
const setDone = () => { try { localStorage.setItem(DONE_KEY, "1"); } catch (e) { /* storage blocked */ } };

// on screen and on top (not covered, not hidden behind a finished header)
function visible(el) {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > window.innerHeight || r.right < 0 || r.left > window.innerWidth) return null;
  const hit = document.elementFromPoint(Math.min(window.innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(window.innerHeight - 1, Math.max(0, r.top + r.height / 2)));
  return hit && (hit === el || el.contains(hit)) ? r : null;
}

function findTarget() {
  // the Music item in an open menu (or the desktop bar's Music link)
  for (const el of document.querySelectorAll('.tj-menu a[href="/music"], [data-testid="nav-mobile-menu"] a[href="/music"], [data-testid="nav-link-music"]')) {
    const r = visible(el);
    if (!r) continue;
    const inBar = el.matches('[data-testid="nav-link-music"]');
    if (inBar) return { kind: "music", mode: "up", x: r.left + r.width / 2, y: r.bottom + 4 };
    // a menu row is the full width: point at the end of its words
    let right = r.left + 80;
    try { const rg = document.createRange(); rg.selectNodeContents(el); const tr = rg.getBoundingClientRect(); if (tr.width) right = tr.right; } catch (e) { /* the row's start then */ }
    return { kind: "music", mode: "left", x: right + 10, y: r.top + r.height / 2 };
  }
  // the menu button
  for (const el of document.querySelectorAll('.tj-menuBtn, [data-testid="nav-mobile-toggle"]')) {
    const r = visible(el);
    if (r) return { kind: "menu", mode: "up", x: r.left + r.width / 2, y: r.bottom + 2 };
  }
  return null;
}

export const MusicHint = () => {
  const { pathname } = useLocation();
  const [done, setDoneState] = useState(() => isDone() || !cameFrom(SOURCE));
  const [t, setT] = useState(null);   // { kind, mode, x, y }
  const shown = useRef("");

  // arriving on the music page counts as finding it
  useEffect(() => { if (pathname === "/music" && !done) { setDone(); setDoneState(true); } }, [pathname, done]);

  useEffect(() => {
    if (done) return undefined;
    const finish = () => { setDone(); setDoneState(true); };
    // a tap on any Music link ends it (captured first, before the page moves on)
    const onClick = (e) => { if (e.target && e.target.closest && e.target.closest('a[href="/music"]')) finish(); };
    document.addEventListener("click", onClick, true);
    let iv = 0;
    const tick = () => {
      const n = findTarget();
      const key = n ? `${n.kind}|${n.mode}|${Math.round(n.x)}|${Math.round(n.y)}` : "";
      if (key !== shown.current) { shown.current = key; setT(n); }   // (a render only when it moves)
    };
    const start = setTimeout(() => { tick(); iv = setInterval(tick, TICK_MS); }, START_MS);
    return () => { clearTimeout(start); clearInterval(iv); document.removeEventListener("click", onClick, true); };
  }, [done]);

  if (done || !t) return null;
  const nearRight = t.mode === "up" && t.x > window.innerWidth - 110;
  const nearLeft = t.mode === "up" && t.x < 110;
  return (
    <div className={`mh mh-${t.mode}${nearRight ? " mh-r" : ""}${nearLeft ? " mh-l" : ""}`} style={{ left: t.x, top: t.y }} data-testid="music-hint">
      <style>{CSS}</style>
      <div className="mh-in" key={`${t.kind}${t.mode}`}>
        <div className="mh-bob">
          <svg className="mh-arrow" viewBox="0 0 24 40" aria-hidden="true">
            <path d="M12 38 V6" />
            <path d="M4.5 13 L12 4 L19.5 13" />
          </svg>
          <svg className="mh-arrow mh-glow" viewBox="0 0 24 40" aria-hidden="true">
            <path d="M12 38 V6" />
            <path d="M4.5 13 L12 4 L19.5 13" />
          </svg>
        </div>
        {t.kind === "menu" && (   // (at the Music item: just the arrow)
          <div className="mh-label">
            <span>find the music</span>
            <button type="button" className="mh-x" aria-label="Close the music hint" onClick={() => { setDone(); setDoneState(true); }}>×</button>
          </div>
        )}
      </div>
    </div>
  );
};

const CSS = `
.mh { position: fixed; z-index: 70; width: 0; height: 0; pointer-events: none; }
.mh-in { position: absolute; display: flex; align-items: center; gap: 6px; animation: mh-in .9s cubic-bezier(.2,.7,.2,1) both; }
@keyframes mh-in { from { opacity: 0; } to { opacity: 1; } }
/* pointing up (at the menu button, or a link in the top bar): the arrow's tip on the target, the words under it */
.mh-up .mh-in { left: 0; top: 0; flex-direction: column; transform: translateX(-50%); }
.mh-up.mh-r .mh-in { transform: translateX(calc(-100% + 22px)); align-items: flex-end; }
.mh-up.mh-r .mh-bob { margin-right: 10px; }
.mh-up.mh-l .mh-in { transform: translateX(-22px); align-items: flex-start; }
.mh-up.mh-l .mh-bob { margin-left: 10px; }
/* pointing left (at the Music item in the open menu): the tip at the end of its word, the words beyond */
.mh-left .mh-in { left: 0; top: 0; flex-direction: row; transform: translateY(-50%); }
.mh-left .mh-bob { transform: rotate(-90deg); }
.mh-bob { position: relative; width: 14px; height: 24px; flex: none; }
.mh-arrow { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke: #f6dc9c; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round;
  animation: mh-bounce 1.6s ease-in-out infinite; }
.mh-glow { stroke: #f1c472; stroke-width: 5; opacity: .35; filter: blur(3px); animation: mh-bounce 1.6s ease-in-out infinite, mh-breathe 3.2s ease-in-out infinite alternate; }
@keyframes mh-bounce { 0%, 100% { transform: translateY(5px); } 50% { transform: translateY(-1px); } }
@keyframes mh-breathe { from { opacity: .2; } to { opacity: .55; } }
.mh-label { display: flex; align-items: center; gap: 2px; padding: 5px 4px 5px 12px; border-radius: 999px; white-space: nowrap;
  background: radial-gradient(closest-side, rgba(12,9,6,.62), rgba(12,9,6,.35)); }
.mh-label span { font: 600 11px/1 "Cinzel", "Trajan Pro", Georgia, serif; letter-spacing: .26em; text-transform: uppercase; color: #f3d48e;
  text-shadow: 0 0 10px rgba(241,196,114,.55), 0 1px 8px rgba(0,0,0,.8); }
.mh-x { pointer-events: auto; width: 26px; height: 26px; display: grid; place-items: center; border: 0; background: none; cursor: pointer; padding: 0;
  color: rgba(243,212,142,.7); font: 400 17px/1 Georgia, serif; -webkit-tap-highlight-color: transparent; }
.mh-x:hover { color: #f6dc9c; }
@media (min-width: 768px) { .mh-label span { font-size: 12px; } .mh-bob { width: 16px; height: 28px; } }
@media (prefers-reduced-motion: reduce) { .mh-arrow, .mh-glow, .mh-in { animation: none !important; } }
`;
