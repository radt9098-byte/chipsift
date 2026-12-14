/**
 * Shape and line geometry, shared by the screenshot editor.
 *
 * Every shape is returned as an SVG path string in pixel coordinates. That one
 * format draws in both places that need it: the editor overlay (SVG) and the
 * exported canvas (`new Path2D(d)`), so the preview and the saved file can never
 * disagree about where a corner is.
 *
 * The extension carries its own copy of these formulas in lib/overlay.js - it is
 * loaded unpacked and cannot import from the site - and the two are kept in step
 * by the shape tests.
 */

/** The basic-shape set, named the way an office drawing toolbar names them. */
export const SHAPES = [
  { id: "rect", label: "Rectangle" },
  { id: "round", label: "Rounded" },
  { id: "ellipse", label: "Ellipse" },
  { id: "triangle", label: "Triangle" },
  { id: "diamond", label: "Diamond" },
  { id: "pentagon", label: "Pentagon" },
  { id: "hexagon", label: "Hexagon" },
  { id: "star", label: "Star" },
  { id: "arrow", label: "Block arrow" },
];

/** How either end of a line may finish. */
export const LINE_ENDS = [
  { id: "none", label: "Plain" },
  { id: "arrow", label: "Arrow" },
  { id: "dot", label: "Dot" },
];

const round = (value) => Math.round(value * 100) / 100;

/** A closed polygon through points on an ellipse inscribed in the box. */
function polygonPath(cx, cy, rx, ry, sides, startDeg) {
  const points = [];
  for (let i = 0; i < sides; i += 1) {
    const angle = ((startDeg + (360 / sides) * i) * Math.PI) / 180;
    points.push(`${round(cx + rx * Math.cos(angle))} ${round(cy + ry * Math.sin(angle))}`);
  }
  return `M ${points.join(" L ")} Z`;
}

/** A five-pointed star: alternating outer and inner points. */
function starPath(cx, cy, rx, ry) {
  const points = [];
  for (let i = 0; i < 10; i += 1) {
    const angle = ((-90 + 36 * i) * Math.PI) / 180;
    const scale = i % 2 === 0 ? 1 : 0.4;
    points.push(`${round(cx + rx * scale * Math.cos(angle))} ${round(cy + ry * scale * Math.sin(angle))}`);
  }
  return `M ${points.join(" L ")} Z`;
}

/**
 * The outline of one basic shape, inside the rectangle a drag described.
 *
 * @param {string} kind one of SHAPES ids
 */
export function shapePath(kind, x, y, w, h) {
  const left = Math.min(x, x + w);
  const top = Math.min(y, y + h);
  const width = Math.abs(w);
  const height = Math.abs(h);
  const cx = left + width / 2;
  const cy = top + height / 2;
  const rx = width / 2;
  const ry = height / 2;

  switch (kind) {
    case "round": {
      const r = Math.min(width, height) * 0.18;
      return [
        `M ${round(left + r)} ${round(top)}`,
        `H ${round(left + width - r)}`,
        `A ${round(r)} ${round(r)} 0 0 1 ${round(left + width)} ${round(top + r)}`,
        `V ${round(top + height - r)}`,
        `A ${round(r)} ${round(r)} 0 0 1 ${round(left + width - r)} ${round(top + height)}`,
        `H ${round(left + r)}`,
        `A ${round(r)} ${round(r)} 0 0 1 ${round(left)} ${round(top + height - r)}`,
        `V ${round(top + r)}`,
        `A ${round(r)} ${round(r)} 0 0 1 ${round(left + r)} ${round(top)}`,
        "Z",
      ].join(" ");
    }
    case "ellipse":
      return [
        `M ${round(left)} ${round(cy)}`,
        `A ${round(rx)} ${round(ry)} 0 1 1 ${round(left + width)} ${round(cy)}`,
        `A ${round(rx)} ${round(ry)} 0 1 1 ${round(left)} ${round(cy)}`,
        "Z",
      ].join(" ");
    case "triangle":
      return `M ${round(cx)} ${round(top)} L ${round(left + width)} ${round(top + height)} L ${round(left)} ${round(top + height)} Z`;
    case "diamond":
      return `M ${round(cx)} ${round(top)} L ${round(left + width)} ${round(cy)} L ${round(cx)} ${round(top + height)} L ${round(left)} ${round(cy)} Z`;
    case "pentagon":
      return polygonPath(cx, cy, rx, ry, 5, -90);
    case "hexagon":
      return polygonPath(cx, cy, rx, ry, 6, 0);
    case "star":
      return starPath(cx, cy, rx, ry);
    case "arrow": {
      // A block arrow pointing right: a shaft with a head, like Word's.
      const notch = left + width * 0.6;
      return [
        `M ${round(left)} ${round(top + height * 0.28)}`,
        `H ${round(notch)}`,
        `V ${round(top)}`,
        `L ${round(left + width)} ${round(cy)}`,
        `L ${round(notch)} ${round(top + height)}`,
        `V ${round(top + height * 0.72)}`,
        `H ${round(left)}`,
        "Z",
      ].join(" ");
    }
    case "rect":
    default:
      return `M ${round(left)} ${round(top)} H ${round(left + width)} V ${round(top + height)} H ${round(left)} Z`;
  }
}

