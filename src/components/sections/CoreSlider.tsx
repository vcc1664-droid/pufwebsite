"use client";

import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/motion/Reveal";
import { CONTAINER, SECTION_Y, STACK_GAP } from "@/constants/layout";
import { cn } from "@/lib/utils";
import pirImage from "../../../public/Home/PIR/WhatsApp Image 2026-11-25 at 17.24.51-100kb.jpeg";
import pufImage from "../../../public/Home/PIR/WhatsApp Image 2026-11-25 at 17.25.01-100kb.jpeg";

type Core = {
  name: string;
  body: string;
  href: string;
  image: { src: StaticImageData | string; alt: string };
};

const CORES: Core[] = [
  {
    name: "PUF",
    body: "PUF (rigid polyurethane foam, also called PUR) panels are used for cold rooms, chillers and freezers, food processing enclosures, insulated warehouse walls and roofs, modular cabins, and utility shelters.",
    href: "/products",
    image: {
      src: pufImage,
      alt: "Stack of PUF insulated panels on the factory floor",
    },
  },
  {
    name: "PIR",
    body: "PIR (rigid polyisocyanurate foam) panels are used in industrial roof and wall systems PIR (rigid polyisocyanurate foam) panels are used in industrial roof and wall systems pharmaceutical controlled environments, coldchain warehouses and freezer envelopes where the specification calls for a tested PIR panel configuration.",
    href: "/products",
    image: { src: pirImage, alt: "Stacks of PIR insulated roof panels beside a steel-framed building" },
  },
];

