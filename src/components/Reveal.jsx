import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion, useRevealRef } from "../hooks/useMotion.js";

/**
 * Scroll-reveal wrapper. Renders any element with the `reveal` transition and
 * fades/slides it in the first time it enters the viewport. Safe without JS or
 * with reduced motion, where it is simply visible.
 */
export function Reveal({ as: Tag = "div", className = "", delay = 0, style, children, ...rest }) {
  const ref = useRevealRef();
  const mergedStyle = delay ? { ...style, "--reveal-delay": `${delay}ms` } : style;

  return (
    <Tag ref={ref} className={`reveal ${className}`.trim()} style={mergedStyle} {...rest}>
      {children}
    </Tag>
  );
}

/**
 * Counts from 0 to the target the first time it scrolls into view. Shows the
 * final number immediately when motion is reduced.
 */
export function CountUp({ value, duration = 1100, className = "" }) {
  const ref = useRef(null);
  const numeric = typeof value === "number" && Number.isFinite(value) ? value : 0;
  const [shown, setShown] = useState(() => (prefersReducedMotion() ? numeric : 0));

  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    if (prefersReducedMotion() || typeof IntersectionObserver === "undefined") {
      setShown(numeric);
      return undefined;
    }

    let frame = 0;
    let started = false;

    const run = () => {
      started = true;
      const begin = performance.now();
      const tick = (now) => {
        const progress = Math.min(1, (now - begin) / duration);
        const eased = 1 - Math.pow(1 - progress, 3);
        setShown(Math.round(numeric * eased));
        if (progress < 1) frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting && !started) {
            run();
            observer.disconnect();
          }
        }
      },
      { threshold: 0.3 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [numeric, duration]);

  return (
    <span ref={ref} className={className}>
      {shown.toLocaleString()}
    </span>
  );
}

/**
 * Splits text into words that rise in one after another. With `onLoad` the
 * animation begins immediately; otherwise it waits for the words block to
 * scroll into view (and plays at once with reduced motion or no JS).
 */
export function Words({ text, className = "", onLoad = false }) {
  const revealRef = useRevealRef();
  const words = String(text || "").split(/\s+/).filter(Boolean);
  const classes = `words ${onLoad ? "words-onload" : ""} ${className}`.trim();

  return (
    <span ref={onLoad ? undefined : revealRef} className={classes}>
      {words.map((word, index) => (
        <span key={`${word}-${index}`}>
          {index > 0 ? " " : null}
          <span className="word" style={{ "--i": index }}>
            {word}
          </span>
        </span>
      ))}
    </span>
  );
}
