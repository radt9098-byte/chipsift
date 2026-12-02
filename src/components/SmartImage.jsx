/**
 * Image that fades in, reports failures, and never reserves space for a broken
 * URL. Loaded lazily so a 100-card grid stays fast.
 */
import { useState } from "react";

import { fallbackGradient } from "../lib/format.js";

export function SmartImage({
  src,
  alt,
  seed = "",
  className = "",
  ratio = "aspect-[16/9]",
  eager = false,
  onFail,
}) {
  const [state, setState] = useState(src ? "loading" : "none");

  if (!src) {
    return (
      <div className={`${ratio} ${className} bg-gradient-to-br ${fallbackGradient(seed || alt)}`} aria-hidden="true" />
    );
  }

  return (
    <div className={`relative overflow-hidden ${ratio} ${className} bg-slate-200 dark:bg-slate-800`}>
      <div
        className={`absolute inset-0 bg-gradient-to-br ${fallbackGradient(seed || alt)} transition-opacity duration-500 ${
          state === "loaded" ? "opacity-0" : "opacity-100"
        }`}
        aria-hidden="true"
      />
      <img
        src={src}
        alt={alt}
        loading={eager ? "eager" : "lazy"}
        decoding="async"
        fetchPriority={eager ? "high" : "auto"}
        onLoad={() => setState("loaded")}
        onError={() => {
          setState("error");
          onFail?.();
        }}
        className={`h-full w-full object-cover transition-all duration-500 ${
          state === "loaded" ? "scale-100 opacity-100" : "scale-105 opacity-0"
        }`}
      />
    </div>
  );
}
