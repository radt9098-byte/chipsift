import { useCallback, useEffect, useRef, useState } from "react";

import { downloadBlob } from "../../lib/zip.js";
import { Icon } from "../Icon.jsx";

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function fileNameOf(shot) {
  const name = String(shot?.fileName || "").trim();
  if (name) return /\.(png|jpe?g|webp|gif)$/i.test(name) ? name : `${name}.png`;
  return `chipsift-${shot?.id || "screenshot"}.png`;
}

function useObjectUrl(blob) {
  const [url, setUrl] = useState("");

  useEffect(() => {
    if (!blob) {
      setUrl("");
      return undefined;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);

  return url;
}

/**
 * Crop and rotate, one canvas.
 *
 * Rotation is applied to a canvas at the image's full resolution, and the crop
 * rectangle is kept as fractions of that canvas, so the same numbers work for
 * the preview and for the exported file. Nothing here touches the library; the
 * page saves the result and owns the toast and the undo record.
 */
function ShotEditor({ shot, busy, onCancel, onSave }) {
  const canvasRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const [ready, setReady] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!shot?.image) return undefined;
    let cancelled = false;
    const url = URL.createObjectURL(shot.image);
    const image = new Image();
    setError("");
    image.onload = () => {
      if (cancelled) return;
      imageRef.current = image;
      setReady((value) => value + 1);
    };
    image.onerror = () => {
      if (!cancelled) setError("This image could not be opened for editing.");
    };
    image.src = url;
    return () => {
      cancelled = true;
      imageRef.current = null;
      URL.revokeObjectURL(url);
    };
  }, [shot?.image]);

  const rotatedSize = useCallback(
    (source) => {
      const image = imageRef.current;
      if (!image) return { width: 0, height: 0 };
      return rotation % 180 === 0
        ? { width: image.naturalWidth, height: image.naturalHeight }
        : { width: image.naturalHeight, height: image.naturalWidth };
    },
    [rotation],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;
    const { width, height } = rotatedSize();
    if (!width || !height) return;

    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);
    context.save();
    context.translate(width / 2, height / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    context.restore();
  }, [ready, rotation, rotatedSize]);

  const turn = () => {
    setRotation((value) => (value + 90) % 360);
    // Crop coordinates belong to a particular orientation; carrying them across
    // a quarter turn would silently select a different part of the picture.
    setCrop(null);
    setDrawing(null);
  };

  const pointOf = (event) => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    const point = pointOf(event);
    dragRef.current = point;
    setDrawing({ x: point.x, y: point.y, w: 0, h: 0 });
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event) => {
    if (!dragRef.current) return;
    const point = pointOf(event);
    const start = dragRef.current;
    setDrawing({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      w: Math.abs(point.x - start.x),
      h: Math.abs(point.y - start.y),
    });
  };

  const onPointerUp = () => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDrawing((current) => {
      if (current && current.w > 0.02 && current.h > 0.02) setCrop(current);
      else setCrop(null);
      return null;
    });
  };

  const result = (() => {
    const size = rotatedSize();
    const rect = crop || { x: 0, y: 0, w: 1, h: 1 };
    return {
      width: Math.max(1, Math.round(size.width * rect.w)),
      height: Math.max(1, Math.round(size.height * rect.h)),
    };
  })();

  const save = async () => {
    const image = imageRef.current;
    if (!image) return;
    setError("");
    try {
      const { width, height } = rotatedSize();

      // One full-size upright canvas, then a crop out of it. Doing the crop in
      // the same transform as the rotation is where sign errors come from.
      const full = document.createElement("canvas");
      full.width = width;
      full.height = height;
      const fullContext = full.getContext("2d");
      fullContext.translate(width / 2, height / 2);
      fullContext.rotate((rotation * Math.PI) / 180);
      fullContext.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);

      const rect = crop || { x: 0, y: 0, w: 1, h: 1 };
      const sx = Math.min(width - 1, Math.round(rect.x * width));
      const sy = Math.min(height - 1, Math.round(rect.y * height));
      const sw = Math.max(1, Math.min(width - sx, Math.round(rect.w * width)));
      const sh = Math.max(1, Math.min(height - sy, Math.round(rect.h * height)));

      const output = document.createElement("canvas");
      output.width = sw;
      output.height = sh;
      output.getContext("2d").drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);

      const blob = await new Promise((resolve) => output.toBlob(resolve, "image/png"));
      if (!blob) throw new Error("The edited image could not be created.");
      await onSave(blob, { width: sw, height: sh });
    } catch (cause) {
      setError(cause?.message || "The edit could not be saved.");
    }
  };

  const active = drawing || crop;

  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-3">
      <div className="relative inline-flex max-h-[56vh] max-w-full select-none">
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="block h-auto max-h-[56vh] w-auto max-w-full cursor-crosshair touch-none rounded-lg bg-slate-900/60 shadow-lg"
          aria-label="Crop preview"
        />
        {active ? (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
            <div
              className="absolute border-2 border-dashed border-lime-300"
              style={{
                left: `${active.x * 100}%`,
                top: `${active.y * 100}%`,
                width: `${active.w * 100}%`,
                height: `${active.h * 100}%`,
                boxShadow: "0 0 0 100vmax rgba(2,6,23,0.62)",
              }}
            />
          </div>
        ) : null}
      </div>

      <p className="text-center text-[11.5px] text-slate-300/80">
        {active ? "Release to keep this crop." : "Drag on the picture to crop it. Rotate first if the page was sideways."}{" "}
        Result: {result.width} × {result.height}px
      </p>

      <div className="flex flex-wrap items-center justify-center gap-2">
        <button
          type="button"
          onClick={turn}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-2 text-[12.5px] font-semibold text-white transition hover:border-white/40"
        >
          <Icon name="rotate" className="h-3.5 w-3.5" />
          Rotate
        </button>
        {crop ? (
          <button
            type="button"
            onClick={() => setCrop(null)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/20 px-3 py-2 text-[12.5px] font-semibold text-white transition hover:border-white/40"
          >
            <Icon name="crop" className="h-3.5 w-3.5" />
            Reset crop
          </button>
        ) : null}
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg px-3 py-2 text-[12.5px] font-semibold text-slate-300 transition hover:text-white"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={save}
          disabled={busy}
          className="rounded-lg bg-lime-300 px-3.5 py-2 text-[12.5px] font-bold text-slate-900 transition hover:bg-lime-200 disabled:opacity-60"
        >
          {busy ? "Saving…" : "Save changes"}
        </button>
      </div>

      {error ? <p className="text-[12px] font-medium text-rose-300">{error}</p> : null}
    </div>
  );
}

