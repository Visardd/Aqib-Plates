"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { HeroPlate } from "./hero-plate";
import { cn } from "@/lib/cn";

const CarScene = dynamic(() => import("./car-scene/scene"), { ssr: false });

const ease = [0.23, 1, 0.32, 1] as const;

// M4 colours. Metallics get metal flake; Alpine White is a solid, glossy paint.
const paints = [
  { name: "Sapphire Black", color: "#0d0e11", metalness: 0.6, roughness: 0.3 },
  { name: "Austin Yellow", color: "#d29c10", metalness: 0.55, roughness: 0.3 },
  { name: "Yas Marina Blue", color: "#2a7bc8", metalness: 0.55, roughness: 0.3 },
  { name: "Mineral Grey", color: "#575c63", metalness: 0.65, roughness: 0.3 },
  { name: "Alpine White", color: "#e6e6e3", metalness: 0.05, roughness: 0.2 },
];

function webglAvailable() {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

type Props = {
  registrations: string[];
  intro?: "drive" | "reveal";
  /** Let visitors type their own registration onto the car. */
  interactive?: boolean;
  /** "hero" fills its parent edge to edge; "card" is a framed viewer. */
  variant?: "hero" | "card";
  lift?: number;
  zoom?: number;
  className?: string;
};

/**
 * A real-time 3D car wearing the plate, rendered in the visitor's browser. Three.js loads
 * only after the page is idle, and the flat plate stays as the poster until it's ready,
 * so it costs nothing for search engines or first paint.
 */
export function CarShowcase({
  registrations,
  intro = "drive",
  interactive = true,
  variant = "card",
  lift = 0,
  zoom = 1,
  className,
}: Props) {
  const reduce = useReducedMotion() ?? false;
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [index, setIndex] = useState(0);
  const [custom, setCustom] = useState("");
  const [paint, setPaint] = useState(paints[0]);
  const [hint, setHint] = useState(true);
  const scroll = useRef(0);
  const box = useRef<HTMLDivElement>(null);
  const regs = registrations.length ? registrations : ["AQ1B PL8"];

  useEffect(() => {
    if (!webglAvailable()) return;
    const start = () => setLoad(true);
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(start, { timeout: 1500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(start, 600);
    return () => clearTimeout(id);
  }, []);

  // Cycle featured plates once the intro has played, unless someone has typed their own.
  useEffect(() => {
    if (!ready || reduce || custom || regs.length < 2) return;
    const id = setInterval(() => setIndex((i) => (i + 1) % regs.length), 4200);
    return () => clearInterval(id);
  }, [ready, reduce, custom, regs.length]);

  useEffect(() => {
    const onScroll = () => {
      const el = box.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      scroll.current = Math.min(Math.max(-r.top / r.height, 0), 1);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!ready) return;
    const id = setTimeout(() => setHint(false), 9000);
    return () => clearTimeout(id);
  }, [ready]);

  const onReady = useCallback(() => setTimeout(() => setReady(true), 120), []);
  const registration = custom.trim() || regs[index % regs.length];

  return (
    <div
      ref={box}
      className={cn(
        "relative isolate overflow-hidden bg-canvas",
        variant === "card" && "rounded-[28px] border border-line shadow-[0_40px_120px_-40px_rgb(253_208_0/0.18)]",
        className,
      )}
    >
      {/* Poster: the flat plate, until the 3D scene has its first frame. */}
      <AnimatePresence>
        {!ready && (
          <motion.div
            key="poster"
            className={cn("absolute inset-0 grid place-items-center px-[12%]", variant === "hero" && "items-end pb-[14%]")}
            exit={{ opacity: 0, scale: 0.96, filter: "blur(8px)" }}
            transition={{ duration: 0.7, ease }}
          >
            <div className="w-full max-w-xl">
              <HeroPlate registrations={regs} />
            </div>
            {load && (
              <div className="absolute bottom-6 left-1/2 h-px w-28 -translate-x-1/2 overflow-hidden bg-line">
                <div className="h-full w-1/2 animate-[loading_1.1s_ease-in-out_infinite] bg-accent/70" />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {load && (
        <motion.div
          className="absolute inset-0"
          initial={{ opacity: 0 }}
          animate={{ opacity: ready ? 1 : 0 }}
          transition={{ duration: 1.2, ease }}
        >
          <CarScene
            registration={registration}
            paint={paint}
            intro={intro}
            reducedMotion={reduce}
            onReady={onReady}
            scroll={scroll}
            lift={lift}
            zoom={zoom}
          />
        </motion.div>
      )}

      {/* Edges melt into the page */}
      {variant === "card" ? (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(120%_90%_at_50%_40%,transparent_55%,rgb(8_9_10/0.9)_100%)]"
        />
      ) : (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgb(8_9_10/0.85)_0%,transparent_38%,transparent_78%,rgb(8_9_10)_100%)]"
        />
      )}

      <AnimatePresence>
        {ready && hint && (
          <motion.p
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0, transition: { delay: 4.6, duration: 0.6, ease } }}
            exit={{ opacity: 0, transition: { duration: 0.3 } }}
            className={cn(
              "pointer-events-none absolute left-1/2",
              "-translate-x-1/2 rounded-full border border-line bg-canvas/60 px-3 py-1 text-[12px] text-fg-muted backdrop-blur-md",
              variant === "hero" ? "bottom-28 sm:bottom-20" : "top-4",
            )}
          >
            Drag to spin
          </motion.p>
        )}
      </AnimatePresence>

      {(
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={ready ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
          transition={{ duration: 0.7, ease, delay: ready && !reduce ? 4.2 : 0 }}
          className={cn(
            "absolute flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between",
            variant === "hero"
              ? "inset-x-0 bottom-5 mx-auto w-full max-w-[72rem] px-5 md:bottom-8 md:px-8"
              : "inset-x-3 bottom-3 sm:inset-x-4 sm:bottom-4",
            !ready && "pointer-events-none",
          )}
        >
          {interactive ? (
          <form
            className="flex items-center gap-1.5 rounded-2xl border border-line-strong bg-canvas/70 p-1.5 backdrop-blur-xl"
            onSubmit={(e) => e.preventDefault()}
          >
            <label htmlFor="try-reg" className="sr-only">
              Try any registration on the car
            </label>
            <input
              id="try-reg"
              value={custom}
              onChange={(e) => setCustom(e.target.value.toUpperCase().replace(/[^A-Z0-9 ]/g, "").slice(0, 8))}
              placeholder="TYPE YOUR REG"
              autoComplete="off"
              spellCheck={false}
              className="h-9 w-40 rounded-xl bg-plate-yellow px-3 text-center font-plate text-lg tracking-wider text-plate-ink placeholder:text-plate-ink/40 focus:outline-none sm:w-44"
            />
            <Link
              href="/plate-request"
              className="inline-flex h-9 items-center rounded-xl px-3 text-[13px] font-medium whitespace-nowrap text-fg transition-colors hover:bg-white/5"
            >
              {custom ? "Find me this plate →" : "Want a custom one? →"}
            </Link>
          </form>
          ) : (
            <span />
          )}
          <div
            role="radiogroup"
            aria-label="Paint colour"
            className="flex items-center gap-1.5 self-start rounded-2xl border border-line-strong bg-canvas/70 p-2 backdrop-blur-xl sm:self-auto"
          >
            {paints.map((p) => (
              <button
                key={p.name}
                type="button"
                role="radio"
                aria-checked={paint.name === p.name}
                aria-label={p.name}
                title={p.name}
                onClick={() => setPaint(p)}
                className={cn(
                  "size-6 rounded-full border border-white/20 transition-transform duration-200 ease-out hover:scale-110",
                  paint.name === p.name && "ring-2 ring-accent ring-offset-2 ring-offset-canvas",
                )}
                style={{ background: `radial-gradient(circle at 35% 30%, #ffffff55, transparent 45%), ${p.color}` }}
              />
            ))}
          </div>
        </motion.div>
      )}
    </div>
  );
}
