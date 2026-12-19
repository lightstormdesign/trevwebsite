// Visitor attribution + Meta Pixel events, shared by the React pages and the journey engine.
//
// UTMs: the first campaign that brought someone here (e.g. ManyChat's ?utm_source=manychat_full) is kept in
// localStorage, and the latest one too, so they stay with the visitor as they move between pages (the URL's query
// string is gone after the first click) and on later visits. Every Pixel event carries them.
// Storage can be missing or throw (private windows, blocked site data): every access is wrapped, and
// nothing breaks without it.

const FIRST = "trev-utm-first", LAST = "trev-utm-last";
const KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];

const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage blocked */ } };

// once per page load (App.js): keep the UTMs in the address, if there are any
export function captureUtm() {
  if (typeof window === "undefined") return;
  let q; try { q = new URLSearchParams(window.location.search); } catch (e) { return; }
  const u = {};
  for (const k of KEYS) { const v = q.get(k); if (v) u[k] = v.slice(0, 120); }
  if (!Object.keys(u).length) return;
  const stamped = { ...u, landing_page: window.location.pathname, at: new Date().toISOString() };
  if (!read(FIRST)) write(FIRST, stamped);   // the first campaign stays the first
  write(LAST, stamped);
}

// the UTMs to send with an event: the latest campaign's, plus the first one's source
export function utmParams() {
  const first = read(FIRST), last = read(LAST) || first;
  if (!last) return {};
  const p = {};
  for (const k of KEYS) if (last[k]) p[k] = last[k];
  if (first && first.utm_source) p.first_utm_source = first.utm_source;
  return p;
}

// did this visitor ever arrive through a link with this utm_source (first or latest campaign)?
export function cameFrom(source) {
  const first = read(FIRST), last = read(LAST);
  return !!((first && first.utm_source === source) || (last && last.utm_source === source));
}

// a Meta Pixel event (a standard one, or custom: trackCustom); does nothing until the Pixel is set up
export function trackEvent(name, params = {}, custom = false) {
  try {
    if (typeof window === "undefined" || typeof window.fbq !== "function") return;
    window.fbq(custom ? "trackCustom" : "track", name, { ...utmParams(), ...params });
  } catch (e) { /* never let tracking break the page */ }
}
