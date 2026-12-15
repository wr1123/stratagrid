import { state, nextId, snap, pushHistory, undoHistory, redoHistory, canUndo, canRedo } from "./state.js";
import { GLYPHS, NODE_CATALOG, ACCENT_PRESETS, ICON_CHOICES } from "./icons.js";
import {
  ROUTING_TYPES,
  LINE_STYLES,
  ARROW_TYPES,
  getPortCoords,
  chooseBestPorts,
  buildEdgeGeometry,
  getStrokeAttrs,
  ensureArrowMarker,
} from "./connectors.js";
import { generateCleanSvg, generateHtmlSnippet, exportSvgToPng, generateMermaid, generateDrawioXml, exportSvgToPdf } from "./exporter.js";
import { decodeStateFromHash, buildShareBundle } from "./share.js?v=20";
import { initV14 } from "./v14.js?v=22";

const URL_PARAMS = new URLSearchParams(window.location.search);
const IS_EMBED = URL_PARAMS.get("embed") === "1" || URL_PARAMS.get("embed") === "true";
if (IS_EMBED) {
  document.body.classList.add("embed-mode");
}

const stage = document.getElementById("canvasStage");
const svg = document.getElementById("diagramSvg");
const defsEl = document.getElementById("svgDefs");
const viewportEl = document.getElementById("viewport");
const layerGroups = document.getElementById("layerGroups");
const layerEdges = document.getElementById("layerEdges");
const layerDraftEdge = document.getElementById("layerDraftEdge");
const layerNodes = document.getElementById("layerNodes");
const layerOverlay = document.getElementById("layerOverlay");
const layerGuides = document.getElementById("layerGuides");
const layerMarquee = document.getElementById("layerMarquee");
const minimapBox = document.getElementById("minimapBox");
const minimapSvg = document.getElementById("minimapSvg");
const btnModeLasso = document.getElementById("btnModeLasso");
let lassoMode = false;

// Overlay HTML nítido para el recuadro del lazo y banner de modo activo
const lassoBoxEl = document.createElement("div");
lassoBoxEl.id = "lassoOverlayBox";
lassoBoxEl.className = "lasso-overlay-box hidden";
lassoBoxEl.innerHTML = '<span class="lasso-overlay-count"></span>';
stage?.appendChild(lassoBoxEl);

const lassoBannerEl = document.createElement("div");
lassoBannerEl.id = "lassoBanner";
lassoBannerEl.className = "lasso-banner hidden";
lassoBannerEl.innerHTML = '<span class="lasso-dot"></span> Modo Lazo activo · Arrastra para seleccionar nodos <kbd>Esc</kbd> salir';
stage?.appendChild(lassoBannerEl);

function setLassoMode(enabled) {
  lassoMode = Boolean(enabled);
  if (btnModeLasso) {
    btnModeLasso.classList.toggle("active", lassoMode);
    btnModeLasso.innerHTML = lassoMode
      ? '<span class="lasso-dot"></span> Lazo activo'
      : '⬚ Lazo';
  }
  stage?.classList.toggle("lasso-active", lassoMode);
  lassoBannerEl?.classList.toggle("hidden", !lassoMode);
}

if (btnModeLasso) {
  btnModeLasso.addEventListener("click", () => {
    setLassoMode(!lassoMode);
    showToast(lassoMode ? "⬚ Modo Lazo activo: arrastra para seleccionar varios" : "✋ Modo Pan activo");
  });
}

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && lassoMode) {
    setLassoMode(false);
    showToast("✋ Modo Lazo desactivado");
  }
});
const zoomLabel = document.getElementById("zoomLabel");
const paletteContainer = document.getElementById("paletteContainer");
const inspectorContainer = document.getElementById("inspectorContainer");
const panelLeft = document.getElementById("panelLeft");
const panelRight = document.getElementById("panelRight");
const toastEl = document.getElementById("toast");

const btnUndo = document.getElementById("btnUndo");
const btnRedo = document.getElementById("btnRedo");
function updateUndoButtons() {
  if (btnUndo) btnUndo.disabled = !canUndo();
  if (btnRedo) btnRedo.disabled = !canRedo();
}
function commitChange() {
  pushHistory();
  updateUndoButtons();
}

function duplicateSelectedNodes() {
  const ids = state.selectedIds.length ? state.selectedIds : (state.selectedType === "node" && state.selectedId ? [state.selectedId] : []);
  if (!ids.length) return;
  const idMap = new Map();
  const createdIds = [];
  for (const id of ids) {
    const node = state.nodes.find((n) => n.id === id);
    if (!node) continue;
    const copy = {
      ...node,
      id: nextId(node.kind === "group" ? "grp" : "nd"),
      x: snap(node.x + 24),
      y: snap(node.y + 24),
      locked: false,
    };
    state.nodes.push(copy);
    idMap.set(node.id, copy.id);
    createdIds.push(copy.id);
  }
  for (const ed of [...state.edges]) {
    if (idMap.has(ed.source) && idMap.has(ed.target)) {
      state.edges.push({
        ...ed,
        id: nextId("e"),
        source: idMap.get(ed.source),
        target: idMap.get(ed.target),
      });
    }
  }
  state.selectedType = "node";
  state.selectedIds = createdIds;
  state.selectedId = createdIds[0] || null;
  commitChange();
  renderDiagram();
  renderInspector();
  showToast(createdIds.length > 1 ? `⧉ ${createdIds.length} componentes duplicados` : "⧉ Componente duplicado");
}

function duplicateNode(node) {
  if (!node) return;
  if (state.selectedIds.length > 1 && state.selectedIds.includes(node.id)) {
    duplicateSelectedNodes();
    return;
  }
  state.selectedType = "node";
  state.selectedId = node.id;
  state.selectedIds = [node.id];
  duplicateSelectedNodes();
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 2400);
}

function renderRichTextHtml(raw, fallbackColor) {
  const txt = String(raw || "");
  if (!txt || typeof window.katex === "undefined" || !txt.includes("$")) return null;
  const html = txt
    .replace(/\$\$([\s\S]+?)\$\$/g, (_, e) => {
      try { return window.katex.renderToString(e.trim(), { displayMode: true, throwOnError: false }); }
      catch { return escapeHtml(e); }
    })
    .replace(/\$([^$\n]+?)\$/g, (_, e) => {
      try { return window.katex.renderToString(e.trim(), { displayMode: false, throwOnError: false }); }
      catch { return escapeHtml(e); }
    });
  return `<div class="sg-katex-fo" style="color:${fallbackColor || "var(--diag-ink)"}">${html}</div>`;
}

function escapeHtml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function defaultEdgeColor() {
  return state.theme === "dark" ? "#64748b" : "#475569";
}

function applyViewport() {
  const { x, y, scale } = state.viewport;
  viewportEl.setAttribute("transform", `translate(${x}, ${y}) scale(${scale})`);
  zoomLabel.textContent = `${Math.round(scale * 100)}%`;
  renderMinimap();
}

function screenToCanvas(clientX, clientY) {
  const rect = svg.getBoundingClientRect();
  return {
    x: (clientX - rect.left - state.viewport.x) / state.viewport.scale,
    y: (clientY - rect.top - state.viewport.y) / state.viewport.scale,
  };
}

// --- Renderizado de Paleta ---
function renderPalette(filter = "") {
  const q = filter.trim().toLowerCase();
  const grouped = new Map();

  for (const item of NODE_CATALOG) {
    const hay = `${item.category} ${item.title} ${item.subtitle}`.toLowerCase();
    if (q && !hay.includes(q)) continue;
    if (!grouped.has(item.category)) grouped.set(item.category, []);
    grouped.get(item.category).push(item);
  }

  paletteContainer.innerHTML = "";
  for (const [cat, items] of grouped.entries()) {
    const groupDiv = document.createElement("div");
    groupDiv.className = "cat-group";
    groupDiv.innerHTML = `<div class="cat-title">${escapeHtml(cat)}</div><div class="palette-grid"></div>`;
    const grid = groupDiv.querySelector(".palette-grid");

    for (const item of items) {
      const card = document.createElement("div");
      card.className = "palette-item";
      card.draggable = true;
      card.title = `${item.title} — ${item.subtitle}`;

      const glyph = GLYPHS[item.icon] || GLYPHS.container;
      const fg = item.glyphColor || "#ffffff";
      card.innerHTML = `
        <div class="palette-ico" style="background:${item.accent};color:${fg}">
          <svg width="16" height="16" viewBox="0 0 24 24">${glyph}</svg>
        </div>
        <div class="palette-label">${escapeHtml(item.title)}</div>
      `;

      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("application/json", JSON.stringify(item));
      });

      card.addEventListener("click", () => {
        const rect = svg.getBoundingClientRect();
        const center = screenToCanvas(rect.left + rect.width / 2, rect.top + rect.height / 2);
        const offset = (state.nodes.length % 5) * 20;
        addNodeFromTemplate(item, center.x - (item.width || 144) / 2 + offset, center.y - (item.height || 96) / 2 + offset);
        panelLeft.classList.remove("open");
      });

      grid.appendChild(card);
    }
    paletteContainer.appendChild(groupDiv);
  }
}

document.getElementById("nodeSearch").addEventListener("input", (e) => {
  renderPalette(e.target.value);
});

stage.addEventListener("dragover", (e) => e.preventDefault());
stage.addEventListener("drop", (e) => {
  e.preventDefault();
  const raw = e.dataTransfer.getData("application/json");
  if (!raw) return;
  const tpl = JSON.parse(raw);
  const pt = screenToCanvas(e.clientX, e.clientY);
  addNodeFromTemplate(tpl, pt.x - (tpl.width || 144) / 2, pt.y - (tpl.height || 96) / 2);
});

function addNodeFromTemplate(tpl, x, y) {
  const node = {
    id: nextId(tpl.kind === "group" ? "grp" : "nd"),
    kind: tpl.kind || "node",
    category: tpl.category,
    icon: tpl.icon,
    title: tpl.title,
    subtitle: tpl.subtitle,
    x: snap(x),
    y: snap(y),
    width: tpl.width || 144,
    height: tpl.height || 96,
    accent: tpl.accent || "#38bdf8",
    glyphColor: tpl.glyphColor || "#ffffff",
  };
  state.nodes.push(node);
  commitChange();
  selectItem("node", node.id);
  renderDiagram();
}

// --- Renderizado de Aristas y Nodos ---
function renderEdges() {
  layerEdges.innerHTML = "";
  const nodeMap = new Map(state.nodes.map((n) => [n.id, n]));

  for (const edge of state.edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    const p1 = getPortCoords(src, edge.source_port || "right");
    const p2 = getPortCoords(tgt, edge.target_port || "left");
    const geom = buildEdgeGeometry(p1, p2, edge.routing || "bezier");
    const strokeInfo = getStrokeAttrs(edge.line_style || "solid");
    const isSelected = state.selectedType === "edge" && state.selectedId === edge.id;
    const color = isSelected ? "#10b981" : (edge.color || defaultEdgeColor());

    const markerStart = ensureArrowMarker(defsEl, edge.arrow_start, color, true);
    const markerEnd = ensureArrowMarker(defsEl, edge.arrow_end, color, false);

    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", `diag-edge${isSelected ? " selected" : ""}`);
    g.dataset.id = edge.id;

    let labelSvg = "";
    if (edge.label && edge.label.trim()) {
      const text = edge.label.trim();
      const boxW = Math.max(42, text.length * 6.8 + 14);
      labelSvg = `
        <rect x="${geom.midX - boxW / 2}" y="${geom.midY - 10}" width="${boxW}" height="19" rx="5"
              fill="var(--diag-bg)" stroke="${color}" stroke-width="0.9" />
        <text x="${geom.midX}" y="${geom.midY + 3}" text-anchor="middle"
              fill="var(--diag-ink)" font-size="10.5" font-weight="600">${escapeHtml(text)}</text>
      `;
    }

    const animClass = edge.animated ? " edge-animated" : "";
    const dashAttr = edge.animated
      ? 'stroke-dasharray="6 6"'
      : (strokeInfo.dash ? `stroke-dasharray="${strokeInfo.dash}"` : "");

    g.innerHTML = `
      <path class="edge-hit" d="${geom.d}" />
      <path class="edge-visible${animClass}" d="${geom.d}" fill="none" stroke="${color}"
            stroke-width="${strokeInfo.width}" stroke-linecap="round"
            ${dashAttr}
            ${markerStart ? `marker-start="${markerStart}"` : ""}
            ${markerEnd ? `marker-end="${markerEnd}"` : ""} />
      ${labelSvg}
    `;

    g.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      selectItem("edge", edge.id);
      renderDiagram();
    });

    layerEdges.appendChild(g);
  }
}

