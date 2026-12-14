import { useEffect, useRef } from "react";
import { Navbar } from "@/components/site/Navbar";
import { mountStory } from "@/components/site/storyEngine";
import "@/components/site/journeyEngine.css";

// About: TREV's story on its own page (in the menu), a page at a time over the still painting of his world.
// (It used to sit at the bottom of the world on the homepage; the world now ends on the totems and the lion.)
export default function About() {
  const ref = useRef(null);
  useEffect(() => mountStory(ref.current), []);
  return (
    <>
      <Navbar />
      <div ref={ref} data-testid="about-page" />
    </>
  );
}
