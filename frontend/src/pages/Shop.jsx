import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ArrowUpRight, X } from "lucide-react";
import { Navbar } from "@/components/site/Navbar";
import { Footer } from "@/components/site/Footer";
import { SHOP_URL, MERCH } from "@/data/site";

// The Kingdom wardrobe: TREV's merch hanging on a gold rail. Tap a piece and it comes forward on its hanger, its
// colours hanging beside it as tags; arrows move along the rail; Buy opens it on Etsy (where checkout lives).
// The garments are drawn here (placeholders until the real product photos are in: MERCH in data/site.js).

const SHAPES = {
  tee: "M62 40 L30 52 L12 88 L36 98 L46 80 L46 214 L154 214 L154 80 L164 98 L188 88 L170 52 L138 40 Q100 62 62 40 Z",
  long: "M62 40 L30 52 L6 168 L28 172 L46 96 L46 214 L154 214 L154 96 L172 172 L194 168 L170 52 L138 40 Q100 62 62 40 Z",
  hoodie: "M60 44 Q66 14 100 12 Q134 14 140 44 L170 54 L194 170 L172 174 L154 100 L154 216 L46 216 L46 100 L28 174 L6 170 L30 54 Z",
  tank: "M70 34 L82 34 Q100 70 118 34 L130 34 Q132 66 152 78 L152 214 L48 214 L48 78 Q68 66 70 34 Z",
};