function clearSmartGuides() {
  if (layerGuides) layerGuides.innerHTML = "";
}

function computeSmartGuides(movingNode, proposedX, proposedY, ignoreIds) {
  const THRESHOLD = 6;
  const guides = [];
  let bestDx = null;
  let bestDy = null;
  let snapX = proposedX;
  let snapY = proposedY;

  const mL = proposedX;
  const mCx = proposedX + movingNode.width / 2;
  const mR = proposedX + movingNode.width;
  const mT = proposedY;
  const mCy = proposedY + movingNode.height / 2;
  const mB = proposedY + movingNode.height;

  for (const other of state.nodes) {
    if (ignoreIds.has(other.id)) continue;
    const oL = other.x;
    const oCx = other.x + other.width / 2;
    const oR = other.x + other.width;
    const oT = other.y;
    const oCy = other.y + other.height / 2;
    const oB = other.y + other.height;

    const xChecks = [
      { diff: oCx - mCx, x: oCx, kind: "center" },
      { diff: oL - mL, x: oL, kind: "edge" },
      { diff: oR - mR, x: oR, kind: "edge" },
      { diff: oL - mR, x: oL, kind: "edge" },
      { diff: oR - mL, x: oR, kind: "edge" },
    ];
    for (const c of xChecks) {
      if (Math.abs(c.diff) <= THRESHOLD && (bestDx === null || Math.abs(c.diff) < Math.abs(bestDx.diff))) {
        bestDx = { ...c, y1: Math.min(mT, oT) - 24, y2: Math.max(mB, oB) + 24 };
      }
    }

    const yChecks = [
      { diff: oCy - mCy, y: oCy, kind: "center" },
      { diff: oT - mT, y: oT, kind: "edge" },
      { diff: oB - mB, y: oB, kind: "edge" },
      { diff: oT - mB, y: oT, kind: "edge" },
      { diff: oB - mT, y: oB, kind: "edge" },
    ];
    for (const c of yChecks) {
      if (Math.abs(c.diff) <= THRESHOLD && (bestDy === null || Math.abs(c.diff) < Math.abs(bestDy.diff))) {
        bestDy = { ...c, x1: Math.min(mL, oL) - 24, x2: Math.max(mR, oR) + 24 };
      }
    }
  }

  if (bestDx) {
    snapX = proposedX + bestDx.diff;
    guides.push({ type: "v", x: bestDx.x, y1: bestDx.y1, y2: bestDx.y2, kind: bestDx.kind });
  }
  if (bestDy) {
    snapY = proposedY + bestDy.diff;
    guides.push({ type: "h", y: bestDy.y, x1: bestDy.x1, x2: bestDy.x2, kind: bestDy.kind });
  }

  if (layerGuides) {
    layerGuides.innerHTML = guides
      .map((g) =>
        g.type === "v"
          ? `<line class="smart-guide-line smart-guide-${g.kind}" x1="${g.x}" y1="${g.y1}" x2="${g.x}" y2="${g.y2}" />`
          : `<line class="smart-guide-line smart-guide-${g.kind}" x1="${g.x1}" y1="${g.y}" x2="${g.x2}" y2="${g.y}" />`
      )
      .join("");
  }
  return { x: snapX, y: snapY };
}

let minimapBounds = { minX: 0, minY: 0, width: 1000, height: 650 };

function renderMinimap() {
  if (!minimapSvg) return;
  const stageRect = svg.getBoundingClientRect();
  if (!stageRect.width || !stageRect.height) return;

  const vpLeft = -state.viewport.x / state.viewport.scale;
  const vpTop = -state.viewport.y / state.viewport.scale;
  const vpW = stageRect.width / state.viewport.scale;
  const vpH = stageRect.height / state.viewport.scale;

  let minX = vpLeft;
  let minY = vpTop;
  let maxX = vpLeft + vpW;
  let maxY = vpTop + vpH;

  for (const n of state.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  const pad = 80;
  minX -= pad;
  minY -= pad;
  const bw = Math.max(400, maxX - minX + pad);
  const bh = Math.max(260, maxY - minY + pad);
  minimapBounds = { minX, minY, width: bw, height: bh };

  const W = 180;
  const H = 120;
  const s = Math.min(W / bw, H / bh);
  const ox = (W - bw * s) / 2;
  const oy = (H - bh * s) / 2;
  minimapBounds.s = s;
  minimapBounds.ox = ox;
  minimapBounds.oy = oy;

  const rectsHtml = [...state.nodes]
    .sort((a, b) => (a.kind === "group" ? -1 : 1) - (b.kind === "group" ? -1 : 1))
    .map((n) => {
      const rx = ox + (n.x - minX) * s;
      const ry = oy + (n.y - minY) * s;
      const rw = Math.max(3, n.width * s);
      const rh = Math.max(2.5, n.height * s);
      const isSel = state.selectedIds.includes(n.id);
      if (n.kind === "group") {
        return `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="2" fill="none" stroke="${n.accent || "#38bdf8"}" stroke-width="1" stroke-dasharray="2 1.5" opacity="0.7" />`;
      }
      return `<rect x="${rx}" y="${ry}" width="${rw}" height="${rh}" rx="1.5" fill="${isSel ? "#38bdf8" : (n.accent || "#64748b")}" opacity="${isSel ? 1 : 0.82}" />`;
    })
    .join("");

  const vx = ox + (vpLeft - minX) * s;
  const vy = oy + (vpTop - minY) * s;
  const vw = vpW * s;
  const vh = vpH * s;
  minimapSvg.innerHTML = `${rectsHtml}<rect class="minimap-viewport" x="${vx}" y="${vy}" width="${vw}" height="${vh}" rx="2" />`;
}

if (minimapBox && minimapSvg) {
  let miniDragging = false;
  const jumpToMinimapPoint = (clientX, clientY) => {
    const r = minimapSvg.getBoundingClientRect();
    const mx = ((clientX - r.left) / r.width) * 180;
    const my = ((clientY - r.top) / r.height) * 120;
    const cx = minimapBounds.minX + (mx - (minimapBounds.ox || 0)) / (minimapBounds.s || 1);
    const cy = minimapBounds.minY + (my - (minimapBounds.oy || 0)) / (minimapBounds.s || 1);
    const stageRect = svg.getBoundingClientRect();
    state.viewport.x = stageRect.width / 2 - cx * state.viewport.scale;
    state.viewport.y = stageRect.height / 2 - cy * state.viewport.scale;
    applyViewport();
  };
  minimapBox.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    miniDragging = true;
    jumpToMinimapPoint(e.clientX, e.clientY);
    try { minimapBox.setPointerCapture(e.pointerId); } catch (_) {}
  });
  minimapBox.addEventListener("pointermove", (e) => {
    if (!miniDragging) return;
    jumpToMinimapPoint(e.clientX, e.clientY);
  });
  minimapBox.addEventListener("pointerup", (e) => {
    miniDragging = false;
    try { minimapBox.releasePointerCapture(e.pointerId); } catch (_) {}
  });
}

function renderDiagram() {
  renderEdges();
  layerGroups.innerHTML = "";
  layerNodes.innerHTML = "";
  layerOverlay.style.display = state.nodes.length > 0 ? "none" : "block";

  const ordered = [...state.nodes].sort((a, b) => (a.z_index || 0) - (b.z_index || 0));

  for (const node of ordered) {
    const isSelected =
      (state.selectedType === "node" && state.selectedId === node.id) ||
      state.selectedIds.includes(node.id);
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", `diag-node${isSelected ? " selected" : ""}${node.locked ? " locked" : ""}`);
    g.setAttribute("transform", `translate(${node.x}, ${node.y})`);
    g.dataset.id = node.id;

    let bodyHtml = "";
    if (node.kind === "group") {
      bodyHtml = `
        <rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" rx="14"
              fill="var(--diag-group-bg)" pointer-events="all" stroke="${node.accent}" stroke-width="${node.locked ? "2" : "1.5"}" ${node.locked ? "" : 'stroke-dasharray="6 4"'} />
        <text x="14" y="22" fill="${node.accent}" font-size="11" font-weight="700" letter-spacing="0.06em">${escapeHtml(node.title.toUpperCase())}</text>
        <text x="14" y="38" fill="var(--diag-muted)" font-size="10">${escapeHtml(node.subtitle)}</text>
      `;
    } else if (node.kind === "note") {
      bodyHtml = `
        <rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" rx="10"
              fill="var(--diag-card-bg)" stroke="${node.accent}" stroke-width="1.4" />
        <rect x="0" y="0" width="5" height="${node.height}" rx="2" fill="${node.accent}" />
        <text x="14" y="26" fill="var(--diag-ink)" font-size="12" font-weight="700">${escapeHtml(node.title)}</text>
        <text x="14" y="45" fill="var(--diag-muted)" font-size="11">${escapeHtml(node.subtitle)}</text>
      `;
    } else if (node.kind === "neuron") {
      const r = Math.min(node.width, node.height) / 2, cx = node.width / 2, cy = node.height / 2;
      const fillOp = node.meta?.fillOpacity ?? 0.34;
      bodyHtml = `<circle class="node-outline" cx="${cx}" cy="${cy}" r="${r + 2}" fill="transparent" />`
        + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${node.accent}" fill-opacity="${fillOp}" stroke="${node.accent}" stroke-width="1.35" />`;
    } else if (node.kind === "ellipsis") {
      bodyHtml = `<rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" fill="transparent" />`
        + `<text x="${node.width / 2}" y="${node.height / 2 + 7}" text-anchor="middle" fill="${node.accent}" font-size="22" font-weight="700">⋮</text>`;
    } else if (node.kind === "nn_header") {
      const cx = node.width / 2, actRaw = node.meta?.act || "";
      const katexAct = renderRichTextHtml(actRaw, "var(--diag-muted)");
      const actSvg = katexAct
        ? `<foreignObject x="0" y="39" width="${node.width}" height="28">${katexAct}</foreignObject>`
        : `<text x="${cx}" y="54" text-anchor="middle" fill="var(--diag-muted)" font-size="11.5">${escapeHtml(actRaw)}</text>`;
      bodyHtml = `<rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" fill="transparent" />`
        + `<text x="${cx}" y="18" text-anchor="middle" fill="${node.accent}" font-size="13.5" font-weight="700">${escapeHtml(node.title)}</text>`
        + `<text x="${cx}" y="36" text-anchor="middle" fill="var(--diag-ink)" font-size="12">${escapeHtml(node.subtitle || "")}</text>${actSvg}`;
    } else if (node.kind === "nn_bracket") {
      const w = node.width;
      bodyHtml = `<rect class="node-outline" x="0" y="0" width="${w}" height="${node.height}" fill="transparent" />`
        + `<polyline points="0,0 0,8 ${w},8 ${w},0" fill="none" stroke="${node.accent}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" />`
        + `<text x="${w / 2}" y="27" text-anchor="middle" fill="${node.accent}" font-size="12.5" font-weight="700">${escapeHtml(node.title)}</text>`;
    } else if (node.kind === "formula") {
      const katexHtml = renderRichTextHtml(node.title || "$$E=mc^2$$", "var(--diag-ink)")
        || `<div class="sg-katex-fo" style="color:var(--diag-ink);font-family:ui-monospace,monospace;">${escapeHtml(node.title || "")}</div>`;
      const box = node.meta?.framed !== false
        ? `<rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" rx="10" fill="var(--diag-card)" stroke="${node.accent || "#334155"}" stroke-width="1.2" />`
        : `<rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" fill="transparent" />`;
      bodyHtml = `${box}<foreignObject x="8" y="4" width="${Math.max(20, node.width - 16)}" height="${Math.max(20, node.height - 8)}">${katexHtml}</foreignObject>`;
    } else {
      const glyph = GLYPHS[node.icon] || GLYPHS.container;
      const cx = node.width / 2;
      const tileSize = 42;
      const tileX = cx - tileSize / 2;
      bodyHtml = `
        <rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" rx="12"
              fill="var(--diag-card-bg)" stroke="var(--diag-card-border)" stroke-width="1.4" />
        <rect x="${tileX}" y="10" width="${tileSize}" height="${tileSize}" rx="11" fill="${node.accent}" />
        <g transform="translate(${tileX + 9}, 19)" style="color:${node.glyphColor || "#ffffff"}">${glyph}</g>
        <text x="${cx}" y="68" text-anchor="middle" fill="var(--diag-ink)" font-size="12" font-weight="700">${escapeHtml(node.title)}</text>
        <text x="${cx}" y="84" text-anchor="middle" fill="var(--diag-muted)" font-size="10">${escapeHtml(node.subtitle)}</text>
      `;
    }

    const lockHtml = node.locked
      ? `<text class="lock-badge" x="${node.width - 18}" y="18" title="Bloqueado">🔒</text>`
      : "";

    const portsHtml = `
      <circle class="node-port" data-port="top" cx="${node.width / 2}" cy="0" r="5.5" />
      <circle class="node-port" data-port="right" cx="${node.width}" cy="${node.height / 2}" r="5.5" />
      <circle class="node-port" data-port="bottom" cx="${node.width / 2}" cy="${node.height}" r="5.5" />
      <circle class="node-port" data-port="left" cx="0" cy="${node.height / 2}" r="5.5" />
      <rect class="resize-handle" x="${node.width - 7}" y="${node.height - 7}" width="11" height="11" rx="2.5" />
    `;

    g.innerHTML = bodyHtml + lockHtml + portsHtml;
    if (node.kind === "group") {
      layerGroups.appendChild(g);
    } else {
      layerNodes.appendChild(g);
    }
    attachNodeInteractions(g, node);
  }
  renderMinimap();
}