export function ShotViewer({ shots, startId, folders, onClose, onSave, onDelete, onMove }) {
  const [currentId, setCurrentId] = useState(startId);
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const index = Math.max(
    0,
    shots.findIndex((entry) => entry.id === currentId),
  );
  const shot = shots[index] || null;
  const url = useObjectUrl(shot?.image);

  const go = useCallback(
    (step) => {
      const target = shots[index + step];
      if (!target) return;
      setCurrentId(target.id);
      setEditing(false);
      setConfirmDelete(false);
      setError("");
    },
    [index, shots],
  );

  useEffect(() => {
    if (!shot) onClose();
  }, [shot, onClose]);

  useEffect(() => {
    const onKey = (event) => {
      if (event.key === "Escape") {
        if (editing) setEditing(false);
        else onClose();
        return;
      }
      if (editing) return;
      if (event.key === "ArrowLeft") go(-1);
      if (event.key === "ArrowRight") go(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, go, onClose]);

  if (!shot) return null;

  const download = () => downloadBlob(shot.image, fileNameOf(shot));

  const save = async (blob, size) => {
    setSaving(true);
    setError("");
    try {
      await onSave(shot, blob, size);
      setEditing(false);
    } catch (cause) {
      setError(cause?.message || "The screenshot could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[55] flex flex-col bg-slate-950/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Screenshot viewer"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <header className="flex items-center gap-3 border-b border-white/10 px-3 py-2.5 sm:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/10 text-cyan-300">
          <Icon name="image" className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold text-white">{shot.title || "Screenshot"}</p>
          <p className="truncate text-[11px] text-slate-400">
            {shot.url ? hostOf(shot.url) : "Saved screenshot"}
            {shot.editedAt ? " · edited" : ""}
          </p>
        </div>
        <span className="hidden rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-slate-300 sm:inline">
          {index + 1} / {shots.length}
        </span>
        <button
          type="button"
          onClick={download}
          className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[12px] font-semibold text-white transition hover:border-white/35"
        >
          <span className="flex items-center gap-1.5">
            <Icon name="download" className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Download</span>
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close viewer"
          className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 transition hover:bg-white/10 hover:text-white"
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </header>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 py-3 sm:px-16">
        {index > 0 ? (
          <button
            type="button"
            onClick={() => go(-1)}
            aria-label="Previous screenshot"
            className="absolute left-1 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:left-4"
          >
            <Icon name="chevron-left" className="h-5 w-5" />
          </button>
        ) : null}

        {editing ? (
          <ShotEditor shot={shot} busy={saving} onCancel={() => setEditing(false)} onSave={save} />
        ) : (
          <img
            src={url}
            alt={shot.title || "Screenshot"}
            className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
            onDoubleClick={() => setEditing(true)}
          />
        )}

        {index < shots.length - 1 ? (
          <button
            type="button"
            onClick={() => go(1)}
            aria-label="Next screenshot"
            className="absolute right-1 z-10 flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-white transition hover:bg-white/20 sm:right-4"
          >
            <Icon name="chevron-right" className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <footer className="border-t border-white/10 px-3 py-2.5 sm:px-5">
        {confirmDelete ? (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-between">
            <p className="text-[12.5px] font-medium text-rose-200">
              Delete this screenshot from this browser? You can undo it for a few seconds.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="rounded-lg px-3 py-1.5 text-[12px] font-semibold text-slate-300 hover:text-white"
              >
                Keep it
              </button>
              <button
                type="button"
                onClick={() => {
                  const record = shot;
                  onClose();
                  onDelete(record);
                }}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-[12px] font-bold text-white transition hover:bg-rose-400"
              >
                Delete
              </button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-between">
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <button
                type="button"
                onClick={() => setEditing(true)}
                disabled={editing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[12px] font-semibold text-white transition hover:border-white/35 disabled:opacity-40"
              >
                <Icon name="pencil" className="h-3.5 w-3.5" />
                Edit
              </button>

              <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-2.5 py-1.5 text-[12px] font-semibold text-white">
                <Icon name="folder" className="h-3.5 w-3.5 text-amber-300" />
                <span className="sr-only">Move to folder</span>
                <select
                  value={shot.folderId}
                  onChange={(event) => onMove(shot, event.target.value)}
                  className="max-w-[10rem] bg-transparent text-[12px] font-semibold text-white outline-none [&>option]:text-slate-900"
                >
                  {folders.map((folder) => (
                    <option key={folder.id} value={folder.id}>
                      {folder.name}
                    </option>
                  ))}
                </select>
              </label>

              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] font-semibold text-slate-400 transition hover:text-rose-300"
              >
                <Icon name="trash" className="h-3.5 w-3.5" />
                Delete
              </button>
            </div>

            <p className="text-[11px] text-slate-500">
              {shots.length > 1 ? "Use ← → to move between screenshots · Esc closes" : "Esc closes"}
            </p>
          </div>
        )}
        {error ? <p className="mt-2 text-center text-[12px] font-medium text-rose-300">{error}</p> : null}
      </footer>
    </div>
  );
}
