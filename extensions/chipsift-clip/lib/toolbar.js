(() => {
/**
 * The floating markup toolbar.
 *
 * One pill of tools that can be dragged anywhere on the page. Which edge it
 * sits against decides its shape: horizontal on the top or bottom edge, vertical
 * on the left or right, which is what Windows and iPad drawing surfaces do when
 * a palette is parked at the side.
 *
 * Tapping a tool that is already picked opens its own panel underneath - size,
 * colour, opacity - the same two-step the iPad Markup bar and Microsoft
 * Whiteboard use, so the bar itself stays uncluttered.
 *
 * Plain script, IIFE-wrapped: content scripts share one global scope.
 */

const TOOL_META = [
  { id: "pen", label: "Pen", key: "P" },
  { id: "pencil", label: "Pencil", key: "C" },
  { id: "crayon", label: "Crayon", key: "K" },
  { id: "marker", label: "Marker", key: "M" },
  { id: "highlight", label: "Highlighter", key: "H" },
  { id: "line", label: "Line", key: "A" },
  { id: "shape", label: "Shape", key: "B" },
  { id: "text", label: "Text", key: "T" },
  { id: "eraser", label: "Eraser", key: "E" },
];

const PENS = ["pen", "pencil", "crayon", "marker", "highlight"];

/** Icon paths, 24x24 view box. Kept simple enough to read at 20px. */
const ICONS = {
  pen: "M4 20l4-1 9-9-3-3-9 9-1 4z M14 6l3 3",
  pencil: "M4 20l1.5-4.5L16 5l3 3L8.5 18.5 4 20z M14.5 6.5l3 3",
  crayon: "M9 4h6l1 4-4 12-4-12 1-4z M9 8h6",
  marker: "M8 4h8v5l-2 2v3H10v-3L8 9V4z M10 18h4v2h-4z",
  highlight: "M7 15l5-5 3 3-5 5H7v-3z M12 5l7 7",
  arrow: "M5 19L19 5 M19 5h-6 M19 5v6",
  line: "M5 19L19 5 M19 5h-5 M19 5v5",
  shape: "M4 6h8v8H4z M18.5 15.5a3.5 3.5 0 100-7 3.5 3.5 0 000 7z",
  box: "M4 5h16v14H4z",
  text: "M6 5h12 M12 5v14 M9 19h6",
  eraser: "M8 20h11 M5 16l7-7 6 6-4 4H7l-2-3z M12 9l3-3 5 5-3 3",
  undo: "M9 7L4 12l5 5 M4 12h9a5 5 0 010 10h-2",
  redo: "M15 7l5 5-5 5 M20 12h-9a5 5 0 000 10h2",
  settings: "M12 15a3 3 0 100-6 3 3 0 000 6z M19 12a7 7 0 00-.1-1l2-1.5-2-3.4-2.3 1a7 7 0 00-1.7-1L14.5 3h-4l-.4 2.5a7 7 0 00-1.7 1l-2.3-1-2 3.4L6 11a7 7 0 000 2l-2 1.5 2 3.4 2.3-1a7 7 0 001.7 1L10.5 21h4l.4-2.5a7 7 0 001.7-1l2.3 1 2-3.4-2-1.5a7 7 0 00.1-1z",
  close: "M6 6l12 12 M18 6L6 18",
};

function icon(name, size = 20) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[name] || ICONS.pen);
  svg.appendChild(path);
  return svg;
}

/** Outline previews of the shapes, for the picker in the options panel. */
const SHAPE_ICONS = {
  rect: "M4 6h16v12H4z",
  round: "M7 6h10a3 3 0 013 3v6a3 3 0 01-3 3H7a3 3 0 01-3-3V9a3 3 0 013-3z",
  ellipse: "M12 6c4.4 0 8 2.7 8 6s-3.6 6-8 6-8-2.7-8-6 3.6-6 8-6z",
  triangle: "M12 5l7 13H5z",
  diamond: "M12 4l8 8-8 8-8-8z",
  pentagon: "M12 4l7.4 5.4-2.8 8.6H7.4L4.6 9.4z",
  hexagon: "M8 5h8l4 7-4 7H8l-4-7z",
  star: "M12 4l2.4 5 5.6.8-4 3.9 1 5.5-5-2.6-5 2.6 1-5.5-4-3.9 5.6-.8z",
  arrow: "M4 10h9V6l7 6-7 6v-4H4z",
};

function shapeIcon(kind, size = 18) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("width", String(size));
  svg.setAttribute("height", String(size));
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.6");
  svg.setAttribute("stroke-linejoin", "round");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", SHAPE_ICONS[kind] || SHAPE_ICONS.rect);
  svg.appendChild(path);
  return svg;
}