let connectingFrom = null;

function attachNodeInteractions(el, node) {
  el.querySelectorAll(".node-port").forEach((portEl) => {
    portEl.addEventListener("pointerdown", (e) => {
      if (IS_EMBED) return;
      e.stopPropagation();
      const portName = portEl.dataset.port;
      const startPt = getPortCoords(node, portName);
      connectingFrom = { node, port: portName, startPt };
      stage.classList.add("connecting-mode");
      svg.setPointerCapture(e.pointerId);
    });
  });

  const resizeEl = el.querySelector(".resize-handle");
  if (resizeEl) {
    let resizing = false;
    let startPt = { x: 0, y: 0 };
    let startSize = { w: 0, h: 0 };
    resizeEl.addEventListener("pointerdown", (e) => {
      if (IS_EMBED || node.locked) return;
      e.stopPropagation();
      resizing = true;
      startPt = screenToCanvas(e.clientX, e.clientY);
      startSize = { w: node.width, h: node.height };
      try { resizeEl.setPointerCapture(e.pointerId); } catch (_) {}
    });
    resizeEl.addEventListener("pointermove", (e) => {
      if (!resizing) return;
      const pt = screenToCanvas(e.clientX, e.clientY);
      node.width = Math.max(90, snap(startSize.w + (pt.x - startPt.x)));
      node.height = Math.max(60, snap(startSize.h + (pt.y - startPt.y)));
      renderDiagram();
    });
    resizeEl.addEventListener("pointerup", (e) => {
      if (!resizing) return;
      resizing = false;
      try { resizeEl.releasePointerCapture(e.pointerId); } catch (_) {}
      commitChange();
      renderInspector();
    });
  }

  let dragging = false;
  let dragStartPt = { x: 0, y: 0 };
  let dragOrigins = [];
  let moved = false;

  function getGroupBundle(groupNode) {
    const inside = state.nodes.filter((n) => {
      if (n.id === groupNode.id) return false;
      const cx = n.x + n.width / 2;
      const cy = n.y + n.height / 2;
      return (
        cx >= groupNode.x &&
        cx <= groupNode.x + groupNode.width &&
        cy >= groupNode.y &&
        cy <= groupNode.y + groupNode.height
      );
    });
    return [groupNode, ...inside];
  }

  function findLockedParentGroup(targetNode) {
    const cx = targetNode.x + targetNode.width / 2;
    const cy = targetNode.y + targetNode.height / 2;
    const parents = state.nodes.filter(
      (g) =>
        g.kind === "group" &&
        g.locked &&
        g.id !== targetNode.id &&
        cx >= g.x &&
        cx <= g.x + g.width &&
        cy >= g.y &&
        cy <= g.y + g.height
    );
    if (!parents.length) return null;
    // Si hay grupos anidados bloqueados, mover desde el contenedor más externo
    parents.sort((a, b) => (b.width * b.height) - (a.width * a.height));
    return parents[0];
  }

  function syncSelectionVisuals() {
    svg.querySelectorAll(".diag-node").forEach((domEl) => {
      const id = domEl.dataset.id;
      domEl.classList.toggle("selected", state.selectedIds.includes(id));
    });
    svg.querySelectorAll(".diag-edge").forEach((domEl) => domEl.classList.remove("selected"));
    renderInspector();
  }

  el.addEventListener("pointerdown", (e) => {
    if (e.target.classList.contains("node-port") || e.target.classList.contains("resize-handle") || e.button !== 0) return;
    if (lassoMode && node.kind === "group") return;
    e.stopPropagation();

    if (e.shiftKey) {
      if (state.selectedIds.includes(node.id)) {
        state.selectedIds = state.selectedIds.filter((id) => id !== node.id);
      } else {
        state.selectedIds = [...state.selectedIds, node.id];
      }
      state.selectedType = state.selectedIds.length ? "node" : null;
      state.selectedId = state.selectedIds[0] || null;
      syncSelectionVisuals();
      return;
    }

    const lockedParent = findLockedParentGroup(node);
    const activeGroup =
      (node.kind === "group" && node.locked) ? node
      : lockedParent ? lockedParent
      : (node.kind === "group") ? node
      : null;

    let targets = [];

    if (activeGroup) {
      // Al primer clic en un grupo (o en cualquier nodo de un grupo bloqueado), selecciona y mueve todo el bloque
      const bundle = getGroupBundle(activeGroup);
      state.selectedIds = bundle.map((n) => n.id);
      state.selectedType = "node";
      state.selectedId = activeGroup.id;
      syncSelectionVisuals();
      if (IS_EMBED) return;
      targets = bundle;
    } else {
      if (!state.selectedIds.includes(node.id)) {
        state.selectedIds = [node.id];
        state.selectedType = "node";
        state.selectedId = node.id;
        syncSelectionVisuals();
      }
      if (IS_EMBED) return;
      if (node.locked) {
        showToast("🔒 Nodo bloqueado (desbloquéalo en Propiedades)");
        return;
      }
      if (state.selectedIds.length > 1) {
        const targetMap = new Map();
        for (const n of state.nodes) {
          if (state.selectedIds.includes(n.id) && !n.locked) {
            targetMap.set(n.id, n);
            if (n.kind === "group") {
              getGroupBundle(n).forEach((m) => targetMap.set(m.id, m));
            }
          }
        }
        targets = [...targetMap.values()];
      } else {
        targets = [node];
      }
    }

    dragStartPt = screenToCanvas(e.clientX, e.clientY);
    dragOrigins = targets.map((n) => ({ node: n, ox: n.x, oy: n.y }));
    dragging = true;
    moved = false;
    stage?.classList.add("dragging-node");
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
  });

  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const pt = screenToCanvas(e.clientX, e.clientY);
    const rawDx = pt.x - dragStartPt.x;
    const rawDy = pt.y - dragStartPt.y;
    if (Math.abs(rawDx) > 1 || Math.abs(rawDy) > 1) moved = true;

    const primary = dragOrigins.find((d) => d.node.id === node.id) || dragOrigins[0];
    const ignoreIds = new Set(dragOrigins.map((d) => d.node.id));
    const guided = computeSmartGuides(
      primary.node,
      snap(primary.ox + rawDx),
      snap(primary.oy + rawDy),
      ignoreIds
    );
    const dx = guided.x - primary.ox;
    const dy = guided.y - primary.oy;

    for (const item of dragOrigins) {
      item.node.x = item.ox + dx;
      item.node.y = item.oy + dy;
      const domEl = svg.querySelector(`.diag-node[data-id="${item.node.id}"]`);
      if (domEl) domEl.setAttribute("transform", `translate(${item.node.x}, ${item.node.y})`);
    }
    renderEdges();
    renderMinimap();
  });

  el.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false;
    stage?.classList.remove("dragging-node");
    clearSmartGuides();
    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    if (moved) {
      commitChange();
      renderInspector();
    }
  });

  // Soporte táctil nativo directo para iOS Safari / Android Chrome
  el.addEventListener("touchstart", (e) => {
    if (IS_EMBED || node.locked) return;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (e.target.classList.contains("node-port")) return;
    e.stopPropagation();
    e.preventDefault();
    selectItem("node", node.id);
    renderDiagram();
    if (node.locked) return;
    if (e.target.classList.contains("resize-handle")) {
      const pt = screenToCanvas(t.clientX, t.clientY);
      el._touchResize = { sx: pt.x, sy: pt.y, w: node.width, h: node.height };
      return;
    }
    const pt = screenToCanvas(t.clientX, t.clientY);
    el._touchDrag = { ox: pt.x - node.x, oy: pt.y - node.y };
  }, { passive: false });

  el.addEventListener("touchmove", (e) => {
    if (IS_EMBED) return;
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (el._touchResize) {
      e.stopPropagation();
      e.preventDefault();
      const pt = screenToCanvas(t.clientX, t.clientY);
      node.width = Math.max(90, snap(el._touchResize.w + (pt.x - el._touchResize.sx)));
      node.height = Math.max(60, snap(el._touchResize.h + (pt.y - el._touchResize.sy)));
      renderDiagram();
      return;
    }
    if (el._touchDrag) {
      e.stopPropagation();
      e.preventDefault();
      const pt = screenToCanvas(t.clientX, t.clientY);
      const guided = computeSmartGuides(node, snap(pt.x - el._touchDrag.ox), snap(pt.y - el._touchDrag.oy), new Set([node.id]));
      node.x = guided.x;
      node.y = guided.y;
      renderDiagram();
    }
  }, { passive: false });

  el.addEventListener("touchend", () => {
    if (el._touchDrag || el._touchResize) {
      el._touchDrag = null;
      el._touchResize = null;
      clearSmartGuides();
      commitChange();
      renderInspector();
    }
  });
}

svg.addEventListener("pointermove", (e) => {
  if (connectingFrom) {
    const pt = screenToCanvas(e.clientX, e.clientY);
    const { startPt } = connectingFrom;
    layerDraftEdge.innerHTML = `
      <path d="M ${startPt.x} ${startPt.y} L ${pt.x} ${pt.y}"
            fill="none" stroke="#10b981" stroke-width="2" stroke-dasharray="5 4" />
    `;
    return;
  }
  if (isPanning) {
    state.viewport.x = e.clientX - panStart.x;
    state.viewport.y = e.clientY - panStart.y;
    svg.addEventListener("touchstart", (e) => {
  if (!IS_EMBED && (e.target.closest(".diag-node") || e.target.closest(".diag-edge"))) return;
  if (e.touches.length === 1) {
    const t = e.touches[0];
    svg._touchPan = { sx: t.clientX - state.viewport.x, sy: t.clientY - state.viewport.y };
  } else if (e.touches.length === 2) {
    svg._touchPan = null;
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    svg._pinch = { dist: Math.hypot(dx, dy), scale: state.viewport.scale };
  }
}, { passive: false });

svg.addEventListener("touchmove", (e) => {
  if (e.touches.length === 1 && svg._touchPan) {
    e.preventDefault();
    const t = e.touches[0];
    state.viewport.x = t.clientX - svg._touchPan.sx;
    state.viewport.y = t.clientY - svg._touchPan.sy;
    const composeModal = document.getElementById("composeModal");
const composeTextarea = document.getElementById("composeTextarea");
document.getElementById("btnImportCompose")?.addEventListener("click", () => {
  composeModal?.classList.remove("hidden");
});
document.getElementById("btnCloseCompose")?.addEventListener("click", () => {
  composeModal?.classList.add("hidden");
});
document.getElementById("composeFileInput")?.addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  composeTextarea.value = await file.text();
});
document.getElementById("btnRunComposeImport")?.addEventListener("click", async () => {
  const yamlText = (composeTextarea?.value || "").trim();
  if (!yamlText) { showToast("Pega primero un docker-compose.yml"); return; }
  try {
    const res = await fetch("/api/import/compose", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ yaml: yamlText, title: document.getElementById("docTitle")?.value || "Docker Compose" }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Error al parsear YAML");
    loadDiagramData(data);
    composeModal?.classList.add("hidden");
    showToast(`✓ ${data.nodes.length} servicios importados`);
  } catch (err) {
    showToast(err.message || "YAML inválido");
  }
});

applyViewport();
  } else if (e.touches.length === 2 && svg._pinch) {
    e.preventDefault();
    const dx = e.touches[0].clientX - e.touches[1].clientX;
    const dy = e.touches[0].clientY - e.touches[1].clientY;
    const dist = Math.hypot(dx, dy);
    const nextScale = Math.min(2.4, Math.max(0.15, svg._pinch.scale * (dist / svg._pinch.dist)));
    state.viewport.scale = Number(nextScale.toFixed(2));
    applyViewport();
  }
}, { passive: false });

svg.addEventListener("touchend", () => {
  svg._touchPan = null;
  svg._pinch = null;
});

applyViewport();
  }
});

