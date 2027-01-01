"use client";

import { motion, MotionConfig, type HTMLMotionProps } from "motion/react";
import { useEffect, useRef, type ReactNode } from "react";

const ease = [0.23, 1, 0.32, 1] as const;

/** Wrap the app once so every animation respects the OS "reduce motion" setting. */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Fade-and-rise on first scroll into view. Content is in the HTML either way, so crawlers see it. */
export function Reveal({ delay = 0, y = 12, ...props }: HTMLMotionProps<"div"> & { delay?: number; y?: number }) {
  return (
    <motion.div
      initial={{ opacity: 0, y, filter: "blur(4px)" }}
      whileInView={{ opacity: 1, y: 0, filter: "blur(0px)" }}
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      transition={{ duration: 0.6, ease, delay }}
      {...props}
    />
  );
}

export function Stagger({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className}
      initial="hidden"
      whileInView="show"
      viewport={{ once: true, margin: "0px 0px -10% 0px" }}
      variants={{ hidden: {}, show: { transition: { staggerChildren: 0.06 } } }}
    >
      {children}
    </motion.div>
  );
}

export function StaggerItem(props: HTMLMotionProps<"div">) {
  return (
    <motion.div
      variants={{
        hidden: { opacity: 0, y: 14, filter: "blur(4px)" },
        show: { opacity: 1, y: 0, filter: "blur(0px)", transition: { duration: 0.5, ease } },
      }}
      {...props}
    />
  );
}

/** Words that rise out of a blur one after another. Every word is real text in the HTML. */
export function SplitReveal({
  text,
  delay = 0,
  className,
  shimmer = false,
}: {
  text: string;
  delay?: number;
  className?: string;
  /** A band of light that sweeps across the whole phrase on a loop. */
  shimmer?: boolean;
}) {
  const words = text.split(" ");
  const refs = useRef<(HTMLSpanElement | null)[]>([]);

  // Give every word the same gradient, positioned by where the word sits in the phrase, so
  // the band of light travels across the words as if they were one piece of text.
  useEffect(() => {
    if (!shimmer) return;
    const els = refs.current.filter((el): el is HTMLSpanElement => !!el);
    if (!els.length) return;
    const measure = () => {
      const boxes = els.map((el) => el.getBoundingClientRect());
      const left = Math.min(...boxes.map((b) => b.left));
      const width = Math.max(...boxes.map((b) => b.right)) - left;
      els.forEach((el, i) => {
        el.style.setProperty("--shimmer-x", `${(boxes[i].left - left).toFixed(1)}px`);
        el.style.setProperty("--shimmer-period", `${(width * 1.8).toFixed(1)}px`);
      });
    };
    measure();
    document.fonts?.ready.then(measure);
    const ro = new ResizeObserver(measure);
    if (els[0].parentElement?.parentElement?.parentElement) ro.observe(els[0].parentElement.parentElement.parentElement);
    return () => ro.disconnect();
  }, [shimmer]);

  return (
    <>
      {words.map((word, i) => (
        <span key={i}>
          <motion.span
            className="inline-block"
            initial={{ opacity: 0, y: "0.35em", filter: "blur(10px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            transition={{ duration: 0.8, ease, delay: delay + i * 0.06 }}
          >
            <span
              ref={(el) => {
                refs.current[i] = el;
              }}
              className={shimmer ? `text-shimmer ${className ?? ""}` : className}
            >
              {word}
            </span>
          </motion.span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}