function ArrowButton({ direction, onClick }: { direction: "prev" | "next"; onClick: () => void }) {
  const isNext = direction === "next";

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={isNext ? "Next insulation core" : "Previous insulation core"}
      className={cn(
        "grid size-[max(40px,3.9cqw)] place-items-center rounded-[max(6px,0.6cqw)] transition-colors duration-200",
        isNext ? "bg-brand text-white hover:bg-black" : "bg-brand/10 text-black hover:bg-brand/20",
      )}
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className={cn("size-[45%]", !isNext && "rotate-180")}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M4 12h16M14 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/* Sizes (lg+) are cqw of the content width, measured from the Figma frame. */
export function CoreSlider() {
  const [index, setIndex] = useState(0);
  // Clamped so a stale index (e.g. kept by hot reload after a core is removed) can't crash the page.
  const core = CORES[Math.min(index, CORES.length - 1)];
  const track = useRef<HTMLDivElement>(null);
  const pinned = useRef<HTMLDivElement>(null);

  // Where the pinned block sticks: its content just under the header, or bottom-aligned when it is
  // taller than the screen. Scrolling through the pinned stretch steps through the cores.
  const pinTop = (pinEl: HTMLElement) => {
    const content = pinEl.firstElementChild as HTMLElement;
    const { paddingTop, paddingBottom } = getComputedStyle(content);
    const header = document.querySelector("header")?.offsetHeight ?? 0;
    return Math.min(
      header - parseFloat(paddingTop),
      window.innerHeight - pinEl.offsetHeight + parseFloat(paddingBottom),
    );
  };

  useEffect(() => {
    const trackEl = track.current;
    const pinEl = pinned.current;
    if (!trackEl || !pinEl) return;
    let frame = 0;

    const update = () => {
      frame = 0;
      const top = pinTop(pinEl);
      pinEl.style.top = `${top}px`;
      const travel = trackEl.offsetHeight - pinEl.offsetHeight;
      const progress =
        travel > 0 ? Math.min(1, Math.max(0, (top - trackEl.getBoundingClientRect().top) / travel)) : 0;
      setIndex(Math.min(CORES.length - 1, Math.floor(progress * CORES.length)));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };

    update();
    const observer = new ResizeObserver(onScroll);
    observer.observe(pinEl);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  // Arrows and tabs scroll to that core's stretch, so clicking and scrolling always agree.
  const goTo = (i: number) => {
    const trackEl = track.current;
    const pinEl = pinned.current;
    if (!trackEl || !pinEl) return setIndex(i);
    const travel = trackEl.offsetHeight - pinEl.offsetHeight;
    const trackTop = trackEl.getBoundingClientRect().top + window.scrollY;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({
      top: trackTop - pinTop(pinEl) + (travel * (i + 0.5)) / CORES.length,
      behavior: reduced ? "auto" : "smooth",
    });
  };
  const step = (delta: number) => goTo((index + delta + CORES.length) % CORES.length);

  return (
    <section aria-roledescription="carousel" aria-label="Insulation cores">
      <div ref={track}>
        <div ref={pinned} className="sticky bg-white">
          <div className={cn(CONTAINER, SECTION_Y)}>
            <div className="@container">
              <Reveal>
                <div className="flex justify-end gap-3 lg:gap-[1.5cqw]">
                  <ArrowButton direction="prev" onClick={() => step(-1)} />
                  <ArrowButton direction="next" onClick={() => step(1)} />
                </div>

                <div
                  className={cn(
                    STACK_GAP,
                    "flex flex-col gap-10 lg:flex-row lg:items-start lg:justify-between lg:gap-0",
                  )}
                >
                  <div className="lg:mt-[2cqw] lg:w-[34%]">
                    {/* Re-keyed so the copy rises in again on every change */}
                    <div key={core.name} aria-live="polite" className="animate-rise">
                      <h2 className="font-sans text-[36px] leading-[1.3] font-normal tracking-normal text-[#171717] lg:text-[50.1815px] lg:leading-[65.2359px]">
                        {core.name}
                      </h2>
                      <p className="mt-3 max-w-[24em] font-ui text-[15.5324px] leading-[23.2985px] font-normal tracking-normal text-[#696969] lg:mt-[0.8cqw]">
                        {core.body}
                      </p>
                    </div>

                    <div
                      role="tablist"
                      aria-label="Insulation core"
                      className={cn(STACK_GAP, "flex flex-wrap gap-2 lg:gap-[1cqw]")}
                    >
                      {CORES.map((c, i) => (
                        <button
                          key={c.name}
                          type="button"
                          role="tab"
                          aria-selected={i === index}
                          onClick={() => goTo(i)}
                          className={cn(
                            "rounded-[4px] px-[0.75em] py-[0.3em] font-ui text-[max(14px,1.4cqw)] leading-snug transition-colors duration-200",
                            i === index ? "bg-brand text-white" : "bg-brand/10 text-brand hover:bg-brand/20",
                          )}
                        >
                          {c.name}
                        </button>
                      ))}
                    </div>

                    <Link
                      href={core.href}
                      className={cn(
                        STACK_GAP,
                        "group relative isolate inline-flex items-center gap-[0.4em] overflow-hidden rounded-[max(6px,0.6cqw)] bg-brand px-[1.1em] py-[0.8em] font-ui text-[max(13px,1.05cqw)] leading-none text-white before:absolute before:inset-0 before:-z-10 before:origin-left before:scale-x-0 before:bg-black before:transition-transform before:duration-300 before:ease-out before:content-[''] hover:before:scale-x-100",
                      )}
                    >
                      Learn more
                      <svg
                        aria-hidden
                        viewBox="0 0 24 24"
                        className="size-[1em] transition-transform duration-200 group-hover:translate-x-0.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        <path d="m9 6 6 6-6 6" />
                      </svg>
                    </Link>
                  </div>

                  <div className="relative aspect-[417/289] overflow-hidden rounded-[max(10px,1.1cqw)] lg:w-[56.8%]">
                    {/* All photos stay mounted so each is already loaded when its core comes up */}
                    {CORES.map((c, i) => (
                      <Image
                        key={c.name}
                        src={c.image.src}
                        alt={c.image.alt}
                        fill
                        placeholder={typeof c.image.src === "string" ? "empty" : "blur"}
                        sizes="(min-width: 1024px) 50vw, 100vw"
                        aria-hidden={i !== index}
                        // The incoming photo fades in on top of the outgoing one, which stays fully
                        // visible underneath until the fade is done, so the background never shows
                        // through; a slight zoom settling to 1 makes the change feel fluid.
                        className={cn(
                          // Tailwind v4 `scale-*` sets the CSS `scale` property (not `transform`), so it's listed here.
                          "object-cover transition-[opacity,scale] duration-1200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none",
                          i === index ? "z-10 scale-100 opacity-100" : "z-0 scale-[1.06] opacity-0 delay-1200",
                        )}
                      />
                    ))}
                  </div>
                </div>

                <p
                  className={cn(
                    STACK_GAP,
                    "text-center font-ui text-[15.5324px] leading-[23.2985px] font-normal tracking-normal text-[#696969] lg:ml-auto lg:w-[56.8%]",
                  )}
                >
                  <span className="inline-block sm:whitespace-nowrap">Insulation selected around performance.</span>
                </p>
              </Reveal>
            </div>
          </div>
        </div>
        {/* Scroll room while the block is pinned: one stretch per extra core */}
        <div aria-hidden className="h-[120svh]" />
      </div>
    </section>
  );
}