svg.addEventListener("pointerup", (e) => {
  if (connectingFrom) {
    const pt = screenToCanvas(e.clientX, e.clientY);
    const hitNode = [...state.nodes].reverse().find(
      (n) =>
        n.id !== connectingFrom.node.id &&
        pt.x >= n.x - 10 &&
        pt.x <= n.x + n.width + 10 &&
        pt.y >= n.y - 10 &&
        pt.y <= n.y + n.height + 10
    );

    if (hitNode) {
      const ports = ["top", "right", "bottom", "left"];
      let bestPort = chooseBestPorts(connectingFrom.node, hitNode).target_port;
      let minDist = Infinity;
      for (const p of ports) {
        const c = getPortCoords(hitNode, p);
        const d = Math.hypot(c.x - pt.x, c.y - pt.y);
        if (d < minDist) {
          minDist = d;
          bestPort = p;
        }
      }

      const newEdge = {
        id: nextId("ed"),
        source: connectingFrom.node.id,
        target: hitNode.id,
        source_port: connectingFrom.port,
        target_port: bestPort,
        routing: "bezier",
        line_style: "solid",
        arrow_start: "none",
        arrow_end: "stealth",
        label: "",
        color: null,
        animated: false,
      };
      state.edges.push(newEdge);
      commitChange();
      selectItem("edge", newEdge.id);
    }

    connectingFrom = null;
    layerDraftEdge.innerHTML = "";
    stage.classList.remove("connecting-mode");
    try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
    renderDiagram();
    return;
  }

  if (isPanning) {
    isPanning = false;
    stage.classList.remove("panning");
    try { svg.releasePointerCapture(e.pointerId); } catch (_) {}
  }
});

// --- Selección e Inspector ---
function selectItem(type, id) {
  state.selectedType = type;
  state.selectedId = id;
  state.selectedIds = type === "node" && id ? [id] : [];
  renderInspector();
}

function renderInspector() {
  if (state.selectedIds.length > 1) {
    const selNodes = state.nodes.filter((n) => state.selectedIds.includes(n.id));
    const allLocked = selNodes.every((n) => n.locked);
    inspectorContainer.innerHTML = `
      <div class="placeholder-box" style="text-align:left;">
        <p><strong>${selNodes.length} elementos seleccionados</strong></p>
        <p class="muted">Arrastra cualquiera para moverlos en bloque o usa las acciones rápidas:</p>
      </div>
      <div class="layer-actions" style="margin-top:10px;">
        <button type="button" id="btnMultiRow" class="btn-ghost">═ Fila</button>
        <button type="button" id="btnMultiCol" class="btn-ghost">║ Col</button>
        <button type="button" id="btnMultiDist" class="btn-ghost">⫼ Dist.</button>
      </div>
      <div class="btn-row-actions" style="margin-top:8px;">
        <button type="button" id="btnMultiLock" class="btn-ghost">${allLocked ? "🔓 Desbloquear" : "🔒 Bloquear"}</button>
        <button type="button" id="btnMultiDup" class="btn-ghost">⧉ Duplicar</button>
      </div>
      <div class="btn-row-actions" style="margin-top:8px;">
        <button type="button" id="btnMultiDel" class="btn-danger" style="width:100%;">Eliminar seleccionados</button>
      </div>
    `;
    document.getElementById("btnMultiRow").addEventListener("click", () => document.getElementById("btnAlignRow")?.click());
    document.getElementById("btnMultiCol").addEventListener("click", () => document.getElementById("btnAlignCol")?.click());
    document.getElementById("btnMultiDist").addEventListener("click", () => document.getElementById("btnDistributeH")?.click());
    document.getElementById("btnMultiDup").addEventListener("click", () => duplicateSelectedNodes());
    document.getElementById("btnMultiLock").addEventListener("click", () => {
      const next = !allLocked;
      for (const n of selNodes) n.locked = next;
      commitChange();
      renderDiagram();
      renderInspector();
      showToast(next ? "🔒 Selección bloqueada" : "🔓 Selección desbloqueada");
    });
    document.getElementById("btnMultiDel").addEventListener("click", () => {
      const toDel = new Set(selNodes.filter((n) => !n.locked).map((n) => n.id));
      state.nodes = state.nodes.filter((n) => !toDel.has(n.id));
      state.edges = state.edges.filter((ed) => !toDel.has(ed.source) && !toDel.has(ed.target));
      state.selectedIds = state.selectedIds.filter((id) => !toDel.has(id));
      state.selectedId = state.selectedIds[0] || null;
      state.selectedType = state.selectedId ? "node" : null;
      commitChange();
      renderDiagram();
      renderInspector();
    });
    return;
  }

  if (!state.selectedId) {
    inspectorContainer.innerHTML = `
      <div class="placeholder-box">
        <p><strong>Ningún elemento seleccionado</strong></p>
        <p class="muted">Toca un nodo para editarlo, arrastra desde sus puntos verdes para conectar flechas, o pulsa <strong>&lt;/&gt; Código HTML</strong> arriba para exportar.</p>
      </div>`;
    return;
  }

  if (state.selectedType === "node") {
    const node = state.nodes.find((n) => n.id === state.selectedId);
    if (!node) return;

    const swatchesHtml = ACCENT_PRESETS.map(
      (c) => `<button type="button" class="swatch ${node.accent === c ? "active" : ""}" data-color="${c}" style="background:${c}"></button>`
    ).join("");

    const otherNodes = state.nodes.filter((n) => n.id !== node.id);
    const connectQuickHtml = otherNodes.length > 0 ? `
      <div class="prop-group">
        <label>Conectar flecha hacia...</label>
        <div class="prop-row">
          <select id="quickConnectTarget">
            ${otherNodes.map((n) => `<option value="${n.id}">${escapeHtml(n.title)}</option>`).join("")}
          </select>
          <button type="button" id="btnQuickConnect" class="btn-primary">+ Flecha</button>
        </div>
      </div>` : "";

    inspectorContainer.innerHTML = `
      <div class="prop-group">
        <label>Título principal</label>
        <input type="text" id="propTitle" value="${escapeHtml(node.title)}" />
      </div>
      <div class="prop-group">
        <label>Subtítulo / Tecnología</label>
        <input type="text" id="propSubtitle" value="${escapeHtml(node.subtitle)}" />
      </div>
      <div class="prop-group">
        <label>Logo de tecnología</label>
        <select id="propIcon">
          ${ICON_CHOICES.map((ic) => `<option value="${ic.id}" ${node.icon === ic.id ? "selected" : ""}>${escapeHtml(ic.label)}</option>`).join("")}
        </select>
      </div>
      ${connectQuickHtml}
      <div class="prop-group">
        <label>Color de acento</label>
        <div class="color-swatches">${swatchesHtml}</div>
      </div>
      <div class="prop-row">
        <div class="prop-group">
          <label>Ancho (px)</label>
          <input type="number" id="propWidth" min="90" max="900" step="10" value="${node.width}" />
        </div>
        <div class="prop-group">
          <label>Alto (px)</label>
          <input type="number" id="propHeight" min="60" max="700" step="10" value="${node.height}" />
        </div>
      </div>
      <div class="prop-group">
        <label>Capa y bloqueo</label>
        <div class="layer-actions">
          <button type="button" id="btnToggleLock" class="btn-ghost ${node.locked ? "locked-on" : ""}">${node.locked ? "🔒 Fijo" : "🔓 Libre"}</button>
          <button type="button" id="btnBringFront" class="btn-ghost">⬆ Frente</button>
          <button type="button" id="btnSendBack" class="btn-ghost">⬇ Fondo</button>
        </div>
      </div>
      <div class="btn-row-actions">
        <button type="button" id="btnDuplicateNode" class="btn-ghost">⧉ Duplicar</button>
        <button type="button" id="btnDeleteNode" class="btn-danger">Eliminar</button>
      </div>
    `;

    document.getElementById("propTitle").addEventListener("input", (e) => {
      node.title = e.target.value;
      renderDiagram();
    });
    document.getElementById("propSubtitle").addEventListener("input", (e) => {
      node.subtitle = e.target.value;
      renderDiagram();
    });
    document.getElementById("propIcon").addEventListener("change", (e) => {
      node.icon = e.target.value;
      commitChange();
      renderDiagram();
    });
    document.getElementById("propWidth").addEventListener("input", (e) => {
      node.width = Math.max(90, Number(e.target.value) || 130);
      renderDiagram();
    });
    document.getElementById("propHeight").addEventListener("input", (e) => {
      node.height = Math.max(60, Number(e.target.value) || 96);
      renderDiagram();
    });
    document.getElementById("btnToggleLock").addEventListener("click", () => {
      node.locked = !node.locked;
      commitChange();
      renderDiagram();
      renderInspector();
      showToast(node.locked ? "🔒 Contenedor/nodo bloqueado" : "🔓 Desbloqueado");
    });
    document.getElementById("btnBringFront").addEventListener("click", () => {
      const maxZ = Math.max(0, ...state.nodes.map((n) => n.z_index || 0));
      node.z_index = maxZ + 1;
      commitChange();
      renderDiagram();
      showToast("⬆ Enviado al frente");
    });
    document.getElementById("btnSendBack").addEventListener("click", () => {
      const minZ = Math.min(0, ...state.nodes.map((n) => n.z_index || 0));
      node.z_index = minZ - 1;
      commitChange();
      renderDiagram();
      showToast("⬇ Enviado al fondo");
    });
    inspectorContainer.querySelectorAll(".swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        node.accent = btn.dataset.color;
        renderDiagram();
        renderInspector();
      });
    });
    document.getElementById("btnQuickConnect")?.addEventListener("click", () => {
      const targetId = document.getElementById("quickConnectTarget").value;
      const tgt = state.nodes.find((n) => n.id === targetId);
      if (!tgt) return;
      const ports = chooseBestPorts(node, tgt);
      const newEdge = {
        id: nextId("ed"),
        source: node.id,
        target: tgt.id,
        source_port: ports.source_port,
        target_port: ports.target_port,
        routing: "bezier",
        line_style: "solid",
        arrow_start: "none",
        arrow_end: "stealth",
        label: "",
        color: null,
        animated: false,
      };
      state.edges.push(newEdge);
      selectItem("edge", newEdge.id);
      renderDiagram();
    });
    document.getElementById("btnDuplicateNode").addEventListener("click", () => duplicateNode(node));
    document.getElementById("btnDeleteNode").addEventListener("click", () => {
      state.nodes = state.nodes.filter((n) => n.id !== node.id);
      state.edges = state.edges.filter((ed) => ed.source !== node.id && ed.target !== node.id);
      state.selectedId = null;
      state.selectedType = null;
      renderDiagram();
      renderInspector();
    });
    return;
  }

  if (state.selectedType === "edge") {
    const edge = state.edges.find((ed) => ed.id === state.selectedId);
    if (!edge) return;

    const currentColor = edge.color || defaultEdgeColor();
    const swatchesHtml = ACCENT_PRESETS.map(
      (c) => `<button type="button" class="swatch ${currentColor === c ? "active" : ""}" data-color="${c}" style="background:${c}"></button>`
    ).join("");

    const portOptions = [
      { id: "left", label: "Izquierda" },
      { id: "right", label: "Derecha" },
      { id: "top", label: "Arriba" },
      { id: "bottom", label: "Abajo" },
    ];

    inspectorContainer.innerHTML = `
      <div class="prop-group">
        <label>Etiqueta del conector</label>
        <input type="text" id="edgeLabel" placeholder="Ej: ingesta, SQL, REST, HTTP..." value="${escapeHtml(edge.label || "")}" />
      </div>
      <div class="prop-group">
        <label>Geometría de línea</label>
        <select id="edgeRouting">
          ${ROUTING_TYPES.map((r) => `<option value="${r.id}" ${edge.routing === r.id ? "selected" : ""}>${r.label}</option>`).join("")}
        </select>
      </div>
      <div class="prop-group">
        <label>Estilo de trazo</label>
        <select id="edgeLineStyle">
          ${LINE_STYLES.map((s) => `<option value="${s.id}" ${edge.line_style === s.id ? "selected" : ""}>${s.label}</option>`).join("")}
        </select>
      </div>
      <div class="prop-row">
        <div class="prop-group">
          <label>Punta origen</label>
          <select id="edgeArrowStart">
            ${ARROW_TYPES.map((a) => `<option value="${a.id}" ${edge.arrow_start === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </div>
        <div class="prop-group">
          <label>Punta destino</label>
          <select id="edgeArrowEnd">
            ${ARROW_TYPES.map((a) => `<option value="${a.id}" ${edge.arrow_end === a.id ? "selected" : ""}>${a.label}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="prop-row">
        <div class="prop-group">
          <label>Puerto origen</label>
          <select id="edgeSrcPort">
            ${portOptions.map((p) => `<option value="${p.id}" ${edge.source_port === p.id ? "selected" : ""}>${p.label}</option>`).join("")}
          </select>
        </div>
        <div class="prop-group">
          <label>Puerto destino</label>
          <select id="edgeTgtPort">
            ${portOptions.map((p) => `<option value="${p.id}" ${edge.target_port === p.id ? "selected" : ""}>${p.label}</option>`).join("")}
          </select>
        </div>
      </div>
      <div class="prop-group">
        <label class="toggle-chip">
          <input type="checkbox" id="edgeAnimated" ${edge.animated ? "checked" : ""} />
          <span>Animar flujo de datos (pulso CSS)</span>
        </label>
      </div>
      <div class="prop-group">
        <label>Color de flecha</label>
        <div class="color-swatches">${swatchesHtml}</div>
      </div>
      <button type="button" id="btnDeleteEdge" class="btn-danger">Eliminar conector</button>
    `;

    document.getElementById("edgeLabel").addEventListener("input", (e) => {
      edge.label = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeRouting").addEventListener("change", (e) => {
      edge.routing = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeLineStyle").addEventListener("change", (e) => {
      edge.line_style = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeArrowStart").addEventListener("change", (e) => {
      edge.arrow_start = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeArrowEnd").addEventListener("change", (e) => {
      edge.arrow_end = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeSrcPort").addEventListener("change", (e) => {
      edge.source_port = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeTgtPort").addEventListener("change", (e) => {
      edge.target_port = e.target.value;
      renderEdges();
    });
    document.getElementById("edgeAnimated").addEventListener("change", (e) => {
      edge.animated = e.target.checked;
      renderEdges();
    });
    inspectorContainer.querySelectorAll(".swatch").forEach((btn) => {
      btn.addEventListener("click", () => {
        edge.color = btn.dataset.color;
        renderEdges();
        renderInspector();
      });
    });
    document.getElementById("btnDeleteEdge").addEventListener("click", () => {
      state.edges = state.edges.filter((ed) => ed.id !== edge.id);
      state.selectedId = null;
      state.selectedType = null;
      renderEdges();
      renderInspector();
    });
  }
}

// --- Modal Exportar Código HTML / SVG ---
const exportModal = document.getElementById("exportModal");
const exportCodeArea = document.getElementById("exportCodeArea");
const expFormatHtml = document.getElementById("expFormatHtml");
const expFormatSvg = document.getElementById("expFormatSvg");
const expFormatMermaid = document.getElementById("expFormatMermaid");
const expTransparent = document.getElementById("expTransparent");
let exportMode = "html";

function setExportMode(mode) {
  exportMode = mode;
  expFormatHtml?.classList.toggle("active", mode === "html");
  expFormatSvg?.classList.toggle("active", mode === "svg");
  expFormatMermaid?.classList.toggle("active", mode === "mermaid");
  refreshExportCode();
}

function refreshExportCode() {
  const opts = {
    theme: state.theme,
    transparentBg: expTransparent.checked,
  };
  if (exportMode === "html") {
    exportCodeArea.value = generateHtmlSnippet(state, opts);
  } else if (exportMode === "svg") {
    exportCodeArea.value = generateCleanSvg(state, opts);
  } else {
    exportCodeArea.value = generateMermaid(state, "LR");
  }
}

document.getElementById("btnExportHtml").addEventListener("click", () => {
  refreshExportCode();
  exportModal.classList.remove("hidden");
});

document.getElementById("btnCloseExport").addEventListener("click", () => {
  exportModal.classList.add("hidden");
});

expFormatHtml.addEventListener("click", () => setExportMode("html"));
expFormatSvg.addEventListener("click", () => setExportMode("svg"));
expFormatMermaid?.addEventListener("click", () => setExportMode("mermaid"));

expTransparent.addEventListener("change", refreshExportCode);

document.getElementById("btnCopyCode").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(exportCodeArea.value);
    showToast("✓ Código copiado al portapapeles");
  } catch {
    exportCodeArea.select();
    document.execCommand("copy");
    showToast("✓ Código seleccionado y copiado");
  }
});