/** Which edge a point is nearest, given the bar's rectangle. */
function nearestEdge(rect, viewport) {
  const distances = {
    top: Math.abs(rect.top),
    bottom: Math.abs(viewport.height - rect.bottom),
    left: Math.abs(rect.left),
    right: Math.abs(viewport.width - rect.right),
  };
  return Object.entries(distances).sort((a, b) => a[1] - b[1])[0][0];
}

function isHorizontal(edge) {
  return edge === "top" || edge === "bottom";
}

/**
 * @param {object} options
 * @param {(we: object) => void} options.ink            the engine api
 * @param {(style: object, which: string) => void} options.onStyleChange
 * @param {() => Promise<void>} options.onUndo
 * @param {() => Promise<void>} options.onRedo
 * @param {() => void} options.onClose
 * @param {(config: object) => Promise<void>} options.onConfigChange
 */
function create(options) {
  const { ink, onStyleChange, onUndo, onRedo, onClose, onConfigChange, initial = {} } = options;

  let bar = null;
  let panel = null;
  let stage = null;
  let config = {
    edge: "bottom",
    offset: 0.5, // fraction along that edge
    tool: "pen",
    panelOpen: false,
    ...initial,
  };
  let dragging = null;
  let customColour = null;
  let glide = null;

  /* ------------------------------- structure ------------------------------ */

  function build() {
    if (stage) return stage;

    stage = document.createElement("div");
    stage.setAttribute("data-chipsift-ui", "inkstage");
    document.documentElement.appendChild(stage);

    bar = document.createElement("div");
    bar.setAttribute("data-chipsift-ui", "toolbar");
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", "Mark up this page");

    const drag = document.createElement("span");
    drag.setAttribute("data-grip", "true");
    drag.setAttribute("aria-hidden", "true");
    drag.title = "Drag to move the toolbar";
    bar.appendChild(drag);

    const tools = document.createElement("div");
    tools.setAttribute("data-group", "tools");

    for (const meta of TOOL_META) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.tool = meta.id;
      button.title = `${meta.label} (${meta.key})`;
      button.setAttribute("aria-label", meta.label);
      button.appendChild(icon(meta.id));
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        pickTool(meta.id);
      });
      tools.appendChild(button);
    }
    bar.appendChild(tools);

    /*
     * A colour chip in the bar itself. The swatches live in the tool panel,
     * which you only reach by tapping the tool that is already picked - too
     * well hidden. This shows the colour you are drawing with right now and
     * opens that panel, so the palette is one obvious click away.
     */
    const colour = document.createElement("button");
    colour.type = "button";
    colour.dataset.act = "colour";
    colour.title = "Colour, size and opacity";
    colour.setAttribute("aria-label", "Colour, size and opacity");
    const dot = document.createElement("span");
    dot.setAttribute("data-colour-dot", "true");
    colour.appendChild(dot);
    colour.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const active = ink.getTool();
      // The eraser has no style of its own; fall back to the pen so the click
      // still lands somewhere useful rather than doing nothing.
      if (!active || active === "eraser") ink.setTool("pen");
      openPanel("tool");
      sync();
    });
    bar.appendChild(colour);

    const divider = document.createElement("span");
    divider.setAttribute("data-divider", "true");
    bar.appendChild(divider);

    const actions = document.createElement("div");
    actions.setAttribute("data-group", "actions");

    const undo = document.createElement("button");
    undo.type = "button";
    undo.dataset.act = "undo";
    undo.title = "Undo (Ctrl+Z)";
    undo.setAttribute("aria-label", "Undo");
    undo.appendChild(icon("undo"));
    undo.addEventListener("click", async (event) => {
      event.stopPropagation();
      await onUndo?.();
      syncHistoryButtons();
    });
    actions.appendChild(undo);

    const redo = document.createElement("button");
    redo.type = "button";
    redo.dataset.act = "redo";
    redo.title = "Redo (Ctrl+Shift+Z)";
    redo.setAttribute("aria-label", "Redo");
    redo.appendChild(icon("redo"));
    redo.addEventListener("click", async (event) => {
      event.stopPropagation();
      await onRedo?.();
      syncHistoryButtons();
    });
    actions.appendChild(redo);

    const settings = document.createElement("button");
    settings.type = "button";
    settings.dataset.act = "settings";
    settings.title = "Toolbar settings";
    settings.setAttribute("aria-label", "Toolbar settings");
    settings.appendChild(icon("settings"));
    settings.addEventListener("click", (event) => {
      event.stopPropagation();
      togglePanel("toolbar");
    });
    actions.appendChild(settings);

    const close = document.createElement("button");
    close.type = "button";
    close.dataset.act = "close";
    close.title = "Close the toolbar (marks are kept)";
    close.setAttribute("aria-label", "Close the toolbar");
    close.appendChild(icon("close"));
    close.addEventListener("click", (event) => {
      event.stopPropagation();
      onClose?.();
    });
    actions.appendChild(close);

    bar.appendChild(actions);

    // One indicator for the whole bar, so it can travel from the old tool to the
    // new one. Per-button underlines would only blink out and back in.
    glide = document.createElement("i");
    glide.setAttribute("data-glide", "true");
    glide.setAttribute("aria-hidden", "true");
    bar.appendChild(glide);

    stage.appendChild(bar);

    panel = document.createElement("div");
    panel.setAttribute("data-chipsift-ui", "inkpanel");
    panel.hidden = true;
    stage.appendChild(panel);

    attachDrag();
    return stage;
  }

  /* --------------------------------- tools -------------------------------- */

  function pickTool(id) {
    const current = ink.getTool();
    const panelShowsTool = config.panelOpen && panel?.dataset.view === "tool";

    // Tapping a tool that is already picked opens its size/colour/opacity
    // panel - the two-step the iPad Markup bar and Whiteboard both use, so the
    // bar itself stays uncluttered. Tapping it again closes the panel.
    if (current === id) {
      if (panelShowsTool) togglePanel(null);
      else openPanel("tool");
      return;
    }

    ink.setTool(id);
    config.tool = id;
    config.panelOpen = false;
    sync();
    persist();

    // Moving straight from one tool to the next keeps the panel open on the new
    // tool, which is what you want while comparing two pens.
    if (panelShowsTool) openPanel("tool");
  }

  /* -------------------------------- panel --------------------------------- */

  let panelTimer = null;

  /**
   * Clear a transient animation flag when the animation actually ends.
   *
   * A fixed timeout was wrong: it kept `entering` set for longer than the
   * animation ran, so a tool switch made in that window skipped its fade.
   * `animationend` fires at the real end, and the timer is only a fallback for
   * the case where no animation runs at all.
   */
  function clearFlagLater(name, fallbackMs) {
    const el = panel;
    if (!el) return;
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      el.removeEventListener("animationend", finish);
      delete el.dataset[name];
    };
    el.addEventListener("animationend", finish);
    setTimeout(finish, fallbackMs);
  }

  /**
   * Show or hide the panel with a short transition.
   *
   * `hidden` cannot be animated: the attribute means `display: none`, which kills
   * any transition on the way out. So opening flips it immediately and lets a CSS
   * animation play, while closing plays an exit animation and only then sets
   * `hidden`. The timer is the guarantee - if the animation never runs, the panel
   * still ends up hidden.
   */
  function setPanelHidden(hide) {
    if (!panel) return;
    clearTimeout(panelTimer);

    if (!hide) {
      // Opening while a close is still animating must not leave it half faded.
      delete panel.dataset.leaving;
      panel.hidden = false;
      panel.dataset.entering = "true";
      clearFlagLater("entering", 240);
      return;
    }

    if (panel.hidden) return;
    panel.dataset.leaving = "true";
    panelTimer = setTimeout(() => {
      if (!panel) return;
      panel.hidden = true;
      delete panel.dataset.leaving;
    }, 150);
  }

  /**
   * Two views share the panel: `tool` (size, colour, opacity for the current
   * tool) and `toolbar` (where the bar lives, and that it can be closed).
   */
  function togglePanel(view) {
    if (!panel) return;
    if (!view || (config.panelOpen && panel.dataset.view === view)) {
      config.panelOpen = false;
      setPanelHidden(true);
      sync();
      persist();
      return;
    }
    openPanel(view);
  }

  /** Show a panel view without the toggle behaviour, so callers can force it. */
  function openPanel(view) {
    if (!panel) return;
    config.panelOpen = true;
    config.view = view;
    panel.dataset.view = view;
    renderPanel(view);
    setPanelHidden(false);
    sync();
    persist();
  }

  let lastPanelKey = null;

  /**
   * Render a panel view, with a short cross-fade when the *view* or the tool
   * changes.
   *
   * Picking a width or a colour re-renders too, and those must not flash - they
   * are the same panel answering the same question. Only a change of panel or
   * of tool earns the animation.
   */
  function renderPanel(view) {
    const wasOpen = Boolean(panel) && !panel.hidden;
    paintPanel(view);

    const key = `${view}:${ink.getTool()}`;
    if (wasOpen && key !== lastPanelKey && !panel.dataset.entering) {
      panel.dataset.swapping = "true";
      clearFlagLater("swapping", 240);
    }
    lastPanelKey = key;
  }

  function paintPanel(view) {
    panel.innerHTML = "";
    const title = document.createElement("div");
    title.setAttribute("data-panel-title", "true");
    title.textContent = view === "toolbar" ? "Toolbar" : "Tool options";
    panel.appendChild(title);

    if (view === "toolbar") {
      renderToolbarSettings();
    } else {
      renderToolOptions();
    }
  }

  function section(label) {
    const wrap = document.createElement("div");
    wrap.setAttribute("data-section", "true");
    const heading = document.createElement("div");
    heading.setAttribute("data-section-label", "true");
    heading.textContent = label;
    wrap.appendChild(heading);
    return wrap;
  }

  function renderToolOptions() {
    const active = ink.getTool();
    if (!active || active === "eraser") {
      const empty = document.createElement("p");
      empty.setAttribute("data-note", "true");
      empty.textContent = "Pick a tool to change its size and colour.";
      panel.appendChild(empty);
      return;
    }

    const style = ink.getStyle(active);

    // Tools row: a quick switch without closing the panel.
    const toolsRow = section("Tool");
    const tools = document.createElement("div");
    tools.setAttribute("data-row", "tools");
    for (const meta of TOOL_META) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.tool = meta.id;
      button.dataset.active = String(meta.id === active);
      button.title = meta.label;
      button.setAttribute("aria-label", meta.label);
      button.appendChild(icon(meta.id, 18));
      button.addEventListener("click", () => {
        ink.setTool(meta.id);
        config.tool = meta.id;
        renderPanel("tool");
        sync();
        persist();
      });
      tools.appendChild(button);
    }
    toolsRow.appendChild(tools);
    panel.appendChild(toolsRow);

    if (active === "text") {
      renderTextOptions(style);
      return;
    }

    // Size: dots, thin to fat. A dot picker rather than a slider because the
    // target must be hit with a mouse on a moving page.
    if (PENS.includes(active) || active === "line" || active === "shape") {
      const sizeRow = section("Size");
      const dots = document.createElement("div");
      dots.setAttribute("data-row", "sizes");
      for (const size of window.ChipSiftInk.SIZES) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.size = String(size);
        button.dataset.active = String(Math.abs(style.size - size) < 0.01);
        button.title = `${size}px`;
        button.setAttribute("aria-label", `Size ${size}`);
        const dot = document.createElement("span");
        const px = Math.max(3, Math.min(16, size));
        dot.style.width = `${px}px`;
        dot.style.height = `${px}px`;
        button.appendChild(dot);
        button.addEventListener("click", () => {
          ink.setStyle({ size }, active);
          styleTouched(active);
          renderPanel("tool");
          persist();
        });
        dots.appendChild(button);
      }
      sizeRow.appendChild(dots);
      panel.appendChild(sizeRow);
    }

    if (active === "shape") renderShapeOptions(style, active);
    if (active === "line") renderLineEndOptions(style, active);

    const colourRow = section("Colour");
    colourRow.appendChild(colourSwatches(style, active));
    panel.appendChild(colourRow);

    const opacityRow = section("Opacity");
    opacityRow.appendChild(opacitySlider(style, active));
    panel.appendChild(opacityRow);
  }

  /** The nine basic shapes, in a grid, like a drawing toolbar. */
  function renderShapeOptions(style, active) {
    const row = section("Shape");
    const grid = document.createElement("div");
    grid.setAttribute("data-row", "shapes");
    for (const shape of window.ChipSiftInk.SHAPE_KINDS) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.shape = shape.id;
      button.dataset.active = String((style.shape || "rect") === shape.id);
      button.title = shape.label;
      button.setAttribute("aria-label", shape.label);
      button.appendChild(shapeIcon(shape.id));
      button.addEventListener("click", () => {
        ink.setStyle({ shape: shape.id }, "shape");
        styleTouched(active);
        renderPanel("tool");
        persist();
      });
      grid.appendChild(button);
    }
    row.appendChild(grid);
    panel.appendChild(row);
  }

  /**
   * Either end of a line: plain, arrow or dot, chosen separately - so a line
   * can be a plain rule, an arrow, a double arrow, or a dimension line with a
   * dot at each end.
   */
  function renderLineEndOptions(style, active) {
    const ends = style.ends || { start: "none", end: "arrow" };
    const row = section("Line ends");
    for (const which of ["start", "end"]) {
      const line = document.createElement("div");
      line.setAttribute("data-row", "ends");
      line.dataset.which = which;

      const name = document.createElement("span");
      name.setAttribute("data-end-label", "true");
      name.textContent = which === "start" ? "Start" : "End";
      line.appendChild(name);

      for (const end of window.ChipSiftInk.LINE_ENDS) {
        const button = document.createElement("button");
        button.type = "button";
        button.dataset.end = end.id;
        button.dataset.active = String((ends[which] || "none") === end.id);
        button.title = `${which === "start" ? "Start" : "End"}: ${end.label}`;
        button.setAttribute("aria-label", button.title);
        button.textContent = end.label;
        button.addEventListener("click", () => {
          ink.setStyle({ ends: { ...ends, [which]: end.id } }, "line");
          styleTouched(active);
          renderPanel("tool");
          persist();
        });
        line.appendChild(button);
      }

      row.appendChild(line);
    }
    panel.appendChild(row);
  }

  function renderTextOptions(style) {
    const sizeRow = section("Size");
    const sizes = document.createElement("div");
    sizes.setAttribute("data-row", "sizes");
    for (const size of [12, 14, 16, 20, 26, 34]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.size = String(size);
      button.dataset.active = String(style.size === size);
      button.textContent = String(size);
      button.title = `${size}px`;
      button.addEventListener("click", () => {
        ink.setStyle({ size }, "text");
        styleTouched("text");
        renderPanel("tool");
        persist();
      });
      sizes.appendChild(button);
    }
    sizeRow.appendChild(sizes);
    panel.appendChild(sizeRow);

    const colourRow = section("Text colour");
    colourRow.appendChild(colourSwatches(style, "text"));
    panel.appendChild(colourRow);

    // The default is no background so the page shows through; a fill is opt-in.
    const bgRow = section("Background");
    const backgrounds = document.createElement("div");
    backgrounds.setAttribute("data-row", "swatches");
    const none = document.createElement("button");
    none.type = "button";
    none.dataset.bg = "none";
    none.dataset.active = String(!style.textBg || style.textBg === "none");
    none.title = "Transparent - the page shows through";
    none.setAttribute("aria-label", "No background");
    none.className = "cs-none-bg";
    none.textContent = "None";
    none.addEventListener("click", () => {
      ink.setStyle({ textBg: "none" }, "text");
      styleTouched("text");
      renderPanel("tool");
      persist();
    });
    backgrounds.appendChild(none);

    for (const colour of ["#ffffff", "#fef3c7", "#dcfce7", "#dbeafe", "#fce7f3", "#111827"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.bg = colour;
      button.dataset.active = String(style.textBg === colour);
      button.style.setProperty("--swatch", colour);
      button.title = colour;
      button.setAttribute("aria-label", `Background ${colour}`);
      button.addEventListener("click", () => {
        ink.setStyle({ textBg: colour }, "text");
        styleTouched("text");
        renderPanel("tool");
        persist();
      });
      backgrounds.appendChild(button);
    }
    bgRow.appendChild(backgrounds);
    panel.appendChild(bgRow);

    const opacityRow = section("Opacity");
    opacityRow.appendChild(opacitySlider(style, "text"));
    panel.appendChild(opacityRow);
  }

  function colourSwatches(style, active) {
    const row = document.createElement("div");
    row.setAttribute("data-row", "swatches");

    const swatches = [...window.ChipSiftInk.PALETTE];
    if (customColour && !swatches.includes(customColour)) swatches.push(customColour);

    for (const colour of swatches) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.colour = colour;
      button.dataset.active = String(String(style.color).toLowerCase() === colour.toLowerCase());
      button.style.setProperty("--swatch", colour);
      button.title = colour;
      button.setAttribute("aria-label", `Colour ${colour}`);
      button.addEventListener("click", () => {
        ink.setStyle({ color: colour }, active);
        styleTouched(active);
        renderPanel("tool");
        persist();
      });
      row.appendChild(button);
    }

    // A colour picker, so any colour is reachable without a wall of swatches.
    const add = document.createElement("button");
    add.type = "button";
    add.dataset.act = "add-colour";
    add.className = "cs-add-colour";
    add.title = "Add a colour";
    add.setAttribute("aria-label", "Add a colour");
    add.textContent = "+";
    const input = document.createElement("input");
    input.type = "color";
    input.value = style.color || "#111827";
    input.setAttribute("aria-label", "Custom colour");
    input.addEventListener("input", () => {
      customColour = input.value;
      ink.setStyle({ color: input.value }, active);
      styleTouched(active);
      renderPanel("tool");
      persist();
    });
    add.addEventListener("click", () => input.click());
    add.appendChild(input);
    row.appendChild(add);

    return row;
  }

  function opacitySlider(style, active) {
    const wrap = document.createElement("div");
    wrap.setAttribute("data-row", "opacity");
    const input = document.createElement("input");
    input.type = "range";
    input.min = "10";
    input.max = "100";
    input.step = "5";
    input.value = String(Math.round((style.opacity ?? 1) * 100));
    input.setAttribute("aria-label", "Opacity");
    const value = document.createElement("span");
    value.setAttribute("data-opacity-value", "true");
    value.textContent = `${input.value}%`;
    input.addEventListener("input", () => {
      const opacity = Number(input.value) / 100;
      value.textContent = `${input.value}%`;
      ink.setStyle({ opacity }, active);
      styleTouched(active);
      persist();
    });
    wrap.appendChild(input);
    wrap.appendChild(value);
    return wrap;
  }

  function renderToolbarSettings() {
    const edgeRow = section("Position");
    const edges = document.createElement("div");
    edges.setAttribute("data-row", "edges");
    for (const edge of ["bottom", "top", "left", "right"]) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.edge = edge;
      button.dataset.active = String(config.edge === edge);
      button.textContent = edge[0].toUpperCase() + edge.slice(1);
      button.addEventListener("click", () => {
        setEdge(edge);
        renderPanel("toolbar");
      });
      edges.appendChild(button);
    }
    edgeRow.appendChild(edges);
    panel.appendChild(edgeRow);

    const hint = document.createElement("p");
    hint.setAttribute("data-note", "true");
    hint.textContent =
      "Drag the bar anywhere, or pick an edge here. Left and right turn it upright, so the page keeps its width.";
    panel.appendChild(hint);
  }

  /* -------------------------------- layout -------------------------------- */

  function setEdge(edge) {
    if (!isHorizontal(edge)) {
      // A bar parked at the side is vertical, so its offset runs down the page.
      config.edge = edge;
    } else {
      config.edge = edge;
    }
    sync();
    persist();
  }

  /**
   * Put the selection marker on the current tool.
   *
   * The bar is fixed-positioned and the tool buttons sit directly inside it, so
   * offsetLeft/offsetTop already measure from the bar's padding box - the same
   * space an absolutely positioned child is placed in. That keeps this right in
   * both orientations without any border arithmetic.
   *
   * The marker is one element for the whole bar, so moving to another tool is a
   * single glide rather than one underline vanishing and another appearing.
   */
  function placeGlide() {
    if (!glide || !bar) return;
    const active = ink.getTool();
    const button = active ? bar.querySelector(`button[data-tool="${active}"]`) : null;
    if (!button) {
      glide.style.opacity = "0";
      return;
    }

    const vertical = !isHorizontal(config.edge);
    // A short bar, flat under the tool when the bar is horizontal and upright
    // beside it when the bar is parked on a side.
    const width = vertical ? 3 : 12;
    const height = vertical ? 12 : 3;
    const x = vertical ? button.offsetLeft + 3 : button.offsetLeft + button.offsetWidth / 2 - width / 2;
    const y = vertical
      ? button.offsetTop + button.offsetHeight / 2 - height / 2
      : button.offsetTop + button.offsetHeight - 6;

    glide.style.width = `${width}px`;
    glide.style.height = `${height}px`;
    glide.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    glide.style.opacity = "1";

    // The first placement snaps into place instead of flying in from the corner.
    if (!glide.dataset.ready) {
      requestAnimationFrame(() => {
        if (glide) glide.dataset.ready = "true";
      });
    }
  }

  function place() {
    if (!bar) return;
    const edge = config.edge;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const pad = 12;

    // Set the orientation first, then measure: switching to a vertical bar
    // changes its width, and measuring before that gives the wrong offset.
    bar.dataset.edge = edge;
    const rect = bar.getBoundingClientRect();
    const horizontal = isHorizontal(edge);

    if (horizontal) {
      const span = rect.width;
      const usable = Math.max(0, viewport.width - span - pad * 2);
      const left = pad + usable * Math.min(1, Math.max(0, config.offset));
      if (edge === "top") {
        bar.style.top = `${pad}px`;
        bar.style.bottom = "auto";
      } else {
        bar.style.bottom = `${pad}px`;
        bar.style.top = "auto";
      }
      bar.style.left = `${left}px`;
      bar.style.right = "auto";
    } else {
      const span = rect.height;
      const usable = Math.max(0, viewport.height - span - pad * 2);
      const top = pad + usable * Math.min(1, Math.max(0, config.offset));
      if (edge === "left") {
        bar.style.left = `${pad}px`;
        bar.style.right = "auto";
      } else {
        bar.style.right = `${pad}px`;
        bar.style.left = "auto";
      }
      bar.style.top = `${top}px`;
      bar.style.bottom = "auto";
    }

    placeGlide();
    positionPanel();
  }

  /**
   * The panel opens on the side with room: above a bottom bar, below a top one,
   * and beside a vertical bar. A panel that ran off-screen would be useless.
   */
  function positionPanel() {
    if (!panel || panel.hidden || !bar) return;
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const barRect = bar.getBoundingClientRect();
    panel.style.maxHeight = `${Math.max(200, viewport.height - 32)}px`;

    const edge = config.edge;
    // The panel should grow out of the edge it sits on, so the animation points
    // back at the bar rather than floating in from nowhere.
    panel.dataset.anchor = edge;
    if (edge === "bottom") {
      panel.style.bottom = `${viewport.height - barRect.top + 8}px`;
      panel.style.top = "auto";
      panel.style.left = `${Math.min(Math.max(12, barRect.left), Math.max(12, viewport.width - 292))}px`;
      panel.style.right = "auto";
    } else if (edge === "top") {
      panel.style.top = `${barRect.bottom + 8}px`;
      panel.style.bottom = "auto";
      panel.style.left = `${Math.min(Math.max(12, barRect.left), Math.max(12, viewport.width - 292))}px`;
      panel.style.right = "auto";
    } else if (edge === "left") {
      panel.style.left = `${barRect.right + 8}px`;
      panel.style.right = "auto";
      panel.style.top = `${Math.min(Math.max(12, barRect.top), Math.max(12, viewport.height - 340))}px`;
      panel.style.bottom = "auto";
    } else {
      panel.style.right = `${viewport.width - barRect.left + 8}px`;
      panel.style.left = "auto";
      panel.style.top = `${Math.min(Math.max(12, barRect.top), Math.max(12, viewport.height - 340))}px`;
      panel.style.bottom = "auto";
    }
  }

  /**
   * Report a style change and repaint the bar.
   *
   * The colour chip in the bar shows the current ink, so a change made in the
   * panel has to come back through sync() or the chip would keep claiming the
   * old colour.
   */
  function styleTouched(which) {
    onStyleChange?.(ink.getStyle(which), which);
    sync();
  }

  function sync() {
    if (!bar) return;
    const active = ink.getTool();
    bar.dataset.edge = config.edge;
    for (const button of bar.querySelectorAll("[data-tool]")) {
      button.dataset.active = String(button.dataset.tool === active);
      button.setAttribute("aria-pressed", String(button.dataset.tool === active));
    }
    // Show the current colour on each pen, so the bar answers "what will I draw
    // with" without opening anything.
    for (const button of bar.querySelectorAll("[data-tool]")) {
      const id = button.dataset.tool;
      if (!window.ChipSiftInk.TOOLS.includes(id) || id === "eraser") continue;
      const style = ink.getStyle(id);
      button.style.setProperty("--ink", style.color);
      button.style.setProperty("--ink-opacity", String(style.opacity));
      button.style.setProperty("--ink-width", String(Math.min(4, Math.max(1, (style.size || 3) / 4))));
    }
    if (panel && !panel.hidden) {
      positionPanel();
    }

    // Keep the colour chip current: it answers "what colour will I draw with"
    // without opening anything.
    const chip = bar.querySelector('[data-act="colour"]');
    const dot = chip?.querySelector("[data-colour-dot]");
    if (dot) {
      const shown = active && active !== "eraser" ? ink.getStyle(active) : ink.getStyle("pen");
      dot.style.setProperty("--swatch", shown?.color || "#111827");
      // Highlights are translucent by nature; the chip should say so.
      dot.style.opacity = String(Math.max(0.35, shown?.opacity ?? 1));
    }

    place();
  }

  /**
   * Grey out undo/redo when there is nothing to do.
   *
   * The caller owns the history stacks (content.js), so it passes a getter
   * rather than this file reaching for a global.
   */
  function syncHistoryButtons() {
    if (!bar) return;
    const depths = options.historyDepth?.() ?? { undo: 0, redo: 0 };
    const undo = bar.querySelector('[data-act="undo"]');
    const redo = bar.querySelector('[data-act="redo"]');
    if (undo) {
      undo.disabled = depths.undo === 0;
      undo.dataset.disabled = String(depths.undo === 0);
    }
    if (redo) {
      redo.disabled = depths.redo === 0;
      redo.dataset.disabled = String(depths.redo === 0);
    }
  }

  /* -------------------------------- dragging ------------------------------ */

  function attachDrag() {
    bar.addEventListener("pointerdown", (event) => {
      // Buttons keep their own behaviour; only the bar's body initiates a drag.
      if (event.target.closest("button") && !event.target.closest("[data-grip]")) return;
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();

      const rect = bar.getBoundingClientRect();
      dragging = {
        pointerId: event.pointerId,
        // Grab offset inside the bar, so it does not jump under the cursor.
        grabX: event.clientX - rect.left,
        grabY: event.clientY - rect.top,
        width: rect.width,
        height: rect.height,
        moved: false,
      };
      bar.dataset.dragging = "true";
      bar.setPointerCapture?.(event.pointerId);
      window.addEventListener("pointermove", onDragMove, true);
      window.addEventListener("pointerup", onDragEnd, true);
    });
  }

  function onDragMove(event) {
    if (!dragging) return;
    event.preventDefault();
    const x = event.clientX - dragging.grabX;
    const y = event.clientY - dragging.grabY;
    dragging.moved = true;

    // Free movement while dragging, pinned by pixel so it tracks the cursor.
    bar.style.left = `${x}px`;
    bar.style.top = `${y}px`;
    bar.style.right = "auto";
    bar.style.bottom = "auto";
    if (panel && !panel.hidden) panel.hidden = true;
  }

  function onDragEnd(event) {
    if (!dragging) return;
    window.removeEventListener("pointermove", onDragMove, true);
    window.removeEventListener("pointerup", onDragEnd, true);
    delete bar.dataset.dragging;

    const moved = dragging.moved;
    dragging = null;
    if (!moved) return;

    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const rect = bar.getBoundingClientRect();
    const edge = nearestEdge(rect, viewport);
    config.edge = edge;

    // Convert where the bar was dropped into a fraction along that edge, so it
    // stays roughly where the visitor put it when the window is resized.
    const horizontal = isHorizontal(edge);
    const pad = 12;
    if (horizontal) {
      const usable = Math.max(1, viewport.width - rect.width - pad * 2);
      config.offset = Math.min(1, Math.max(0, (rect.left - pad) / usable));
    } else {
      const usable = Math.max(1, viewport.height - rect.height - pad * 2);
      config.offset = Math.min(1, Math.max(0, (rect.top - pad) / usable));
    }

    config.panelOpen = false;
    if (panel) panel.hidden = true;
    sync();
    persist();
  }

  /* --------------------------------- boot --------------------------------- */

  function persist() {
    onConfigChange?.({
      edge: config.edge,
      offset: config.offset,
      tool: config.tool,
      customColour,
    });
  }

  function show(initialTool) {
    build();
    stage.hidden = false;
    if (initialTool) ink.setTool(initialTool);
    sync();
    syncHistoryButtons();
    requestAnimationFrame(() => {
      place();
      bar.dataset.ready = "true";
    });
  }

  function hide() {
    config.panelOpen = false;
    if (panel) panel.hidden = true;
    if (stage) stage.hidden = true;
    dragging = null;
  }

  function isOpen() {
    return Boolean(stage && !stage.hidden);
  }

  function setConfig(patch) {
    config = { ...config, ...patch };
    if (config.tool && ink) ink.setTool(config.tool);
    sync();
  }

  function refresh() {
    sync();
    syncHistoryButtons();
  }

  window.addEventListener("resize", () => {
    if (isOpen()) {
      place();
      positionPanel();
    }
  });

  // Keyboard shortcuts, ignored while typing.
  window.addEventListener(
    "keydown",
    (event) => {
      if (!isOpen()) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || /input|textarea/i.test(target.tagName))) return;
      if (event.ctrlKey || event.metaKey) {
        if (event.key.toLowerCase() === "z") {
          event.preventDefault();
          if (event.shiftKey) onRedo?.();
          else onUndo?.();
          syncHistoryButtons();
        }
        return;
      }
      if (event.altKey) return;
      const meta = TOOL_META.find((entry) => entry.key.toLowerCase() === event.key.toLowerCase());
      if (meta) {
        event.preventDefault();
        pickTool(meta.id);
      }
    },
    true,
  );

  return { show, hide, isOpen, setConfig, refresh, getConfig: () => ({ ...config }) };
}

window.ChipSiftToolbar = { create, TOOL_META };
})();
