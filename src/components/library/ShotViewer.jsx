import { useCallback, useEffect, useRef, useState } from "react";

import { downloadBlob } from "../../lib/zip.js";
import { LINE_ENDS, SHAPES, lineEnds, lineShaft, shapePath, shapePreview } from "../../lib/shapes.js";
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
 * Editing tools.
 *
 * Coordinates are fractions of the upright picture, never pixels, so the same
 * numbers draw the preview and the exported file. Pen and highlighter keep
 * every point; shapes and lines only keep their two corners.
 */
const TOOLS = [
  { id: "crop", label: "Crop", icon: "crop" },
  { id: "pen", label: "Pen", icon: "pen" },
  { id: "marker", label: "Highlight", icon: "marker" },
  { id: "shape", label: "Shape", icon: "shape" },
  { id: "line", label: "Line", icon: "line" },
];

/** Marks that are defined by two corners rather than a freehand path. */
const TWO_POINT_TOOLS = new Set(["rect", "arrow", "shape", "line"]);

const COLORS = ["#bef264", "#fb7185", "#22d3ee", "#fbbf24", "#f8fafc", "#0f172a"];const WIDTHS = [
  { id: "thin", value: 0.005, label: "Thin" },
  { id: "mid", value: 0.009, label: "Medium" },
  { id: "thick", value: 0.016, label: "Thick" },
];

function paintStrokes(context, strokes, width, height) {
  const unit = Math.min(width, height);
  for (const stroke of strokes) {
    const points = stroke.points.map((point) => ({ x: point.x * width, y: point.y * height }));
    if (points.length === 0) continue;

    const from = points[0];
    const to = points[points.length - 1];
    const lineWidth = Math.max(1, stroke.width * unit);

    context.save();
    context.lineJoin = "round";
    context.lineCap = "round";
    context.strokeStyle = stroke.color;
    context.fillStyle = stroke.color;
    context.lineWidth = lineWidth;
    if (stroke.tool === "marker") context.globalAlpha = 0.3;

    if (stroke.tool === "shape" || stroke.tool === "rect") {
      // `rect` is the old name for the rectangle shape; a picture drawn with it
      // before the shape picker still opens with its box intact.
      const kind = stroke.tool === "rect" ? "rect" : stroke.shape || "rect";
      context.stroke(new Path2D(shapePath(kind, from.x, from.y, to.x - from.x, to.y - from.y)));
    } else if (stroke.tool === "line" || stroke.tool === "arrow") {
      // Old arrow marks keep their single fixed head.
      const ends =
        stroke.tool === "arrow" ? { start: "none", end: "arrow" } : stroke.ends || { start: "none", end: "arrow" };
      // The shaft is trimmed by its heads so a blunt stroke cannot show
      // through the tip; the heads themselves are filled shapes.
      const shaft = lineShaft(from, to, ends, lineWidth);
      context.beginPath();
      context.moveTo(shaft.x1, shaft.y1);
      context.lineTo(shaft.x2, shaft.y2);
      context.stroke();
      for (const decoration of lineEnds(from, to, ends, lineWidth)) {
        if (decoration.path) context.fill(new Path2D(decoration.path));
      }
    } else {
      context.beginPath();
      context.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i += 1) context.lineTo(points[i].x, points[i].y);
      context.stroke();
    }

    context.restore();
  }
}

/** Turning the picture must not leave the ink pointing at the old corner. */
function rotateStrokes(strokes) {
  return strokes.map((stroke) => ({
    ...stroke,
    points: stroke.points.map((point) => ({ x: 1 - point.y, y: point.x })),
  }));
}

/**
 * Crop, rotate and draw, one editor.
 *
 * The image sits on a base canvas and the ink on an overlay above it, so
 * dragging a line never re-decodes or re-draws the photo. On save, one
 * full-size canvas is built in the same order the visitor sees - upright image,
 * ink, then the crop rectangle - and that becomes the new screenshot.
 */