function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("btnDownloadPng").addEventListener("click", async () => {
  const scale = Number(document.getElementById("pngScaleSelect").value) || 2;
  try {
    showToast(`Generando PNG ${scale}x...`);
    const blob = await exportSvgToPng(state, {
      theme: state.theme,
      transparentBg: expTransparent.checked,
      scale,
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `arquitectura_${scale}x.png`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`✓ Descargado arquitectura_${scale}x.png`);
  } catch (err) {
    showToast("Error al exportar PNG");
  }
});

document.getElementById("btnDownloadSvg").addEventListener("click", () => {
  const svgOnly = generateCleanSvg(state, {
    theme: state.theme,
    transparentBg: expTransparent.checked,
  });
  triggerDownload("arquitectura.svg", svgOnly, "image/svg+xml");
});

document.getElementById("btnDownloadDrawio")?.addEventListener("click", () => {
  const xml = generateDrawioXml(state);
  triggerDownload("arquitectura.drawio", xml, "application/xml");
  showToast("✓ Descargado arquitectura.drawio");
});

document.getElementById("btnDownloadPdf")?.addEventListener("click", () => {
  try {
    exportSvgToPdf(state, {
      theme: state.theme,
      transparentBg: expTransparent.checked,
    });
    showToast("🖨 Usa 'Guardar como PDF' en la ventana de impresión");
  } catch (err) {
    showToast(err.message || "No se pudo abrir la vista PDF");
  }
});

document.getElementById("btnDownloadJson").addEventListener("click", () => {
  const payload = {
    title: state.title,
    theme: state.theme,
    grid_size: state.gridSize,
    nodes: state.nodes,
    edges: state.edges,
  };
  triggerDownload("arquitectura.json", JSON.stringify(payload, null, 2), "application/json");
});

// --- Guardar / Cargar Servidor y Plantillas ---
const openModal = document.getElementById("openModal");
const savedDiagramsList = document.getElementById("savedDiagramsList");

function loadDocumentObject(doc) {
  state.title = doc.title || "Arquitectura sin título";
  document.getElementById("docTitle").value = state.title;
  if (doc.theme === "light" || doc.theme === "dark") {
    setDiagramTheme(doc.theme);
  }
  state.nodes = Array.isArray(doc.nodes) ? doc.nodes : [];
  state.edges = Array.isArray(doc.edges) ? doc.edges : [];
  state.selectedId = null;
  state.selectedType = null;
  state.viewport = { x: 20, y: 20, scale: 1 };
  applyViewport();
  commitChange();
  renderDiagram();
  renderInspector();
  openModal.classList.add("hidden");
}

document.getElementById("btnSaveServer").addEventListener("click", async () => {
  try {
    const res = await fetch("/api/diagrams", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        title: state.title,
        theme: state.theme,
        grid_size: state.gridSize,
        nodes: state.nodes,
        edges: state.edges,
      }),
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    showToast(`✓ Guardado (${data.id}.json)`);
  } catch {
    showToast("Error al guardar en el servidor");
  }
});

document.getElementById("btnTemplates").addEventListener("click", async () => {
  openModal.classList.remove("hidden");
  savedDiagramsList.innerHTML = `<span style="font-size:11px;color:var(--ui-muted);">Cargando...</span>`;
  try {
    const res = await fetch("/api/diagrams");
    const data = await res.json();
    if (!data.diagrams?.length) {
      savedDiagramsList.innerHTML = `<span style="font-size:11px;color:var(--ui-muted);">Aún no hay diagramas guardados en el servidor.</span>`;
      return;
    }
    savedDiagramsList.innerHTML = "";
    for (const item of data.diagrams) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "list-item-btn";
      btn.innerHTML = `<strong>${escapeHtml(item.title)}</strong><span>${item.nodes} nodos · ${item.edges} conectores (${escapeHtml(item.id)}.json)</span>`;
      btn.addEventListener("click", async () => {
        const r = await fetch(`/api/diagrams/${encodeURIComponent(item.id)}`);
        if (r.ok) loadDocumentObject(await r.json());
      });
      savedDiagramsList.appendChild(btn);
    }
  } catch {
    savedDiagramsList.innerHTML = `<span style="font-size:11px;color:#fca5a5;">No se pudo consultar el servidor.</span>`;
  }
});

document.getElementById("btnCloseOpen").addEventListener("click", () => {
  openModal.classList.add("hidden");
});

document.getElementById("fileImportJson").addEventListener("change", async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const text = await file.text();
  loadDocumentObject(JSON.parse(text));
});

// Plantilla 1: Medallion + Dagster + FastAPI
document.getElementById("btnLoadSampleMedallion").addEventListener("click", () => {
  loadDocumentObject({
    title: "Pipeline Medallion · Lakehouse + API REST",
    theme: state.theme,
    nodes: [
      { id: "g1", kind: "group", icon: "stage", title: "DATOS", subtitle: "Fuente externa", x: 40, y: 140, width: 180, height: 150, accent: "#64748b" },
      { id: "g2", kind: "group", icon: "stage", title: "LAKEHOUSE S3", subtitle: "Capas Medallion", x: 260, y: 140, width: 520, height: 150, accent: "#3b82f6" },
      { id: "g3", kind: "group", icon: "stage", title: "SERVICIO", subtitle: "Consumo Web", x: 820, y: 140, width: 340, height: 150, accent: "#10b981" },
      { id: "n1", kind: "node", icon: "api", title: "Open-Meteo", subtitle: "API REST", x: 60, y: 180, width: 140, height: 94, accent: "#38bdf8", glyphColor: "#ffffff" },
      { id: "n2", kind: "node", icon: "bronze", title: "bronze", subtitle: "JSON crudo", x: 280, y: 180, width: 140, height: 94, accent: "#b45309", glyphColor: "#ffffff" },
      { id: "n3", kind: "node", icon: "silver", title: "silver", subtitle: "Parquet limpio", x: 450, y: 180, width: 140, height: 94, accent: "#94a3b8", glyphColor: "#0f172a" },
      { id: "n4", kind: "node", icon: "gold", title: "gold", subtitle: "dbt + 10 tests", x: 620, y: 180, width: 140, height: 94, accent: "#eab308", glyphColor: "#422006" },
      { id: "n5", kind: "node", icon: "fastapi", title: "FastAPI", subtitle: "API REST lectura", x: 840, y: 180, width: 140, height: 94, accent: "#0d9488", glyphColor: "#ffffff" },
      { id: "n6", kind: "node", icon: "django", title: "Django + ECharts", subtitle: "Dashboard Web", x: 1000, y: 180, width: 140, height: 94, accent: "#10b981", glyphColor: "#ffffff" },
      { id: "n7", kind: "node", icon: "dagster", title: "Dagster", subtitle: "Orquestación horaria", x: 450, y: 20, width: 140, height: 94, accent: "#6366f1", glyphColor: "#ffffff" },
    ],
    edges: [
      { id: "e1", source: "n1", target: "n2", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "ingesta", animated: true },
      { id: "e2", source: "n2", target: "n3", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "DuckDB" },
      { id: "e3", source: "n3", target: "n4", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "dbt" },
      { id: "e4", source: "n4", target: "n5", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "SQL" },
      { id: "e5", source: "n5", target: "n6", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "JSON" },
      { id: "e6", source: "n7", target: "n2", source_port: "left", target_port: "top", routing: "bezier", line_style: "dashed", arrow_start: "none", arrow_end: "open", label: "" },
      { id: "e7", source: "n7", target: "n3", source_port: "bottom", target_port: "top", routing: "straight", line_style: "dashed", arrow_start: "none", arrow_end: "open", label: "cron 1h" },
      { id: "e8", source: "n7", target: "n4", source_port: "right", target_port: "top", routing: "bezier", line_style: "dashed", arrow_start: "none", arrow_end: "open", label: "" },
    ],
  });
});

