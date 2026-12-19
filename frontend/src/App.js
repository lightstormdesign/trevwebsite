import "@/App.css";
import { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import Home from "@/pages/Home";
import About from "@/pages/About";
import EPK from "@/pages/EPK";
import Contact from "@/pages/Contact";
import Music from "@/pages/Music";
import Tour from "@/pages/Tour";
import Community from "@/pages/Community";
import Shop from "@/pages/Shop";
import Gallery from "@/pages/Gallery";
import SmokingWithYoda from "@/pages/SmokingWithYoda";
import { TrackingPixel } from "@/components/site/TrackingPixel";
import { MusicHint } from "@/components/site/MusicHint";
import { captureUtm } from "@/utils/track";
import { GlowCursor } from "@/components/site/GlowCursor";
import { SacredGeometryField } from "@/components/site/SacredGeometryField";
import { WorldDim } from "@/components/site/WorldDim";
import { FilmGrain } from "@/components/site/FilmGrain";
import { Magnetic } from "@/components/site/Magnetic";
import { TapRipple } from "@/components/site/TapRipple";
import { RouteTint } from "@/components/site/RouteTint";
import { SunriseTransition } from "@/components/site/SunriseTransition";

// keep the campaign that brought them here (ManyChat's ?utm_source=...) before the first page move drops it from the address
captureUtm();

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [pathname]);
  return null;
}

// The journey pages (home + about) are full-screen paintings with their own lighting; the site-wide
// cursor dimming would sit on top of them.
function SiteDim() {
  const { pathname } = useLocation();
  return pathname === "/" || pathname === "/about" || pathname === "/smoking-with-yoda" || pathname === "/yoda" ? null : <WorldDim />;
}

function App() {
  return (
    <div className="App">
      <BrowserRouter>
        <ScrollToTop />
        <TrackingPixel />
        <SacredGeometryField />
        <SiteDim />
        <GlowCursor />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/epk" element={<EPK />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/music" element={<Music />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/tour" element={<Tour />} />
          <Route path="/community" element={<Community />} />
          <Route path="/shop" element={<Shop />} />
          <Route path="/smoking-with-yoda" element={<SmokingWithYoda />} />
          <Route path="/yoda" element={<SmokingWithYoda />} />
        </Routes>
        <SunriseTransition />
        <Magnetic />
        <TapRipple />
        <RouteTint />
        <FilmGrain />
        <MusicHint />
      </BrowserRouter>
    </div>
  );
}

export default App;
