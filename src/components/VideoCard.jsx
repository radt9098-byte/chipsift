import { useEffect, useState } from "react";

import { compactNumber, relativeTime } from "../lib/format.js";
import { youtubeIdOf } from "../lib/youtube.js";
import { Icon } from "./Icon.jsx";
import { BookmarkButton } from "./ui.jsx";

/**
 * YouTube card.
 *
 * The thumbnail is only a link to a player — nothing from YouTube loads until
 * the visitor actually presses play, and then it is the privacy-friendly
 * youtube-nocookie embed. The card itself never autoplays.
 */
export function VideoCard({ item, isSaved, onToggleSaved, eager = false }) {
  const [playing, setPlaying] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const videoId = item.videoId || youtubeIdOf(item.url);
  const thumb = item.image || (videoId ? `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg` : "");

  return (
    <>
      <article className="group flex h-full flex-col overflow-hidden rounded-xl border border-slate-200 bg-white transition duration-200 hover:-translate-y-0.5 hover:border-indigo-400/50 hover:shadow-lift dark:border-white/10 dark:bg-slate-900/50 dark:hover:border-indigo-300/30">
        <button
          type="button"
          onClick={() => setPlaying(true)}
          className="relative block w-full text-left"
          aria-label={`Play ${item.title}`}
        >
          <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
            {thumb && !thumbFailed ? (
              <img
                src={thumb}
                alt=""
                loading={eager ? "eager" : "lazy"}
                decoding="async"
                onError={() => setThumbFailed(true)}
                className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-slate-800 to-slate-900">
                <Icon name="play" className="h-8 w-8 text-white/40" />
              </div>
            )}
            <span className="absolute inset-0 bg-gradient-to-t from-slate-950/50 via-transparent to-transparent" />
            <span className="absolute inset-0 flex items-center justify-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow-lg transition group-hover:scale-105 group-hover:bg-white">
                <Icon name="play" className="ml-0.5 h-5 w-5" />
              </span>
            </span>
          </div>
        </button>

        <div className="flex flex-1 flex-col gap-1.5 p-3.5">
          <div className="flex items-start gap-2">
            <button
              type="button"
              onClick={() => setPlaying(true)}
              className="min-w-0 flex-1 text-left"
            >
              <h3 className="clamp-2 text-[13.5px] font-semibold leading-snug text-slate-900 transition group-hover:text-indigo-600 dark:text-white dark:group-hover:text-indigo-300">
                {item.title}
              </h3>
            </button>
            <BookmarkButton
              active={isSaved}
              onClick={onToggleSaved}
              label={item.title}
              className="-mt-0.5 -mr-0.5 h-7 w-7"
            />
          </div>

          <p className="text-[11.5px] font-medium text-slate-500 dark:text-slate-400">
            {item.source}
          </p>

          <div className="mt-auto flex items-center gap-2 pt-1 text-[11px] text-slate-400 dark:text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Icon name="eye" className="h-3 w-3" />
              {compactNumber(item.views)} views
            </span>
            <span className="ml-auto whitespace-nowrap">{relativeTime(item.publishedAt)}</span>
          </div>
        </div>
      </article>

      {playing ? <VideoPlayer item={item} onClose={() => setPlaying(false)} /> : null}
    </>
  );
}

/**
 * Modal player. Closing it unmounts the iframe, which is the only reliable way
 * to stop playback without loading the YouTube JS API.
 */
function VideoPlayer({ item, onClose }) {
  const videoId = item.videoId || youtubeIdOf(item.url);
  const embed =
    item.embedUrl ||
    (videoId ? `https://www.youtube-nocookie.com/embed/${videoId}` : item.url);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 px-3 py-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={item.title}
    >
      <button type="button" className="absolute inset-0 cursor-default" aria-label="Close player" onClick={onClose} />
      <div className="relative w-full max-w-3xl">
        <div className="mb-2 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="clamp-2 text-[13.5px] font-semibold text-white">{item.title}</p>
            <p className="mt-0.5 text-[11.5px] text-slate-400">
              {item.source}
              <span className="mx-1.5 text-slate-600">/</span>
              Opens on youtube-nocookie.com
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            aria-label="Close player"
          >
            <Icon name="close" className="h-4 w-4" />
          </button>
        </div>

        <div className="overflow-hidden rounded-xl border border-white/10 bg-black shadow-2xl">
          <iframe
            src={`${embed}?autoplay=1&rel=0`}
            title={item.title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="aspect-video w-full"
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-slate-400">
          <a
            href={item.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-white/90 transition hover:text-white"
          >
            Watch on YouTube
            <Icon name="external" className="h-3 w-3" />
          </a>
          <span>{compactNumber(item.views)} views</span>
          <span className="text-slate-600">/</span>
          <span>{relativeTime(item.publishedAt)}</span>
          <span className="ml-auto hidden text-slate-500 sm:inline">{item.source}</span>
        </div>
      </div>
    </div>
  );
}

/** Seconds to "12:04" or "1:02:33". */
export function formatDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const pad = (value) => String(value).padStart(2, "0");
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}