/**
 * A line's two ends, as decoration plus how far the shaft must stop short.
 *
 * `size` is roughly the stroke width the shape should read at; heads scale with
 * it so a thick line gets a thick head. Returns an array of
 * `{ kind, path, inset, start }` - `inset` is the distance from the tip the
 * shaft must give up, which is zero for a plain end.
 */
export function lineEnds(from, to, ends = {}, size = 3) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const head = Math.max(8, size * 3.4);
  const output = [];

  const decorate = (kind, tip, direction) => {
    if (kind === "arrow") {
      const base = {
        x: tip.x - Math.cos(direction) * head,
        y: tip.y - Math.sin(direction) * head,
      };
      const half = head * 0.42;
      const left = {
        x: base.x + Math.cos(direction + Math.PI / 2) * half,
        y: base.y + Math.sin(direction + Math.PI / 2) * half,
      };
      const right = {
        x: base.x + Math.cos(direction - Math.PI / 2) * half,
        y: base.y + Math.sin(direction - Math.PI / 2) * half,
      };
      output.push({
        kind,
        path: `M ${round(tip.x)} ${round(tip.y)} L ${round(left.x)} ${round(left.y)} L ${round(right.x)} ${round(right.y)} Z`,
        inset: head * 0.72,
      });
      return;
    }
    if (kind === "dot") {
      const r = Math.max(3, size * 1.15);
      output.push({
        kind,
        path: `M ${round(tip.x - r)} ${round(tip.y)} A ${round(r)} ${round(r)} 0 1 1 ${round(tip.x + r)} ${round(tip.y)} A ${round(r)} ${round(r)} 0 1 1 ${round(tip.x - r)} ${round(tip.y)} Z`,
        inset: r * 0.9,
      });
      return;
    }
    output.push({ kind: "none", path: "", inset: 0 });
  };

  // The end decoration sits at `to` pointing forwards; the start one sits at
  // `from` pointing backwards along the same line.
  decorate(ends.end || "none", to, angle);
  decorate(ends.start || "none", from, angle + Math.PI);
  return output;
}

/** The short stroke between two ends, trimmed by the heads sitting on it. */
export function lineShaft(from, to, ends = {}, size = 3) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  const decorations = lineEnds(from, to, ends, size);
  const startInset = decorations[1]?.inset || 0;
  const endInset = decorations[0]?.inset || 0;
  return {
    x1: round(from.x + Math.cos(angle) * startInset),
    y1: round(from.y + Math.sin(angle) * startInset),
    x2: round(to.x - Math.cos(angle) * endInset),
    y2: round(to.y - Math.sin(angle) * endInset),
  };
}

/** `/src/assets`-free legends: a 24x24 preview path for each shape button. */
export function shapePreview(kind) {
  return shapePath(kind, 4, 5, 16, 14);
}