function ShotEditor({ shot, busy, onCancel, onSave }) {
  const baseRef = useRef(null);
  const overlayRef = useRef(null);
  const imageRef = useRef(null);
  const dragRef = useRef(null);
  const [ready, setReady] = useState(0);
  const [rotation, setRotation] = useState(0);
  const [crop, setCrop] = useState(null);
  const [drawing, setDrawing] = useState(null);
  const [tool, setTool] = useState("crop");
  const [color, setColor] = useState(COLORS[0]);
  const [width, setWidth] = useState(WIDTHS[1].value);
  const [shape, setShape] = useState("rect");
  const [ends, setEnds] = useState({ start: "none", end: "arrow" });
  const [strokes, setStrokes] = useState([]);
  const [active, setActive] = useState(null);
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

  const uprightSize = useCallback(() => {
    const image = imageRef.current;
    if (!image) return { width: 0, height: 0 };
    return rotation % 180 === 0
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : { width: image.naturalHeight, height: image.naturalWidth };
  }, [rotation]);

  // The picture itself: drawn once per rotation, never per pointer move.
  useEffect(() => {
    const canvas = baseRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;
    const { width: w, height: h } = uprightSize();
    if (!w || !h) return;

    canvas.width = w;
    canvas.height = h;
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, w, h);
    context.save();
    context.translate(w / 2, h / 2);
    context.rotate((rotation * Math.PI) / 180);
    context.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
    context.restore();
  }, [ready, rotation, uprightSize]);

  // The ink layer. Its size follows the picture, and it is redrawn alone while
  // a stroke is in progress.
  useEffect(() => {
    const canvas = overlayRef.current;
    const image = imageRef.current;
    if (!canvas || !image) return;
    const { width: w, height: h } = uprightSize();
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, w, h);
    paintStrokes(context, active ? [...strokes, active] : strokes, w, h);
  }, [ready, rotation, strokes, active, uprightSize]);

  const turn = () => {
    setRotation((value) => (value + 90) % 360);
    // Crop belongs to a particular orientation; the ink can rotate with it.
    setCrop(null);
    setStrokes((current) => rotateStrokes(current));
    setActive(null);
  };

  const pointOf = (event) => {
    const canvas = overlayRef.current;
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp01((event.clientX - rect.left) / rect.width),
      y: clamp01((event.clientY - rect.top) / rect.height),
    };
  };

  const onPointerDown = (event) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const point = pointOf(event);

    if (tool === "crop") {
      dragRef.current = point;
      setDrawing({ x: point.x, y: point.y, w: 0, h: 0 });
      return;
    }

    const mark = { tool, color, width, points: [point] };
    if (tool === "shape") mark.shape = shape;
    if (tool === "line") mark.ends = ends;
    setActive(mark);
  };

  const onPointerMove = (event) => {
    const point = pointOf(event);

    if (tool === "crop") {
      if (!dragRef.current) return;
      const start = dragRef.current;
      setDrawing({
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        w: Math.abs(point.x - start.x),
        h: Math.abs(point.y - start.y),
      });
      return;
    }

    setActive((current) => {
      if (!current) return current;
      if (TWO_POINT_TOOLS.has(current.tool)) {
        return { ...current, points: [current.points[0], point] };
      }
      return { ...current, points: [...current.points, point] };
    });
  };

  const onPointerUp = () => {
    if (tool === "crop") {
      if (!dragRef.current) return;
      dragRef.current = null;
      setDrawing((current) => {
        if (current && current.w > 0.02 && current.h > 0.02) setCrop(current);
        else setCrop(null);
        return null;
      });
      return;
    }

    setActive((current) => {
      if (!current) return null;
      const points = current.points;
      const usable = TWO_POINT_TOOLS.has(current.tool)
        ? points.length > 1 && Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y) > 0.01
        : points.length > 1;
      if (usable) setStrokes((existing) => [...existing, current]);
      return null;
    });
  };

  const result = (() => {
    const size = uprightSize();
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
      const { width: w, height: h } = uprightSize();

      // One full-size upright canvas, then the ink, then a crop out of it.
      const full = document.createElement("canvas");
      full.width = w;
      full.height = h;
      const fullContext = full.getContext("2d");
      fullContext.save();
      fullContext.translate(w / 2, h / 2);
      fullContext.rotate((rotation * Math.PI) / 180);
      fullContext.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2);
      fullContext.restore();
      paintStrokes(fullContext, strokes, w, h);

      const rect = crop || { x: 0, y: 0, w: 1, h: 1 };
      const sx = Math.min(w - 1, Math.round(rect.x * w));
      const sy = Math.min(h - 1, Math.round(rect.y * h));
      const sw = Math.max(1, Math.min(w - sx, Math.round(rect.w * w)));
      const sh = Math.max(1, Math.min(h - sy, Math.round(rect.h * h)));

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

  const selection = drawing || crop;
  const hint =
    tool === "crop"
      ? selection
        ? "Release to keep this crop."
        : "Drag on the picture to crop it."
      : tool === "pen"
        ? "Draw freely. Undo removes the last mark."
        : tool === "marker"
          ? "Drag across a line to highlight it."
          : tool === "shape"
            ? "Drag to draw the chosen shape."
            : "Drag from one end of the line to the other.";

  return (
    <div className="flex w-full max-w-4xl flex-col items-center gap-2.5">
      <div className="relative inline-flex max-h-[46vh] max-w-full select-none">
        <canvas
          ref={baseRef}
          className="block h-auto max-h-[46vh] w-auto max-w-full rounded-lg bg-slate-900/60 shadow-lg"
          aria-label="Screenshot being edited"
        />
        <canvas
          ref={overlayRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          className="absolute inset-0 h-full w-full cursor-crosshair touch-none rounded-lg"
          aria-label="Draw on the screenshot"
        />
        {selection ? (
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-lg">
            <div
              className="absolute border-2 border-dashed border-lime-300"
              style={{
                left: `${selection.x * 100}%`,
                top: `${selection.y * 100}%`,
                width: `${selection.w * 100}%`,
                height: `${selection.h * 100}%`,
                boxShadow: "0 0 0 100vmax rgba(2,6,23,0.62)",
              }}
            />
          </div>
        ) : null}
      </div>

      <p className="text-center text-[11.5px] text-slate-300/80">
        {hint} Result: {result.width} × {result.height}px
      </p>

      <div className="flex flex-wrap items-center justify-center gap-1" role="toolbar" aria-label="Editing tools">
        {TOOLS.map((entry) => (
          <button
            key={entry.id}
            type="button"
            onClick={() => setTool(entry.id)}
            aria-pressed={tool === entry.id}
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
              tool === entry.id
                ? "border-lime-300 bg-lime-300 text-slate-900"
                : "border-white/20 text-white hover:border-white/40"
            }`}
          >
            <Icon name={entry.icon} className="h-3.5 w-3.5" />
            {entry.label}
          </button>
        ))}
      </div>

      {tool !== "crop" ? (
        <>
          {tool === "shape" ? (
            <div className="flex flex-wrap items-center justify-center gap-1" role="group" aria-label="Shape">
              {SHAPES.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => setShape(entry.id)}
                  aria-pressed={shape === entry.id}
                  aria-label={entry.label}
                  title={entry.label}
                  className={`grid h-7 w-7 place-items-center rounded-md border transition ${
                    shape === entry.id
                      ? "border-lime-300 bg-lime-300 text-slate-900"
                      : "border-white/20 text-white hover:border-white/40"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="h-4 w-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d={shapePreview(entry.id)} />
                  </svg>
                </button>
              ))}
            </div>
          ) : null}

          {tool === "line" ? (
            <div className="flex flex-wrap items-center justify-center gap-2" role="group" aria-label="Line ends">
              {["start", "end"].map((which) => (
                <div key={which} className="flex items-center gap-1">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-slate-400">{which}</span>
                  {LINE_ENDS.map((end) => (
                    <button
                      key={end.id}
                      type="button"
                      onClick={() => setEnds((current) => ({ ...current, [which]: end.id }))}
                      aria-pressed={ends[which] === end.id}
                      aria-label={`${which === "start" ? "Start" : "End"}: ${end.label}`}
                      className={`rounded-md px-2 py-1 text-[11px] font-semibold transition ${
                        ends[which] === end.id ? "bg-white/20 text-white" : "text-slate-400 hover:text-white"
                      }`}
                    >
                      {end.label}
                    </button>
                  ))}
                </div>
              ))}
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-center gap-2">
          <div className="flex items-center gap-1" role="group" aria-label="Ink colour">
            {COLORS.map((swatch) => (
              <button
                key={swatch}
                type="button"
                onClick={() => setColor(swatch)}
                aria-label={`Colour ${swatch}`}
                aria-pressed={color === swatch}
                style={{ backgroundColor: swatch }}
                className={`h-[18px] w-[18px] rounded-full border transition ${
                  color === swatch ? "border-white ring-2 ring-white/40" : "border-white/25"
                }`}
              />
            ))}
          </div>
          <div className="flex items-center gap-1" role="group" aria-label="Ink width">
            {WIDTHS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setWidth(entry.value)}
                aria-pressed={width === entry.value}
                className={`rounded-md px-1.5 py-1 text-[11px] font-semibold transition ${
                  width === entry.value ? "bg-white/20 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setStrokes((current) => current.slice(0, -1))}
            disabled={!strokes.length}
            className="inline-flex items-center gap-1 rounded-md border border-white/20 px-2 py-1 text-[11.5px] font-semibold text-white transition hover:border-white/40 disabled:opacity-40"
          >
            <Icon name="undo" className="h-3 w-3" />
            Undo mark
          </button>
          <button
            type="button"
            onClick={() => setStrokes([])}
            disabled={!strokes.length}
            className="rounded-md px-2 py-1 text-[11.5px] font-semibold text-slate-400 transition hover:text-white disabled:opacity-40"
          >
            Clear
          </button>
          </div>
        </>
      ) : null}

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
        {index > 0 && !editing ? (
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

        {index < shots.length - 1 && !editing ? (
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