// Plantilla 2: Infraestructura / Microservicios ortogonal
document.getElementById("btnLoadSampleInfra").addEventListener("click", () => {
  loadDocumentObject({
    title: "Arquitectura Web + IA Local · Ortogonal",
    theme: state.theme,
    nodes: [
      { id: "u1", kind: "node", icon: "user", title: "Usuario", subtitle: "Navegador HTTPS", x: 40, y: 140, width: 130, height: 94, accent: "#6366f1", glyphColor: "#ffffff" },
      { id: "p1", kind: "node", icon: "traefik", title: "Reverse Proxy", subtitle: "Traefik / Nginx", x: 240, y: 140, width: 140, height: 94, accent: "#10b981", glyphColor: "#ffffff" },
      { id: "b1", kind: "node", icon: "fastapi", title: "Django / FastAPI", subtitle: "App Principal", x: 460, y: 140, width: 150, height: 94, accent: "#0d9488", glyphColor: "#ffffff" },
      { id: "d1", kind: "node", icon: "postgres", title: "PostgreSQL", subtitle: "Base transaccional", x: 700, y: 40, width: 140, height: 94, accent: "#3b82f6", glyphColor: "#ffffff" },
      { id: "d2", kind: "node", icon: "redis", title: "Redis", subtitle: "Caché / Sesiones", x: 700, y: 150, width: 140, height: 94, accent: "#dc2626", glyphColor: "#ffffff" },
      { id: "d3", kind: "node", icon: "ollama", title: "Ollama LLM", subtitle: "Inferencia GPU", x: 700, y: 260, width: 140, height: 94, accent: "#ec4899", glyphColor: "#ffffff" },
    ],
    edges: [
      { id: "ie1", source: "u1", target: "p1", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "solid", arrow_start: "none", arrow_end: "triangle", label: "HTTPS" },
      { id: "ie2", source: "p1", target: "b1", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "solid", arrow_start: "none", arrow_end: "triangle", label: ":8000" },
      { id: "ie3", source: "b1", target: "d1", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "solid", arrow_start: "triangle", arrow_end: "triangle", label: "SQL" },
      { id: "ie4", source: "b1", target: "d2", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "dotted", arrow_start: "none", arrow_end: "open", label: "TTL" },
      { id: "ie5", source: "b1", target: "d3", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "dashed", arrow_start: "circle", arrow_end: "stealth", label: "/v1/chat", animated: true },
    ],
  });
});

// Plantilla 3: RAG Pipeline + IA Local
document.getElementById("btnLoadSampleRag")?.addEventListener("click", () => {
  loadDocumentObject({
    title: "RAG Pipeline · IA Local (Ollama + ChromaDB)",
    theme: state.theme,
    nodes: [
      { id: "rg1", kind: "group", icon: "stage", title: "Ingesta & Embeddings", subtitle: "Indexación documental", x: 30, y: 30, width: 390, height: 170, accent: "#8b5cf6", z_index: -1 },
      { id: "rg2", kind: "group", icon: "stage", title: "Consulta & Generación RAG", subtitle: "Inferencia en tiempo real", x: 30, y: 230, width: 830, height: 180, accent: "#10b981", z_index: -1 },
      { id: "r1", kind: "node", icon: "s3", title: "Documentos S3", subtitle: "PDF / Markdown", x: 55, y: 80, width: 140, height: 94, accent: "#f97316", glyphColor: "#ffffff" },
      { id: "r2", kind: "node", icon: "vector", title: "ChromaDB", subtitle: "Índice Vectorial", x: 255, y: 80, width: 140, height: 94, accent: "#8b5cf6", glyphColor: "#ffffff" },
      { id: "r3", kind: "node", icon: "user", title: "Usuario", subtitle: "Chat Web", x: 55, y: 285, width: 130, height: 94, accent: "#6366f1", glyphColor: "#ffffff" },
      { id: "r4", kind: "node", icon: "fastapi", title: "API RAG", subtitle: "FastAPI / LangChain", x: 255, y: 285, width: 150, height: 94, accent: "#0d9488", glyphColor: "#ffffff" },
      { id: "r5", kind: "node", icon: "rag", title: "Orquestador RAG", subtitle: "Contexto + Prompt", x: 475, y: 285, width: 150, height: 94, accent: "#a855f7", glyphColor: "#ffffff" },
      { id: "r6", kind: "node", icon: "ollama", title: "Ollama LLM", subtitle: "Llama 3 / Qwen", x: 690, y: 285, width: 145, height: 94, accent: "#ec4899", glyphColor: "#ffffff" },
    ],
    edges: [
      { id: "re1", source: "r1", target: "r2", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Chunks + Embed" },
      { id: "re2", source: "r3", target: "r4", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Query" },
      { id: "re3", source: "r4", target: "r5", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Top-K" },
      { id: "re4", source: "r2", target: "r5", source_port: "bottom", target_port: "top", routing: "orthogonal", line_style: "dashed", arrow_start: "circle", arrow_end: "stealth", label: "Similitud", animated: true },
      { id: "re5", source: "r5", target: "r6", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Prompt + Docs", animated: true },
    ],
  });
});

// Plantilla 4: Streaming & Big Data (Kafka + Spark + S3)
document.getElementById("btnLoadSampleStreaming")?.addEventListener("click", () => {
  loadDocumentObject({
    title: "Streaming & Lakehouse · Kafka + Apache Spark + S3",
    theme: state.theme,
    nodes: [
      { id: "sg_lh", kind: "group", icon: "stage", title: "Data Lakehouse", subtitle: "Parquet / Iceberg", x: 460, y: 30, width: 390, height: 310, accent: "#f59e0b", z_index: -1 },
      { id: "s1", kind: "node", icon: "api", title: "Eventos IoT / App", subtitle: "Productores JSON", x: 40, y: 140, width: 145, height: 94, accent: "#0ea5e9", glyphColor: "#ffffff" },
      { id: "s2", kind: "node", icon: "kafka", title: "Apache Kafka", subtitle: "Tópicos particionados", x: 245, y: 140, width: 150, height: 94, accent: "#334155", glyphColor: "#ffffff" },
      { id: "s3", kind: "node", icon: "spark", title: "Apache Spark", subtitle: "Structured Streaming", x: 485, y: 80, width: 150, height: 94, accent: "#e25a1c", glyphColor: "#ffffff" },
      { id: "s4", kind: "node", icon: "s3", title: "S3 / MinIO", subtitle: "Bronze / Silver / Gold", x: 685, y: 80, width: 145, height: 94, accent: "#f97316", glyphColor: "#ffffff" },
      { id: "s5", kind: "node", icon: "duckdb", title: "DuckDB + dbt", subtitle: "Modelado analítico", x: 485, y: 220, width: 150, height: 94, accent: "#eab308", glyphColor: "#111827" },
      { id: "s6", kind: "node", icon: "echarts", title: "BI / Dashboards", subtitle: "ECharts / Grafana", x: 685, y: 220, width: 145, height: 94, accent: "#6366f1", glyphColor: "#ffffff" },
    ],
    edges: [
      { id: "se1", source: "s1", target: "s2", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Events/s", animated: true },
      { id: "se2", source: "s2", target: "s3", source_port: "right", target_port: "left", routing: "orthogonal", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Consumer", animated: true },
      { id: "se3", source: "s3", target: "s4", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "Parquet" },
      { id: "se4", source: "s4", target: "s5", source_port: "bottom", target_port: "right", routing: "orthogonal", line_style: "dashed", arrow_start: "none", arrow_end: "stealth", label: "SQL" },
      { id: "se5", source: "s5", target: "s6", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "KPIs" },
    ],
  });
});

// Plantilla 5: Kubernetes + CI/CD + Observabilidad
document.getElementById("btnLoadSampleK8s")?.addEventListener("click", () => {
  loadDocumentObject({
    title: "Kubernetes Cluster · CI/CD + Observabilidad",
    theme: state.theme,
    nodes: [
      { id: "kg1", kind: "group", icon: "network", title: "Kubernetes Cluster (Prod)", subtitle: "Namespace: app-prod", x: 240, y: 30, width: 610, height: 320, accent: "#326ce5", z_index: -1 },
      { id: "k1", kind: "node", icon: "git", title: "Git / Actions", subtitle: "Build & Push OCI", x: 40, y: 90, width: 145, height: 94, accent: "#f05032", glyphColor: "#ffffff" },
      { id: "k2", kind: "node", icon: "traefik", title: "Ingress Traefik", subtitle: "TLS Let's Encrypt", x: 270, y: 90, width: 145, height: 94, accent: "#10b981", glyphColor: "#ffffff" },
      { id: "k3", kind: "node", icon: "k8s", title: "Pods Microservicios", subtitle: "HPA 2..10 réplicas", x: 475, y: 90, width: 155, height: 94, accent: "#326ce5", glyphColor: "#ffffff" },
      { id: "k4", kind: "node", icon: "postgres", title: "PostgreSQL HA", subtitle: "StatefulSet + PVC", x: 685, y: 90, width: 145, height: 94, accent: "#3b82f6", glyphColor: "#ffffff" },
      { id: "k5", kind: "node", icon: "sso", title: "Authentik SSO", subtitle: "OIDC / JWT", x: 270, y: 230, width: 145, height: 94, accent: "#fd4b2d", glyphColor: "#ffffff" },
      { id: "k6", kind: "node", icon: "grafana", title: "Grafana + Prom", subtitle: "Métricas & Alertas", x: 475, y: 230, width: 155, height: 94, accent: "#f46800", glyphColor: "#ffffff" },
    ],
    edges: [
      { id: "ke1", source: "k1", target: "k3", source_port: "right", target_port: "top", routing: "orthogonal", line_style: "dashed", arrow_start: "none", arrow_end: "stealth", label: "Deploy" },
      { id: "ke2", source: "k2", target: "k3", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "HTTP/2" },
      { id: "ke3", source: "k2", target: "k5", source_port: "bottom", target_port: "top", routing: "orthogonal", line_style: "dotted", arrow_start: "none", arrow_end: "open", label: "Auth" },
      { id: "ke4", source: "k3", target: "k4", source_port: "right", target_port: "left", routing: "bezier", line_style: "solid", arrow_start: "none", arrow_end: "stealth", label: "TCP 5432" },
      { id: "ke5", source: "k3", target: "k6", source_port: "bottom", target_port: "top", routing: "orthogonal", line_style: "dashed", arrow_start: "none", arrow_end: "stealth", label: "/metrics", animated: true },
    ],
  });
});

// --- Importar Mermaid ---
const mermaidModal = document.getElementById("mermaidModal");
const mermaidTextarea = document.getElementById("mermaidTextarea");
document.getElementById("btnImportMermaid")?.addEventListener("click", () => {
  mermaidModal?.classList.remove("hidden");
  mermaidTextarea?.focus();
});
document.getElementById("btnCloseMermaid")?.addEventListener("click", () => {
  mermaidModal?.classList.add("hidden");
});
mermaidModal?.addEventListener("click", (e) => {
  if (e.target === mermaidModal) mermaidModal.classList.add("hidden");
});
document.getElementById("btnMermaidSample")?.addEventListener("click", () => {
  if (!mermaidTextarea) return;
  mermaidTextarea.value = `flowchart LR
  U[Usuario Web] -->|HTTPS| P[Traefik Proxy]
  subgraph Backend
    P --> API[FastAPI App]
    API --> W[PySpark Worker]
  end
  API --> DB[(PostgreSQL)]
  API -.-> R[(Redis Cache)]
  W --> S3[(S3 Lakehouse)]`;
});
document.getElementById("btnRunMermaidImport")?.addEventListener("click", async () => {
  const code = (mermaidTextarea?.value || "").trim();
  if (!code) {
    showToast("Pega primero un diagrama Mermaid");
    return;
  }
  try {
    const res = await fetch("/api/import/mermaid", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mermaid: code, title: "Arquitectura Mermaid" }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.detail || "Error al parsear Mermaid");
    loadDocumentObject(data);
    mermaidModal?.classList.add("hidden");
    showToast(`🧜 Mermaid importado (${data.nodes.length} elementos)`);
  } catch (err) {
    showToast(err.message || "Error al importar Mermaid");
  }
});

// --- Pan & Zoom ---
let isPanning = false;
let panStart = { x: 0, y: 0 };

svg.addEventListener("pointerdown", (e) => {
  if (e.pointerType === "touch") return;
  const hitNodeEl = e.target.closest?.(".diag-node");
  const hitNodeObj = hitNodeEl ? state.nodes.find((n) => n.id === hitNodeEl.dataset.id) : null;
  const isBg = e.target.id === "gridBackdrop" || e.target === svg || (lassoMode && hitNodeObj?.kind === "group");
  if (isBg && e.button === 0 && (e.shiftKey || lassoMode)) {
    if (lassoMode && hitNodeObj?.kind === "group") {
      e.stopPropagation();
    }
    e.preventDefault();
    const stageRect = stage.getBoundingClientRect();
    const startScreen = { x: e.clientX - stageRect.left, y: e.clientY - stageRect.top };
    const start = screenToCanvas(e.clientX, e.clientY);
    const countEl = lassoBoxEl.querySelector(".lasso-overlay-count");
    lassoBoxEl.classList.remove("hidden");
    lassoBoxEl.style.left = `${startScreen.x}px`;
    lassoBoxEl.style.top = `${startScreen.y}px`;
    lassoBoxEl.style.width = "0px";
    lassoBoxEl.style.height = "0px";
    if (countEl) countEl.textContent = "";

    const onMove = (ev) => {
      const sx = ev.clientX - stageRect.left;
      const sy = ev.clientY - stageRect.top;
      const left = Math.min(startScreen.x, sx);
      const top = Math.min(startScreen.y, sy);
      const sw = Math.abs(sx - startScreen.x);
      const sh = Math.abs(sy - startScreen.y);

      lassoBoxEl.style.left = `${left}px`;
      lassoBoxEl.style.top = `${top}px`;
      lassoBoxEl.style.width = `${sw}px`;
      lassoBoxEl.style.height = `${sh}px`;

      const cur = screenToCanvas(ev.clientX, ev.clientY);
      const x = Math.min(start.x, cur.x);
      const y = Math.min(start.y, cur.y);
      const x2 = Math.max(start.x, cur.x);
      const y2 = Math.max(start.y, cur.y);

      let hitCount = 0;
      svg.querySelectorAll(".diag-node").forEach((el) => {
        const n = state.nodes.find((item) => item.id === el.dataset.id);
        if (!n) return;
        const hit = n.x < x2 && (n.x + n.width) > x && n.y < y2 && (n.y + n.height) > y;
        el.classList.toggle("lasso-preview", hit);
        if (hit) hitCount++;
      });

      if (countEl) {
        countEl.textContent = hitCount > 0 ? `${hitCount} ${hitCount === 1 ? "nodo" : "nodos"}` : "";
        countEl.classList.toggle("visible", hitCount > 0);
      }
    };

    const onUp = (ev) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      lassoBoxEl.classList.add("hidden");
      if (layerMarquee) layerMarquee.innerHTML = "";
      svg.querySelectorAll(".diag-node.lasso-preview").forEach((el) => el.classList.remove("lasso-preview"));
      const cur = screenToCanvas(ev.clientX, ev.clientY);
      const x1 = Math.min(start.x, cur.x);
      const y1 = Math.min(start.y, cur.y);
      const x2 = Math.max(start.x, cur.x);
      const y2 = Math.max(start.y, cur.y);
      const hit = state.nodes
        .filter((n) => !n.locked && n.x + n.width >= x1 && n.x <= x2 && n.y + n.height >= y1 && n.y <= y2)
        .map((n) => n.id);
      state.selectedIds = hit;
      state.selectedId = hit[0] || null;
      state.selectedType = hit.length ? "node" : null;
      renderDiagram();
      renderInspector();
      if (hit.length) showToast(`⬚ ${hit.length} elemento(s) seleccionado(s)`);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return;
  }

  if (isBg || e.button === 1) {
    state.selectedId = null;
    state.selectedType = null;
    state.selectedIds = [];
    renderDiagram();
    renderInspector();
    isPanning = true;
    panStart = { x: e.clientX - state.viewport.x, y: e.clientY - state.viewport.y };
    stage.classList.add("panning");
    svg.setPointerCapture(e.pointerId);
  }
});

svg.addEventListener("wheel", (e) => {
  e.preventDefault();
  const rect = svg.getBoundingClientRect();
  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const factor = e.deltaY < 0 ? 1.1 : 0.9;
  const nextScale = Math.min(2.5, Math.max(0.15, state.viewport.scale * factor));
  const ratio = nextScale / state.viewport.scale;
  state.viewport.x = mx - (mx - state.viewport.x) * ratio;
  state.viewport.y = my - (my - state.viewport.y) * ratio;
  state.viewport.scale = nextScale;
  applyViewport();
}, { passive: false });

document.getElementById("btnZoomIn").addEventListener("click", () => {
  state.viewport.scale = Math.min(2.5, state.viewport.scale * 1.15);
  applyViewport();
});
document.getElementById("btnZoomOut").addEventListener("click", () => {
  state.viewport.scale = Math.max(0.15, state.viewport.scale / 1.15);
  applyViewport();
});
document.getElementById("btnZoomReset").addEventListener("click", () => {
  state.viewport = { x: 0, y: 0, scale: 1 };
  applyViewport();
});

const btnDark = document.getElementById("btnThemeDark");
const btnLight = document.getElementById("btnThemeLight");
function setDiagramTheme(theme) {
  state.theme = theme;
  stage.dataset.diagramTheme = theme;
  btnDark.classList.toggle("active", theme === "dark");
  btnLight.classList.toggle("active", theme === "light");
  renderEdges();
}
btnDark.addEventListener("click", () => setDiagramTheme("dark"));
btnLight.addEventListener("click", () => setDiagramTheme("light"));

document.getElementById("chkSnap").addEventListener("change", (e) => {
  state.snapToGrid = e.target.checked;
});
document.getElementById("docTitle").addEventListener("input", (e) => {
  state.title = e.target.value;
});

document.getElementById("btnToggleLeft").addEventListener("click", () => {
  panelRight.classList.remove("open");
  panelLeft.classList.toggle("open");
});
document.getElementById("btnToggleRight").addEventListener("click", () => {
  panelLeft.classList.remove("open");
  panelRight.classList.toggle("open");
});
document.querySelectorAll(".panel-close").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.getElementById(btn.dataset.close)?.classList.remove("open");
  });
});

function performUndo() {
  if (!undoHistory()) return;
  document.getElementById("docTitle").value = state.title;
  renderDiagram();
  renderInspector();
  updateUndoButtons();
  showToast("↶ Deshacer");
}
function performRedo() {
  if (!redoHistory()) return;
  document.getElementById("docTitle").value = state.title;
  renderDiagram();
  renderInspector();
  updateUndoButtons();
  showToast("↷ Rehacer");
}
btnUndo?.addEventListener("click", performUndo);
btnRedo?.addEventListener("click", performRedo);

function getAlignTargets() {
  if (state.selectedIds.length >= 2) {
    return state.nodes.filter((n) => state.selectedIds.includes(n.id) && !n.locked);
  }
  return state.nodes.filter((n) => n.kind !== "group" && !n.locked);
}

document.getElementById("btnAlignRow")?.addEventListener("click", () => {
  const items = getAlignTargets();
  if (items.length < 2) return;
  const ref = items.find((n) => n.id === state.selectedId) || items[0];
  for (const n of items) n.y = snap(ref.y);
  commitChange();
  renderDiagram();
  showToast(`═ ${items.length} nodos alineados en fila`);
});

document.getElementById("btnAlignCol")?.addEventListener("click", () => {
  const items = getAlignTargets();
  if (items.length < 2) return;
  const ref = items.find((n) => n.id === state.selectedId) || items[0];
  for (const n of items) n.x = snap(ref.x);
  commitChange();
  renderDiagram();
  showToast(`║ ${items.length} nodos alineados en columna`);
});

document.getElementById("btnDistributeH")?.addEventListener("click", () => {
  const items = [...getAlignTargets()].sort((a, b) => a.x - b.x);
  if (items.length < 3) return;
  const minX = items[0].x;
  const maxX = items[items.length - 1].x;
  const step = (maxX - minX) / (items.length - 1);
  items.forEach((n, i) => { n.x = snap(minX + step * i); });
  commitChange();
  renderDiagram();
  showToast(`⫼ ${items.length} nodos distribuidos equitativamente`);
});

document.addEventListener("keydown", (e) => {
  const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
    e.preventDefault();
    duplicateSelectedNodes();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey && !inField) {
    e.preventDefault();
    performUndo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z")) && !inField) {
    e.preventDefault();
    performRedo();
    return;
  }
  if ((e.key === "Delete" || e.key === "Backspace") && !inField) {
    if (state.selectedIds.length) {
      const toDel = new Set(
        state.nodes.filter((n) => state.selectedIds.includes(n.id) && !n.locked).map((n) => n.id)
      );
      if (!toDel.size) {
        showToast("🔒 Los elementos seleccionados están bloqueados");
        return;
      }
      state.nodes = state.nodes.filter((n) => !toDel.has(n.id));
      state.edges = state.edges.filter((ed) => !toDel.has(ed.source) && !toDel.has(ed.target));
      state.selectedIds = state.selectedIds.filter((id) => !toDel.has(id));
      state.selectedId = state.selectedIds[0] || null;
      state.selectedType = state.selectedId ? "node" : null;
      commitChange();
      renderDiagram();
      renderInspector();
    } else if (state.selectedType === "edge" && state.selectedId) {
      state.edges = state.edges.filter((ed) => ed.id !== state.selectedId);
      state.selectedId = null;
      state.selectedType = null;
      commitChange();
      renderEdges();
      renderInspector();
    }
  }
});