function Garment({ item, color, big = false, fit = "h" }) {
  const shape = SHAPES[item.type] || SHAPES.tee;
  const ink = item.ink || (isLight(color.hex) ? "#1a1208" : "#e7c98f");
  return (
    <svg viewBox="0 -38 200 260" className={`block overflow-visible ${fit === "w" ? "h-auto w-full" : "h-full w-auto"}`} aria-hidden="true">
      <defs>
        <linearGradient id={`hook-${item.id}-${big ? 1 : 0}`} x1="0" x2="1"><stop offset="0" stopColor="#8d8a84" /><stop offset=".45" stopColor="#f2efe8" /><stop offset="1" stopColor="#6e6b66" /></linearGradient>
        <linearGradient id={`wood-${item.id}-${big ? 1 : 0}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c08a52" /><stop offset=".45" stopColor="#8a5a2e" /><stop offset="1" stopColor="#4e3018" /></linearGradient>
        <linearGradient id={`light-${item.id}-${big ? 1 : 0}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity=".16" /><stop offset=".45" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity=".22" /></linearGradient>
        <linearGradient id={`fold-${item.id}-${big ? 1 : 0}`} x1="0" x2="1">
          <stop offset="0" stopColor="#000" stopOpacity=".28" />
          <stop offset=".22" stopColor="#000" stopOpacity="0" />
          <stop offset=".78" stopColor="#000" stopOpacity="0" />
          <stop offset="1" stopColor="#000" stopOpacity=".3" />
        </linearGradient>
      </defs>
      {/* the hanger, inside the garment: its arms follow the shoulders, under the fabric */}
      <path d="M100 -36 q11 0 11 10 q0 8 -11 12 L100 12" fill="none" stroke={`url(#hook-${item.id}-${big ? 1 : 0})`} strokeWidth="3.4" strokeLinecap="round" />
      <path d="M100 10 Q103 10 106 13 L156 49 Q160 52 156 55 L44 55 Q40 52 44 49 L94 13 Q97 10 100 10 Z" fill={`url(#wood-${item.id}-${big ? 1 : 0})`} />
      <path d="M97 14 L48 49" stroke="#f1c99a" strokeOpacity=".45" strokeWidth="1.2" />
      <g transform={item.type === "tank" ? "translate(0 -14)" : undefined}>
      <path d={shape} fill={color.hex} />
      <path d={shape} fill={`url(#fold-${item.id}-${big ? 1 : 0})`} />
      <path d={shape} fill={`url(#light-${item.id}-${big ? 1 : 0})`} />
      {/* folds where the fabric hangs, seams and a hem */}
      <filter id={`soft-${item.id}-${big ? 1 : 0}`} x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="5" /></filter>
      <g fill="none" strokeLinecap="round" filter={`url(#soft-${item.id}-${big ? 1 : 0})`}>
        <path d="M70 76 Q64 140 72 204" stroke="#000" strokeOpacity=".22" strokeWidth="12" />
        <path d="M132 78 Q140 140 128 204" stroke="#000" strokeOpacity=".2" strokeWidth="14" />
        <path d="M104 80 Q98 150 106 204" stroke="#fff" strokeOpacity=".06" strokeWidth="16" />
      </g>
      <g fill="none" strokeLinecap="round">
        <path d="M48 206 L152 206" stroke="#000" strokeOpacity=".2" strokeWidth="1.4" strokeDasharray="2 2" />
        {item.type !== "tank" && <path d="M46 82 L58 62 M154 82 L142 62" stroke="#000" strokeOpacity=".22" strokeWidth="1.3" />}
        {item.type !== "hoodie" && item.type !== "tank" && <path d="M64 42 Q100 66 136 42" stroke="#000" strokeOpacity=".28" strokeWidth="4" />}
      </g>
      {item.type === "hoodie" && <path d="M76 48 Q100 76 124 48" fill="none" stroke="#000" strokeOpacity=".25" strokeWidth="3" />}
      {/* the print */}
      {item.sun && (
        <g transform="translate(100 112)" stroke={ink} fill="none" strokeWidth="2.2">
          <circle r="14" />
          {Array.from({ length: 12 }, (_, i) => {
            const a = (i * Math.PI) / 6;
            return <line key={i} x1={Math.cos(a) * 19} y1={Math.sin(a) * 19} x2={Math.cos(a) * 26} y2={Math.sin(a) * 26} />;
          })}
        </g>
      )}
      <text x="100" y={item.sun ? 160 : 126} textAnchor="middle" fill={ink} style={{ font: "700 22px Cinzel, Georgia, serif", letterSpacing: ".18em" }}>{item.print}</text>
      {item.sub && <text x="100" y={item.sun ? 176 : 144} textAnchor="middle" fill={ink} style={{ font: "500 8.5px Cinzel, Georgia, serif", letterSpacing: ".32em" }}>{item.sub}</text>}
      </g>

    </svg>
  );
}
function isLight(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150;
}

// Hidden until the real pieces are in: the public page is the simple Etsy one; the wardrobe shows only with ?preview=wardrobe
export default function Shop() {
  const preview = typeof window !== "undefined" && /[?&]preview=wardrobe/.test(window.location.search);
  return preview ? <Wardrobe /> : <ShopSimple />;
}

function ShopSimple() {
  return (
    <div className="starfield relative min-h-screen">
      <div className="ambient-tint-cycle fixed inset-0 z-0" style={{ animationDelay: "-14s" }} />
      <Navbar />
      <main className="relative z-10 flex min-h-screen flex-col items-center justify-center px-6 text-center">
        <img src="/trev-logo.png" alt="TREV" className="mx-auto h-16 w-auto object-contain opacity-90" />
        <span className="overline mt-8 block">Shop</span>
        <h1 className="font-display mt-5 text-4xl font-normal text-[var(--sm-text)] sm:text-5xl">Merch</h1>
        <p className="font-body mt-4 max-w-md text-sm font-light text-white/60">Available on Etsy.</p>
        <a href={SHOP_URL} target="_blank" rel="noopener noreferrer" data-testid="shop-etsy-link"
          className="mt-10 inline-flex items-center gap-2 rounded-full border border-white/20 px-7 py-3 font-accent text-xs uppercase tracking-[0.22em] text-white/75 transition-all duration-300 hover:border-[var(--sm-gold)]/60 hover:text-[var(--sm-gold-light)]">
          Shop on Etsy <ArrowUpRight size={15} />
        </a>
      </main>
      <Footer />
    </div>
  );
}

// TREV's pillars as cut-out objects (drawn here), floating around the rail with small editorial captions
const OBJ = {
  sun: (<svg viewBox="-40 -40 80 80"><circle r="16" fill="url(#gSun)" />{Array.from({ length: 16 }, (_, i) => { const a = i * Math.PI / 8; return <line key={i} x1={Math.cos(a) * 21} y1={Math.sin(a) * 21} x2={Math.cos(a) * (i % 2 ? 27 : 33)} y2={Math.sin(a) * (i % 2 ? 27 : 33)} stroke="#e3b867" strokeWidth="2.4" strokeLinecap="round" />; })}
    <defs><radialGradient id="gSun"><stop offset="0" stopColor="#fff4d4" /><stop offset=".55" stopColor="#f1c472" /><stop offset="1" stopColor="#b8862f" /></radialGradient></defs></svg>),
  crystal: (<svg viewBox="0 0 60 100"><polygon points="30,2 52,26 46,96 14,96 8,26" fill="#cbb7e6" /><polygon points="30,2 52,26 30,34" fill="#efe6ff" />
    <polygon points="30,2 8,26 30,34" fill="#a68cd0" /><polygon points="30,34 46,96 30,96" fill="#b49ddb" /><polygon points="8,26 30,34 30,96 14,96" fill="#9c80c8" /><line x1="22" y1="44" x2="20" y2="80" stroke="#fff" strokeOpacity=".6" strokeWidth="2" /></svg>),
  sage: (<svg viewBox="0 0 50 120">{Array.from({ length: 9 }, (_, i) => <ellipse key={i} cx={25 + (i % 3 - 1) * 7} cy={14 + i * 9} rx="9" ry="7" fill={i % 2 ? "#8e9b7a" : "#a3ae8d"} />)}
    <rect x="18" y="86" width="14" height="30" rx="4" fill="#6f6247" /><path d="M14 74 L36 82 M14 82 L36 74 M15 90 L35 96" stroke="#c4472f" strokeWidth="2.2" /></svg>),
  cassette: (<svg viewBox="0 0 120 76"><rect x="2" y="2" width="116" height="72" rx="6" fill="#1b1814" stroke="#c9a35c" strokeWidth="2" /><rect x="12" y="10" width="96" height="30" rx="3" fill="#e9dcc0" />
    <text x="60" y="30" textAnchor="middle" style={{ font: "700 11px Cinzel, Georgia, serif", letterSpacing: ".2em" }} fill="#3a2a14">KINGDOM</text>
    <circle cx="38" cy="54" r="9" fill="none" stroke="#c9a35c" strokeWidth="2.5" /><circle cx="82" cy="54" r="9" fill="none" stroke="#c9a35c" strokeWidth="2.5" /><rect x="50" y="49" width="20" height="10" rx="2" fill="#3a2e20" /></svg>),
  feather: (<svg viewBox="0 0 40 130"><path d="M20 128 Q22 70 20 4" stroke="#d8c6a0" strokeWidth="2" fill="none" /><path d="M20 10 Q2 40 8 92 Q14 70 20 60 Q26 70 32 92 Q38 40 20 10 Z" fill="#7d5a3a" />
    <path d="M20 26 Q10 46 12 74 M20 26 Q30 46 28 74" stroke="#c99a5f" strokeWidth="1.4" fill="none" /><path d="M8 92 Q14 86 20 92 Q26 86 32 92" stroke="#efe2c2" strokeWidth="3" fill="none" /></svg>),
  stone: (<svg viewBox="0 0 110 70"><path d="M8 50 Q2 26 26 16 Q52 2 82 12 Q108 22 104 46 Q98 66 60 66 Q20 68 8 50 Z" fill="#a4512f" />
    <path d="M10 40 Q55 30 104 38 M14 52 Q58 44 100 50 M24 24 Q60 18 92 24" stroke="#d27a4c" strokeWidth="2" fill="none" /><path d="M8 50 Q2 26 26 16 Q20 36 30 58 Z" fill="#000" fillOpacity=".18" /></svg>),
};
const COLLAGE = [
  // x/y: a desktop's place; mx/my: a phone's (none: not on a phone, to keep the words clear)
  { o: "sun", cap: "(prayer)", x: "3%", y: "2%", w: 92, d: .9, r: -8, mx: "79%", my: "9%" },
  { o: "cassette", cap: "(the essence, on tape)", x: "84%", y: "0%", w: 118, d: .6, r: 9 },
  { o: "crystal", cap: "(amethyst, sedona)", x: "94%", y: "82%", w: 48, d: 1.2, r: 14, mx: "84%", my: "70%" },

];

function Collage() {
  const ref = useRef(null);
  useEffect(() => {   // a little depth with the pointer (desktop) or the scroll (phones): one variable pair, written in a frame
    const el = ref.current; if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return undefined;
    let raf = 0, tx = 0, ty = 0;
    const set = () => { raf = 0; el.style.setProperty("--px", tx.toFixed(3)); el.style.setProperty("--py", ty.toFixed(3)); };
    const move = (e) => { tx = e.clientX / window.innerWidth - 0.5; ty = e.clientY / window.innerHeight - 0.5; if (!raf) raf = requestAnimationFrame(set); };
    const scroll = () => { ty = Math.min(.5, window.scrollY / 900); if (!raf) raf = requestAnimationFrame(set); };
    window.addEventListener("pointermove", move, { passive: true }); window.addEventListener("scroll", scroll, { passive: true });
    return () => { cancelAnimationFrame(raf); window.removeEventListener("pointermove", move); window.removeEventListener("scroll", scroll); };
  }, []);
  return (
    <div ref={ref} className="sh-collage" aria-hidden="true">
      {COLLAGE.map((c, i) => (
        <div key={c.o} className={`sh-obj${c.mx ? "" : " desk"}`} style={{ "--x": c.x, "--y": c.y, "--mx": c.mx || c.x, "--my": c.my || c.y, "--d": c.d, "--r": `${c.r}deg`, "--t": `${-i * 2.3}s` }}>
          <div className="sh-objIn" style={{ width: c.w }}>{OBJ[c.o]}</div>
          <span className="sh-cap">{c.cap}</span>
        </div>
      ))}
    </div>
  );
}

function Wardrobe() {
  const rowRef = useRef(null);
  const slide = (d) => { const r = rowRef.current; if (!r) return; const w = r.querySelector(".sh-hang")?.offsetWidth || 260; r.scrollBy({ left: d * (w + 24), behavior: "smooth" }); };
  const [open, setOpen] = useState(-1);                       // the piece brought forward (-1: the rail)
  const [colors, setColors] = useState(() => MERCH.map(() => 0));
  const [dir, setDir] = useState(0);                          // which way the rail moved (for the slide)
  const go = useCallback((d) => { setDir(d); setOpen((o) => (o + d + MERCH.length) % MERCH.length); }, []);
  useEffect(() => {
    if (open < 0) return undefined;
    const key = (e) => { if (e.key === "Escape") setOpen(-1); if (e.key === "ArrowRight") go(1); if (e.key === "ArrowLeft") go(-1); };
    window.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", key); document.body.style.overflow = ""; };
  }, [open, go]);
  const item = open >= 0 ? MERCH[open] : null;
  const color = item ? item.colors[colors[open]] : null;
  const pick = (ci) => setColors((c) => c.map((v, i) => (i === open ? ci : v)));

  return (
    <div className="relative min-h-screen">
      <style>{CSS}</style>
      <div className="sh-wall" aria-hidden="true" />
      <Navbar />
      <main className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col items-center px-4 pb-20 pt-32 text-center">
        <span className="overline">The Kingdom Wardrobe</span>
        <h1 className="font-display mt-4 text-4xl font-normal text-[var(--sm-text)] sm:text-5xl">Merch</h1>
        <p className="font-body mt-3 text-sm font-light text-white/55">Tap a piece to bring it forward.</p>

        {/* the rail */}
        <div className="sh-rack mt-12 w-full" data-testid="shop-rack">
          <Collage />
          <div className="sh-rail" aria-hidden="true"><i className="l" /><i className="r" /></div>
          <button type="button" className="sh-slide left" onClick={() => slide(-1)} aria-label="Slide the rail left"><ArrowLeft size={16} /></button>
          <button type="button" className="sh-slide right" onClick={() => slide(1)} aria-label="Slide the rail right"><ArrowRight size={16} /></button>
          <div ref={rowRef} className="sh-row">
            {MERCH.map((m, i) => (
              <button key={m.id} type="button" className="sh-hang" style={{ "--d": `${(i % 4) * -1.3}s` }} onClick={() => { setDir(0); setOpen(i); }}
                aria-label={`${m.name}, ${m.price}`} data-testid="shop-item">
                <span className="sh-sway"><span className="sh-shade"><Garment item={m} color={m.colors[colors[i]]} fit="w" /></span></span>
              </button>
            ))}
          </div>
          <div className="sh-floor" aria-hidden="true" />
        </div>

        <a href={SHOP_URL} target="_blank" rel="noopener noreferrer" data-testid="shop-etsy-link"
          className="mt-14 inline-flex items-center gap-2 rounded-full border border-white/20 px-7 py-3 font-accent text-xs uppercase tracking-[0.22em] text-white/75 transition-all duration-300 hover:border-[var(--sm-gold)]/60 hover:text-[var(--sm-gold-light)]">
          The whole shop on Etsy <ArrowUpRight size={15} />
        </a>
      </main>

      {/* a piece brought forward */}
      {item && (
        <div className="sh-focus" role="dialog" aria-label={item.name} onClick={(e) => { if (e.target === e.currentTarget) setOpen(-1); }}>
          <button type="button" className="sh-close" onClick={() => setOpen(-1)} aria-label="Back to the rail">Close <X size={14} /></button>
          <button type="button" className="sh-arrow left" onClick={() => go(-1)} aria-label="Previous piece"><ArrowLeft size={18} /></button>
          <button type="button" className="sh-arrow right" onClick={() => go(1)} aria-label="Next piece"><ArrowRight size={18} /></button>
          <div key={open} className="sh-stage" style={{ "--from": `${dir * 60}px` }}>
            <div className="sh-big"><span className="sh-shade big"><Garment item={item} color={color} big /></span></div>
            <div className="sh-tags" role="radiogroup" aria-label="Colour">
              {item.colors.map((c, ci) => (
                <button key={c.name} type="button" role="radio" aria-checked={ci === colors[open]} className={`sh-tag${ci === colors[open] ? " on" : ""}`}
                  style={{ "--c": c.hex, "--i": ci }} onClick={() => pick(ci)}>
                  <span className="string" /><span className="card"><span>{c.name}</span></span>
                </button>
              ))}
            </div>
          </div>
          <div key={`t${open}`} className="sh-info">
            <p className="sh-name">{item.name}</p>
            <p className="sh-price">{item.price} · {color.name}</p>
            {item.story && <p className="sh-story">{item.story}</p>}
            <a className="sh-buy" href={item.etsy || SHOP_URL} target="_blank" rel="noopener noreferrer" data-testid="shop-buy">Buy on Etsy <ArrowUpRight size={14} /></a>
          </div>
        </div>
      )}
      <Footer />
    </div>
  );
}

const CSS = `
.sh-rack { position: relative; padding-top: 18px; }
.sh-collage { position: absolute; inset: -150px -2% -110px; pointer-events: none; z-index: 0; --px: 0; --py: 0; }
.sh-obj { position: absolute; left: var(--x); top: var(--y); display: flex; flex-direction: column; align-items: center; gap: 6px;
  transform: translate3d(calc(var(--px) * var(--d) * -38px), calc(var(--py) * var(--d) * -30px), 0); }
.sh-objIn { transform: rotate(var(--r)); animation: sh-float 9s ease-in-out var(--t) infinite alternate; filter: drop-shadow(0 10px 12px rgba(0,0,0,.55)); }
.sh-objIn svg { display: block; width: 100%; height: auto; }
@keyframes sh-float { from { translate: 0 -5px; } to { translate: 0 6px; } }
.sh-cap { font: italic 400 13px/1 "Cormorant Garamond", Georgia, serif; color: rgba(241,207,151,.75); white-space: nowrap; letter-spacing: .02em; }
.sh-row { position: relative; z-index: 1; }
.sh-rail { z-index: 1; }
@media (max-width: 640px) { .sh-collage { inset: -150px 0 -60px; } .sh-obj { left: var(--mx); top: var(--my); scale: .62; } .sh-obj.desk { display: none; } .sh-cap { font-size: 11px; } }
/* the wall: warm dark plaster, lit from above (a shop's spotlight), falling to a floor */
.sh-wall { position: fixed; inset: 0; z-index: 2; pointer-events: none;
  background:
    radial-gradient(ellipse 55% 48% at 50% 34%, rgba(214,160,96,.30), rgba(150,100,56,.12) 48%, transparent 75%),
    linear-gradient(to bottom, transparent 70%, rgba(0,0,0,.45) 86%, rgba(0,0,0,.65)),
    url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='220' height='220'><filter id='n'><feTurbulence type='fractalNoise' baseFrequency='.8' numOctaves='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .5  0 0 0 0 .42  0 0 0 0 .34  0 0 0 .10 0'/></filter><rect width='100%' height='100%' filter='url(%23n)'/></svg>"),
    #1b130d; }
/* the rail: a turned brass rod, highlight on top, dark underneath, brackets at its ends, its shadow on the wall */
.sh-rail { position: absolute; left: 2%; right: 2%; top: 0; height: 11px; border-radius: 6px; z-index: 1;
  background: linear-gradient(180deg, #fff3d2 0%, #e6c27a 22%, #b58a3c 55%, #6b4a1c 85%, #3a270e 100%); }
.sh-rail::after { content: ""; position: absolute; left: 1%; right: 1%; top: 20px; height: 10px; border-radius: 50%; background: rgba(0,0,0,.55); filter: blur(7px); z-index: -1; }
.sh-rail i { position: absolute; top: -16px; width: 14px; height: 42px; border-radius: 4px; background: linear-gradient(90deg, #5a3f17, #c79a4c 45%, #4a3212);
  box-shadow: 6px 10px 12px rgba(0,0,0,.5); }
.sh-rail i.l { left: -6px; } .sh-rail i.r { right: -6px; }
.sh-slide { position: absolute; top: 46%; z-index: 3; width: 42px; height: 42px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer;
  color: #f4e6c8; background: rgba(20,14,9,.6); border: 1px solid rgba(231,201,143,.4); }
.sh-slide.left { left: -6px; } .sh-slide.right { right: -6px; }
.sh-slide:hover { border-color: #f1cf97; }
.sh-row { display: flex; gap: 24px; padding: 0 6% 30px; margin-top: -16px; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x mandatory; scroll-padding: 0 6%; }
.sh-row::-webkit-scrollbar { display: none; }
.sh-hang { flex: 0 0 auto; width: clamp(220px, 22vw, 290px); scroll-snap-align: start; background: none; border: 0; padding: 0; cursor: pointer; -webkit-tap-highlight-color: transparent; }
/* the sway moves the piece; its shadow on the wall is drawn once, on the still element inside (never re-blurred while it moves) */
.sh-sway { display: block; transform-origin: 50% 2%; animation: sh-sway 6s ease-in-out var(--d) infinite alternate; transition: transform .45s cubic-bezier(.2,.7,.2,1); }
.sh-shade { display: block; filter: drop-shadow(14px 26px 14px rgba(0,0,0,.62)) drop-shadow(2px 4px 3px rgba(0,0,0,.4)); }
.sh-hang:hover .sh-sway, .sh-hang:focus-visible .sh-sway { animation-play-state: paused; transform: translateY(4px) scale(1.035); }
@keyframes sh-sway { from { transform: rotate(-1.4deg); } to { transform: rotate(1.4deg); } }
.sh-floor { display: none; }

.sh-focus { position: fixed; inset: 0; z-index: 60; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 18px;
  background: radial-gradient(ellipse 55% 50% at 50% 36%, rgba(120,80,44,.55), rgba(22,15,10,.96) 62%, rgba(8,6,4,.98)); animation: sh-in .45s ease both; padding: 70px 16px 30px; }
@keyframes sh-in { from { opacity: 0; } to { opacity: 1; } }
.sh-stage { position: relative; display: flex; align-items: flex-start; gap: clamp(10px, 3vw, 34px); animation: sh-come .7s cubic-bezier(.2,.8,.2,1) both; }
@keyframes sh-come { from { opacity: 0; transform: translateX(var(--from)) translateY(20px) scale(.82); } to { opacity: 1; transform: none; } }
.sh-big { height: min(62vh, 600px); transform-origin: 50% 2%; animation: sh-settle 2.4s ease-out both; }
@keyframes sh-settle { 0% { transform: rotate(3deg); } 35% { transform: rotate(-1.6deg); } 65% { transform: rotate(.7deg); } 100% { transform: rotate(0); } }
.sh-tags { display: flex; gap: 8px; padding-top: 10px; }
.sh-tag { position: relative; display: flex; flex-direction: column; align-items: center; background: none; border: 0; padding: 0; cursor: pointer;
  animation: sh-tagIn .6s cubic-bezier(.2,.8,.2,1) calc(.25s + var(--i) * .08s) both; transform-origin: 50% 0; transition: transform .3s ease; }
@keyframes sh-tagIn { from { opacity: 0; transform: translateY(-12px) rotate(-8deg); } to { opacity: 1; transform: none; } }
.sh-tag .string { width: 1px; height: 34px; background: rgba(231,201,143,.55); }
.sh-tag .card { display: flex; align-items: center; justify-content: center; width: 26px; height: 74px; border-radius: 5px 5px 7px 7px; background: var(--c);
  border: 1px solid rgba(231,201,143,.35); box-shadow: 0 6px 12px rgba(0,0,0,.45); }
.sh-tag .card span { writing-mode: vertical-rl; transform: rotate(180deg); font: 600 8.5px/1 system-ui, sans-serif; letter-spacing: .18em; text-transform: uppercase;
  color: rgba(0,0,0,.6); mix-blend-mode: normal; }
.sh-tag:hover { transform: rotate(-4deg); }
.sh-tag.on .card { border-color: #f1cf97; box-shadow: 0 0 0 2px rgba(241,207,151,.55), 0 6px 14px rgba(0,0,0,.5); }
.sh-info { text-align: center; animation: sh-tagIn .7s ease .2s both; }
.sh-name { margin: 0; font: 600 clamp(16px, 4.2vw, 22px)/1.2 "Cinzel", Georgia, serif; letter-spacing: .16em; text-transform: uppercase; color: #f4e6c8; }
.sh-story { margin: 10px auto 0; max-width: 360px; font: italic 400 15px/1.45 "Cormorant Garamond", Georgia, serif; color: rgba(244,230,200,.72); }
.sh-price { margin: 6px 0 0; font: 300 13px/1 system-ui, sans-serif; letter-spacing: .12em; color: rgba(244,230,200,.6); }
.sh-buy { display: inline-flex; align-items: center; gap: 8px; margin-top: 14px; padding: 12px 26px; border-radius: 999px; text-decoration: none;
  font: 600 12px/1 system-ui, sans-serif; letter-spacing: .16em; text-transform: uppercase; color: #1b1206; background: linear-gradient(180deg, #ffe3a3, #e0a94f);
  box-shadow: 0 0 22px rgba(227,163,92,.35); }
.sh-close { position: absolute; top: max(18px, env(safe-area-inset-top)); right: 18px; display: inline-flex; align-items: center; gap: 6px; background: none; border: 0; cursor: pointer;
  font: 500 11px/1 system-ui, sans-serif; letter-spacing: .22em; text-transform: uppercase; color: rgba(244,230,200,.75); }
.sh-arrow { position: absolute; top: 46%; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; cursor: pointer;
  color: #f4e6c8; background: rgba(0,0,0,.25); border: 1px solid rgba(231,201,143,.4); }
.sh-arrow.left { left: max(12px, 3vw); } .sh-arrow.right { right: max(12px, 3vw); }
.sh-arrow:hover { border-color: #f1cf97; }
.sh-shade.big { height: 100%; } .sh-shade.big svg { height: 100%; }
@media (max-width: 640px) { .sh-hang { width: 62vw; scroll-snap-align: center; } .sh-row { scroll-padding: 0; padding: 0 19vw 30px; } .sh-slide { display: none; }
  .sh-big { height: min(50vh, 420px); } .sh-arrow { top: auto; bottom: 28px; } }
@media (prefers-reduced-motion: reduce) { .sh-objIn, .sh-sway, .sh-big, .sh-stage, .sh-tag, .sh-info { animation: none !important; } }
`;
