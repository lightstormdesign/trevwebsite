import { useEffect, useRef } from "react";
// A fine film grain over the whole site (Soleil's): one small noise tile (trev-grain.webp: light and
// dark specks on transparent) repeated over the screen and jittered a few times a second. Plain
// see-through pixels, no blend mode: a blend mode over the whole screen made the phone re-blend every
// pixel of the page on every frame, which is what made Soleil's scroll world stutter.
// On the portal, TREV's face gets half the grain (a soft mask over the still frame; the tile jitters
// inside it).
// The tile is painted into a canvas (at up to 2x the screen's pixels): a canvas is kept as one picture, where a
// patterned element bigger than the screen was redrawn in tiles at full phone sharpness, tiles that ate the
// graphics memory some Android phones then ran short of (dropping pieces of the world).
export const FilmGrain = () => {
  const ref = useRef(null);
  useEffect(() => {
    const cv = ref.current; if (!cv) return undefined;
    const im = new Image(); let alive = true;
    const draw = () => {
      if (!alive || !im.complete || !im.naturalWidth) return;
      const s = Math.min(2, window.devicePixelRatio || 1), w = window.innerWidth + 128, h = Math.max(window.innerHeight, document.documentElement.clientHeight) + 128;
      cv.style.width = w + "px"; cv.style.height = h + "px"; cv.width = Math.ceil(w * s); cv.height = Math.ceil(h * s);
      const g = cv.getContext("2d"); g.setTransform(s * 128 / im.naturalWidth, 0, 0, s * 128 / im.naturalHeight, 0, 0);   // (the tile: 128px)
      g.fillStyle = g.createPattern(im, "repeat"); g.fillRect(0, 0, (w * im.naturalWidth) / 128, (h * im.naturalHeight) / 128);
    };
    im.onload = draw; im.src = "/trev-grain.webp";
    let t = 0; const onResize = () => { clearTimeout(t); t = setTimeout(draw, 150); };
    window.addEventListener("resize", onResize);
    return () => { alive = false; clearTimeout(t); window.removeEventListener("resize", onResize); };
  }, []);
  return (
    <div aria-hidden className="film-grain-frame">
      <canvas ref={ref} className="film-grain" />
    </div>
  );
};

export default FilmGrain;