commitChange();
renderPalette();
renderDiagram();
renderInspector();
applyViewport();


// --- Control unificado de modales (Cerrar con ✕ / fondo / Esc + Limpiar código) ---
(() => {
  const modalIds = ["composeModal", "mermaidModal", "exportModal", "openModal", "shareModal", "k8sSqlModal", "cmdPaletteModal"];
  const closeModal = (id) => document.getElementById(id)?.classList.add("hidden");
  const closeAllModals = () => modalIds.forEach(closeModal);

  document.getElementById("btnCloseCompose")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeModal("composeModal");
  });
  document.getElementById("btnCloseMermaid")?.addEventListener("click", (e) => {
    e.stopPropagation();
    closeModal("mermaidModal");
  });

  document.getElementById("btnImportCompose")?.addEventListener("click", () => {
    closeModal("mermaidModal");
    document.getElementById("composeModal")?.classList.remove("hidden");
    document.getElementById("composeTextarea")?.focus();
  });
  document.getElementById("btnImportMermaid")?.addEventListener("click", () => {
    closeModal("composeModal");
    document.getElementById("mermaidModal")?.classList.remove("hidden");
    document.getElementById("mermaidTextarea")?.focus();
  });

  modalIds.forEach((id) => {
    const el = document.getElementById(id);
    el?.addEventListener("click", (e) => {
      if (e.target === el) closeModal(id);
    });
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeAllModals();
  });

  document.getElementById("btnClearCompose")?.addEventListener("click", () => {
    const ta = document.getElementById("composeTextarea");
    const fi = document.getElementById("composeFileInput");
    if (ta) { ta.value = ""; ta.focus(); }
    if (fi) fi.value = "";
    showToast("🧹 Código Compose limpiado");
  });

  document.getElementById("btnClearMermaid")?.addEventListener("click", () => {
    const ta = document.getElementById("mermaidTextarea");
    if (ta) { ta.value = ""; ta.focus(); }
    showToast("🧹 Código Mermaid limpiado");
  });
})();


// --- v1.3.0: Encuadre automático, Tooltips Embed, Modal Compartir e Inicialización desde URL ---
function fitDiagramToViewport(padding = 48) {
  if (!state.nodes.length) {
    state.viewport = { x: 0, y: 0, scale: 1 };
    applyViewport();
    return;
  }
  const rect = svg.getBoundingClientRect();
  if (!rect.width || !rect.height) return;

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const n of state.nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }
  const bw = Math.max(120, maxX - minX);
  const bh = Math.max(100, maxY - minY);
  const scale = Math.min(
    1.25,
    Math.max(0.15, Math.min((rect.width - padding * 2) / bw, (rect.height - padding * 2) / bh))
  );
  state.viewport.scale = scale;
  state.viewport.x = (rect.width - bw * scale) / 2 - minX * scale;
  state.viewport.y = (rect.height - bh * scale) / 2 - minY * scale;
  applyViewport();
}

document.getElementById("btnZoomFit")?.addEventListener("click", () => fitDiagramToViewport(48));

// Tooltips interactivos en modo solo lectura (?embed=1)
if (IS_EMBED) {
  const tipEl = document.getElementById("embedTooltip");
  svg.addEventListener("pointermove", (e) => {
    if (!tipEl) return;
    const nodeEl = e.target.closest?.(".diag-node");
    if (!nodeEl) {
      tipEl.classList.add("hidden");
      return;
    }
    const n = state.nodes.find((item) => item.id === nodeEl.dataset.id);
    if (!n) return;
    tipEl.innerHTML = `<strong>${escapeHtml(n.title)}</strong>${n.subtitle ? `<small>${escapeHtml(n.subtitle)}</small>` : ""}`;
    const r = stage.getBoundingClientRect();
    tipEl.style.left = `${Math.min(r.width - 220, e.clientX - r.left + 14)}px`;
    tipEl.style.top = `${Math.min(r.height - 64, e.clientY - r.top + 14)}px`;
    tipEl.classList.remove("hidden");
  });
  svg.addEventListener("pointerleave", () => {
    document.getElementById("embedTooltip")?.classList.add("hidden");
  });
}

