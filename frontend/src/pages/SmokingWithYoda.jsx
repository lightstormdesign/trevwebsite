import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import { Navbar } from "@/components/site/Navbar";
import { FORMSPREE_ENDPOINT, YODA_SONG_LINKS } from "@/data/site";

// "Smoking With Yoda": the single's landing page (trevworld.com/smoking-with-yoda, and /yoda for bios).
// The portal clip plays once, then hands off to its own last frame (the green tunnel), which keeps breathing
// behind the page: phones get it full screen; a desktop gets it in a tall panel beside the words.
// The copy is Yoda-speak, the sign-up posts to the site's Formspree (each number arrives by email, tagged).
const V = "/singles/smoking-with-yoda/smoking-with-yoda.mp4?v=1";
const POSTER = "/singles/smoking-with-yoda/smoking-with-yoda-poster.jpg?v=1";
const PORTAL = "/singles/smoking-with-yoda/smoking-with-yoda-portal.jpg?v=1";

function Portal({ framed = false }) {
  const ref = useRef(null);
  const [through, setThrough] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    // Low Power Mode or a refused autoplay: straight to the portal
    const t = setTimeout(() => { if (v.paused || v.currentTime === 0) setThrough(true); }, 2500);
    v.play().catch(() => setThrough(true));
    return () => clearTimeout(t);
  }, []);
  return (
    <div className={`yoda-portal ${framed ? "framed" : ""} ${through ? "through" : ""}`} aria-hidden="true">
      <img className="yoda-portal-still" src={PORTAL} alt="" />
      <video ref={ref} className="yoda-portal-video" src={V} poster={POSTER} muted playsInline autoPlay preload="auto" onEnded={() => setThrough(true)} />
    </div>
  );
}

function TextSignup() {
  const [phone, setPhone] = useState("");
  const [state, setState] = useState("idle");   // idle | sending | done | error
  const digits = phone.replace(/\D/g, "");
  const ok = digits.length >= 10 && digits.length <= 15;
  const submit = async (e) => {
    e.preventDefault();
    if (!ok || state === "sending") return;
    setState("sending");
    const fd = new FormData(e.currentTarget);
    fd.set("phone", phone);
    fd.set("source", "Smoking With Yoda page");
    fd.set("_subject", "New text signup: Smoking With Yoda");
    try {
      const res = await fetch(FORMSPREE_ENDPOINT, { method: "POST", headers: { Accept: "application/json" }, body: fd });
      setState(res.ok ? "done" : "error");
    } catch (err) {
      setState("error");
    }
  };
  if (state === "done") {
    return (
      <div className="yoda-card text-center" role="status">
        <p className="yoda-h2">Strong with this one, the Force is.</p>
        <p className="yoda-body mt-3">On the list, you are. Watch your phone, you should.</p>
      </div>
    );
  }
  return (
    <form className="yoda-card" onSubmit={submit} data-testid="yoda-signup">
      <p className="yoda-eyebrow">The transmission list</p>
      <h2 className="yoda-h2 mt-3">May the Texts Be With You</h2>
      <p className="yoda-body mt-3">
        Your number, leave here. New music, secret drops and transmissions from a galaxy not so far away, receive you will.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <label className="sr-only" htmlFor="yoda-phone">Your phone number</label>
        <input
          id="yoda-phone"
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="Your number"
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          className="yoda-input"
          required
        />
        <input type="text" name="_gotcha" tabIndex={-1} autoComplete="off" className="hidden" aria-hidden="true" />
        <button type="submit" className="yoda-btn" disabled={!ok || state === "sending"}>
          {state === "sending" ? "Sending…" : "Join the Order"}
        </button>
      </div>
      {state === "error" && <p className="yoda-body mt-3 text-[#ffb4a8]">A disturbance in the Force, there was. Again, try you must.</p>}
      <p className="yoda-fine mt-4">
        By joining, texts from TREV you agree to receive. Msg &amp; data rates may apply. Reply STOP to unsubscribe, anytime. Shared, your number never is.
      </p>
    </form>
  );
}

export default function SmokingWithYoda() {
  useEffect(() => {
    const before = document.title;
    document.title = "Smoking With Yoda · TREV";
    return () => { document.title = before; };
  }, []);
  return (
    <div className="yoda-page relative min-h-screen">
      <div className="yoda-ambient" aria-hidden="true" />
      <div className="yoda-phoneStage"><Portal /></div>
      <Navbar />
      <main className="yoda-main relative z-10">
        <div className="yoda-deskPanel"><Portal framed /></div>
        <div className="yoda-content">
          <p className="yoda-eyebrow">An interlude by TREV</p>
          <h1 className="yoda-title">Smoking With Yoda</h1>
          <p className="yoda-lede">Out now, it is. Press play, you must.</p>

          <div className="mt-8">
            <p className="yoda-eyebrow">Listen, you will</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              {YODA_SONG_LINKS.map((l, i) => (
                <a key={l.label} href={l.href} target="_blank" rel="noopener noreferrer" data-testid="yoda-link"
                  className={`yoda-link${YODA_SONG_LINKS.length % 2 && i === YODA_SONG_LINKS.length - 1 ? " col-span-2" : ""}`}>
                  {l.label} <ArrowUpRight size={14} />
                </a>
              ))}
            </div>
            <p className="yoda-quote mt-4">Do. Or do not. There is no skip.</p>
          </div>

          <div className="mt-10"><TextSignup /></div>

          <p className="mt-10 text-center">
            <Link to="/" className="yoda-back">Return to the Kingdom, you may →</Link>
          </p>
        </div>
      </main>
    </div>
  );
}