// Modal Compartir / Embeber
(() => {
  const shareModal = document.getElementById("shareModal");
  const shareTheme = document.getElementById("shareThemeSelect");
  const shareHeight = document.getElementById("shareIframeHeight");
  const shareEditUrl = document.getElementById("shareEditUrl");
  const shareEmbedUrl = document.getElementById("shareEmbedUrl");
  const shareIframeCode = document.getElementById("shareIframeCode");
  const shareSizeInfo = document.getElementById("shareSizeInfo");
  const btnPreviewEmbed = document.getElementById("btnPreviewEmbed");

  async function refreshShareLinks() {
    try {
      const bundle = await buildShareBundle(state, {
        theme: shareTheme?.value || "auto",
        height: shareHeight?.value || 520,
      });
      if (shareEditUrl) shareEditUrl.value = bundle.editUrl;
      if (shareEmbedUrl) shareEmbedUrl.value = bundle.embedUrl;
      if (shareIframeCode) shareIframeCode.value = bundle.iframeCode;
      if (btnPreviewEmbed) btnPreviewEmbed.href = bundle.embedUrl;
      if (shareSizeInfo) shareSizeInfo.textContent = `URL comprimida: ${bundle.length} caracteres`;
    } catch (err) {
      console.error("Error generando enlaces de compartir:", err);
      if (shareSizeInfo) shareSizeInfo.textContent = "Error al generar enlace";
      showToast("Error al generar enlace: " + (err?.message || err));
    }
  }

  async function copyFromField(fieldEl, msg) {
    if (!fieldEl || !fieldEl.value) {
      showToast("No hay enlace generado todavía");
      return;
    }
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(fieldEl.value);
        showToast(msg);
        return;
      }
    } catch (_) {}
    fieldEl.focus();
    fieldEl.select();
    fieldEl.setSelectionRange(0, fieldEl.value.length);
    const ok = document.execCommand("copy");
    showToast(ok ? msg : "Seleccionado: pulsa Ctrl/Cmd + C");
  }

  document.getElementById("btnShare")?.addEventListener("click", () => {
    shareModal?.classList.remove("hidden");
    refreshShareLinks();
  });
  document.getElementById("btnCloseShare")?.addEventListener("click", (e) => {
    e.stopPropagation();
    shareModal?.classList.add("hidden");
  });
  shareTheme?.addEventListener("change", refreshShareLinks);
  shareHeight?.addEventListener("input", refreshShareLinks);

  document.getElementById("btnCopyEditUrl")?.addEventListener("click", () =>
    copyFromField(shareEditUrl, "✓ Enlace editable copiado")
  );
  document.getElementById("btnCopyEmbedUrl")?.addEventListener("click", () =>
    copyFromField(shareEmbedUrl, "✓ Enlace solo lectura copiado")
  );
  document.getElementById("btnCopyIframe")?.addEventListener("click", () =>
    copyFromField(shareIframeCode, "✓ Código <iframe> copiado")
  );
})();

// Cargar automáticamente desde #data=... o ?id=... al iniciar
(async () => {
  const themeParam = URL_PARAMS.get("theme");
  const idParam = URL_PARAMS.get("id");
  const hashMatch = window.location.hash.match(/data=([^&]+)/);

  let loaded = false;
  if (hashMatch && hashMatch[1]) {
    try {
      const doc = await decodeStateFromHash(hashMatch[1]);
      if (doc && Array.isArray(doc.nodes)) {
        loadDocumentObject(doc);
        loaded = true;
      }
    } catch (err) {
      showToast("No se pudo leer el diagrama desde la URL");
    }
  } else if (idParam) {
    try {
      const res = await fetch(`/api/diagrams/${encodeURIComponent(idParam)}`);
      if (res.ok) {
        const doc = await res.json();
        loadDocumentObject(doc);
        loaded = true;
      }
    } catch (_) {}
  }

  if (themeParam === "dark" || themeParam === "light") {
    setDiagramTheme(themeParam);
  }

  if (loaded) {
    requestAnimationFrame(() => fitDiagramToViewport(IS_EMBED ? 36 : 56));
  }

  if (IS_EMBED) {
    const badge = document.getElementById("embedBadge");
    const titleEl = document.getElementById("embedTitle");
    const openEditor = document.getElementById("embedOpenEditor");
    if (titleEl) titleEl.textContent = state.title || "Arquitectura";
    if (openEditor) {
      const editParams = new URLSearchParams(window.location.search);
      editParams.delete("embed");
      const qs = editParams.toString();
      openEditor.href = `${window.location.pathname}${qs ? "?" + qs : ""}${window.location.hash}`;
    }
    badge?.classList.remove("hidden");
  }
})();

// --- Inicializar paquete de productividad v1.4.0 ---
initV14({
  state,
  svg,
  stage,
  nextId,
  snap,
  commitChange,
  renderDiagram,
  loadDocumentObject,
  showToast,
  fitDiagramToViewport,
  setDiagramTheme,
  NODE_CATALOG,
});

// sg-global-bridge: expone estado y utilidades del módulo a explorer.js, sessions.js y mobile-diagrams.js
window.state = state;
if (typeof loadDocumentObject === "function") window.loadDocumentObject = loadDocumentObject;
if (typeof fitDiagramToViewport === "function") window.fitDiagramToViewport = fitDiagramToViewport;
if (typeof showToast === "function") window.showToast = showToast;
window.buildExportSvg = (opts = {}) => generateCleanSvg(state, {
  theme: opts.theme || state.theme || "dark",
  transparentBg: Boolean(opts.transparentBg),
});

// --- Auto-encuadre responsivo y gestos táctiles en modo embed (v1.13.7) ---
window.fitDiagramToViewport = fitDiagramToViewport;
if (IS_EMBED && stage && svg) {
  let lastFitW = 0;
  let lastFitH = 0;
  const refitEmbed = (force = false) => {
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height || !state.nodes.length) return;
    if (!force && Math.abs(rect.width - lastFitW) < 8 && Math.abs(rect.height - lastFitH) < 8) return;
    lastFitW = rect.width;
    lastFitH = rect.height;
    const pad = rect.width <= 640 ? 14 : 32;
    requestAnimationFrame(() => fitDiagramToViewport(pad));
  };

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(() => refitEmbed(false)).observe(stage);
  }
  window.addEventListener("resize", () => refitEmbed(false));
  window.addEventListener("orientationchange", () => setTimeout(() => refitEmbed(true), 180));
  [80, 250, 600, 1100].forEach((ms) => setTimeout(() => refitEmbed(true), ms));

  // Controlador único en captura: 1 dedo = pan, 2 dedos = pinch-to-zoom anclado al centro
  let panOrigin = null;
  let pinchOrigin = null;

  const isControlTarget = (t) => Boolean(t && t.closest && t.closest("button, a, .zoom-hud, .sg-mobile-fit"));
  const touchDist = (a, b) => Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY);
  const touchMid = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });

  stage.addEventListener("touchstart", (e) => {
    if (isControlTarget(e.target)) return;
    if (e.touches.length === 1) {
      e.preventDefault();
      e.stopImmediatePropagation();
      pinchOrigin = null;
      const t = e.touches[0];
      panOrigin = { x: t.clientX - state.viewport.x, y: t.clientY - state.viewport.y };
    } else if (e.touches.length === 2) {
      e.preventDefault();
      e.stopImmediatePropagation();
      panOrigin = null;
      const rect = svg.getBoundingClientRect();
      const mid = touchMid(e.touches[0], e.touches[1]);
      pinchOrigin = {
        dist: Math.max(10, touchDist(e.touches[0], e.touches[1])),
        scale: state.viewport.scale,
        vx: state.viewport.x,
        vy: state.viewport.y,
        mx: mid.x - rect.left,
        my: mid.y - rect.top,
      };
    }
  }, { capture: true, passive: false });

  stage.addEventListener("touchmove", (e) => {
    if (isControlTarget(e.target)) return;
    if (e.touches.length === 1 && panOrigin) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const t = e.touches[0];
      state.viewport.x = t.clientX - panOrigin.x;
      state.viewport.y = t.clientY - panOrigin.y;
      applyViewport();
    } else if (e.touches.length === 2 && pinchOrigin) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const rect = svg.getBoundingClientRect();
      const dist = Math.max(10, touchDist(e.touches[0], e.touches[1]));
      const mid = touchMid(e.touches[0], e.touches[1]);
      const curMx = mid.x - rect.left;
      const curMy = mid.y - rect.top;
      const nextScale = Math.min(3.0, Math.max(0.15, pinchOrigin.scale * (dist / pinchOrigin.dist)));
      const ratio = nextScale / pinchOrigin.scale;
      state.viewport.scale = nextScale;
      state.viewport.x = curMx - (pinchOrigin.mx - pinchOrigin.vx) * ratio;
      state.viewport.y = curMy - (pinchOrigin.my - pinchOrigin.vy) * ratio;
      applyViewport();
    }
  }, { capture: true, passive: false });

  stage.addEventListener("touchend", (e) => {
    if (isControlTarget(e.target)) return;
    if (e.touches.length === 1) {
      pinchOrigin = null;
      const t = e.touches[0];
      panOrigin = { x: t.clientX - state.viewport.x, y: t.clientY - state.viewport.y };
    } else if (e.touches.length === 0) {
      panOrigin = null;
      pinchOrigin = null;
    }
  }, { capture: true, passive: true });
}

// --- Descarga SVG / PNG en modo embed (v1.13.8) ---
if (IS_EMBED) {
  const embedSlug = () =>
    (state.title || "arquitectura")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "arquitectura";

  const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1200);
  };

  async function runEmbedExport(format, scale = 2) {
    const theme = state.theme || "dark";
    const name = `${embedSlug()}-${theme}`;
    if (format === "svg") {
      const svgStr = generateCleanSvg(state, { theme, transparentBg: false });
      downloadBlob(new Blob([svgStr], { type: "image/svg+xml;charset=utf-8" }), `${name}.svg`);
      return;
    }
    if (format === "png") {
      const blob = await exportSvgToPng(state, { theme, transparentBg: false, scale });
      downloadBlob(blob, `${name}_${scale}x.png`);
    }
  }

  if (!document.getElementById("sgEmbedExportBar")) {
    const bar = document.createElement("div");
    bar.id = "sgEmbedExportBar";
    bar.className = "sg-embed-export";

    const btnSvg = document.createElement("button");
    btnSvg.type = "button";
    btnSvg.textContent = "⬇ SVG";
    btnSvg.title = "Descargar diagrama en SVG";
    btnSvg.addEventListener("click", (e) => {
      e.stopPropagation();
      runEmbedExport("svg");
    });

    const btnPng = document.createElement("button");
    btnPng.type = "button";
    btnPng.textContent = "⬇ PNG";
    btnPng.title = "Descargar diagrama en PNG (2x)";
    btnPng.addEventListener("click", async (e) => {
      e.stopPropagation();
      const prev = btnPng.textContent;
      btnPng.disabled = true;
      btnPng.textContent = "…";
      try {
        await runEmbedExport("png", 2);
      } finally {
        btnPng.disabled = false;
        btnPng.textContent = prev;
      }
    });

    bar.append(btnSvg, btnPng);
    document.body.appendChild(bar);
  }

  window.addEventListener("message", (ev) => {
    const msg = ev.data;
    if (!msg || msg.type !== "stratagrid:export") return;
    runEmbedExport(msg.format === "png" ? "png" : "svg", Number(msg.scale) || 2).catch(() => {});
  });
}

// ---- Limpiar lienzo (con confirmación y soporte Ctrl+Z) ----
(() => {
  const btn = document.getElementById("btnClearCanvas");
  if (!btn) return;
  btn.addEventListener("click", () => {
    if (!state.nodes.length && !state.edges.length) {
      showToast("El lienzo ya está vacío");
      return;
    }
    if (!window.confirm("¿Limpiar todos los nodos y conexiones del lienzo? (Puedes deshacerlo con Ctrl+Z)")) return;
    state.nodes = [];
    state.edges = [];
    if ("selectedNodeId" in state) state.selectedNodeId = null;
    if ("selectedEdgeId" in state) state.selectedEdgeId = null;
    if ("selectedId" in state) state.selectedId = null;
    if ("selectedType" in state) state.selectedType = null;
    if (Array.isArray(state.selectedIds)) state.selectedIds = [];
    else if (state.selectedIds && typeof state.selectedIds.clear === "function") state.selectedIds.clear();
    commitChange();
    renderDiagram();
    renderInspector();
    showToast("🧹 Lienzo limpio (Ctrl+Z para deshacer)");
  });
})();
