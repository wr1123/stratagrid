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
import { generateCleanSvg, generateHtmlSnippet, exportSvgToPng } from "./exporter.js";

const stage = document.getElementById("canvasStage");
const svg = document.getElementById("diagramSvg");
const defsEl = document.getElementById("svgDefs");
const viewportEl = document.getElementById("viewport");
const layerGroups = document.getElementById("layerGroups");
const layerEdges = document.getElementById("layerEdges");
const layerDraftEdge = document.getElementById("layerDraftEdge");
const layerNodes = document.getElementById("layerNodes");
const layerOverlay = document.getElementById("layerOverlay");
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

function duplicateNode(node) {
  if (!node) return;
  const copy = {
    ...node,
    id: nextId(node.kind === "group" ? "grp" : "nd"),
    x: snap(node.x + 20),
    y: snap(node.y + 20),
  };
  state.nodes.push(copy);
  commitChange();
  selectItem("node", copy.id);
  renderDiagram();
  showToast("⧉ Componente duplicado");
}

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => toastEl.classList.add("hidden"), 2400);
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

function renderDiagram() {
  renderEdges();
  layerGroups.innerHTML = "";
  layerNodes.innerHTML = "";
  layerOverlay.style.display = state.nodes.length > 0 ? "none" : "block";

  for (const node of state.nodes) {
    const isSelected = state.selectedType === "node" && state.selectedId === node.id;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", `diag-node${isSelected ? " selected" : ""}`);
    g.setAttribute("transform", `translate(${node.x}, ${node.y})`);
    g.dataset.id = node.id;

    let bodyHtml = "";
    if (node.kind === "group") {
      bodyHtml = `
        <rect class="node-outline" x="0" y="0" width="${node.width}" height="${node.height}" rx="14"
              fill="var(--diag-group-bg)" stroke="${node.accent}" stroke-width="1.5" stroke-dasharray="6 4" />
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

    const portsHtml = `
      <circle class="node-port" data-port="top" cx="${node.width / 2}" cy="0" r="5.5" />
      <circle class="node-port" data-port="right" cx="${node.width}" cy="${node.height / 2}" r="5.5" />
      <circle class="node-port" data-port="bottom" cx="${node.width / 2}" cy="${node.height}" r="5.5" />
      <circle class="node-port" data-port="left" cx="0" cy="${node.height / 2}" r="5.5" />
      <rect class="resize-handle" x="${node.width - 7}" y="${node.height - 7}" width="11" height="11" rx="2.5" />
    `;

    g.innerHTML = bodyHtml + portsHtml;
    if (node.kind === "group") {
      layerGroups.appendChild(g);
    } else {
      layerNodes.appendChild(g);
    }
    attachNodeInteractions(g, node);
  }
}

let connectingFrom = null;

function attachNodeInteractions(el, node) {
  el.querySelectorAll(".node-port").forEach((portEl) => {
    portEl.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      const portName = portEl.dataset.port;
      const startPt = getPortCoords(node, portName);
      connectingFrom = { node, port: portName, startPt };
      stage.classList.add("connecting-mode");
      svg.setPointerCapture(e.pointerId);
    });
  });

  let dragging = false;
  let offset = { x: 0, y: 0 };

  el.addEventListener("pointerdown", (e) => {
    const resizeEl = el.querySelector(".resize-handle");
  if (resizeEl) {
    let resizing = false;
    let startPt = { x: 0, y: 0 };
    let startSize = { w: 0, h: 0 };
    resizeEl.addEventListener("pointerdown", (e) => {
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

  if (e.target.classList.contains("node-port") || e.target.classList.contains("resize-handle") || e.button !== 0) return;
    e.stopPropagation();
    selectItem("node", node.id);
    renderDiagram();

    const pt = screenToCanvas(e.clientX, e.clientY);
    offset = { x: pt.x - node.x, y: pt.y - node.y };
    dragging = true;
    try { el.setPointerCapture(e.pointerId); } catch (_) {}
  });

  el.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const pt = screenToCanvas(e.clientX, e.clientY);
    node.x = snap(pt.x - offset.x);
    node.y = snap(pt.y - offset.y);
    el.setAttribute("transform", `translate(${node.x}, ${node.y})`);
    renderEdges();
  });

  el.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    dragging = false;
    try { el.releasePointerCapture(e.pointerId); } catch (_) {}
    commitChange();
    renderInspector();
  });

  // Soporte táctil nativo directo para iOS Safari / Android Chrome (arrastrar nodo con 1 dedo)
  el.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    if (e.target.classList.contains("node-port")) return;
    e.stopPropagation();
    e.preventDefault();
    selectItem("node", node.id);
    if (e.target.classList.contains("resize-handle")) {
      const pt = screenToCanvas(t.clientX, t.clientY);
      el._touchResize = { sx: pt.x, sy: pt.y, w: node.width, h: node.height };
      return;
    }
    const pt = screenToCanvas(t.clientX, t.clientY);
    el._touchDrag = { ox: pt.x - node.x, oy: pt.y - node.y };
  }, { passive: false });

  el.addEventListener("touchmove", (e) => {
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
      node.x = snap(pt.x - el._touchDrag.ox);
      node.y = snap(pt.y - el._touchDrag.oy);
      renderDiagram();
    }
  }, { passive: false });

  el.addEventListener("touchend", () => {
    if (el._touchDrag || el._touchResize) {
      el._touchDrag = null;
      el._touchResize = null;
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
  if (e.target.closest(".diag-node") || e.target.closest(".diag-edge")) return;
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
    const nextScale = Math.min(2.4, Math.max(0.35, svg._pinch.scale * (dist / svg._pinch.dist)));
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
  renderInspector();
}

function renderInspector() {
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
const expTransparent = document.getElementById("expTransparent");
let exportMode = "html";

function refreshExportCode() {
  const opts = {
    theme: state.theme,
    transparentBg: expTransparent.checked,
  };
  exportCodeArea.value =
    exportMode === "html"
      ? generateHtmlSnippet(state, opts)
      : generateCleanSvg(state, opts);
}

document.getElementById("btnExportHtml").addEventListener("click", () => {
  refreshExportCode();
  exportModal.classList.remove("hidden");
});

document.getElementById("btnCloseExport").addEventListener("click", () => {
  exportModal.classList.add("hidden");
});

expFormatHtml.addEventListener("click", () => {
  exportMode = "html";
  expFormatHtml.classList.add("active");
  expFormatSvg.classList.remove("active");
  refreshExportCode();
});

expFormatSvg.addEventListener("click", () => {
  exportMode = "svg";
  expFormatSvg.classList.add("active");
  expFormatHtml.classList.remove("active");
  refreshExportCode();
});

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

// --- Pan & Zoom ---
let isPanning = false;
let panStart = { x: 0, y: 0 };

svg.addEventListener("pointerdown", (e) => {
  if (e.target.id === "gridBackdrop" || e.target === svg || e.button === 1) {
    state.selectedId = null;
    state.selectedType = null;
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
  const nextScale = Math.min(2.5, Math.max(0.35, state.viewport.scale * factor));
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
  state.viewport.scale = Math.max(0.35, state.viewport.scale / 1.15);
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

document.getElementById("btnAlignRow")?.addEventListener("click", () => {
  const items = state.nodes.filter((n) => n.kind !== "group");
  if (items.length < 2) return;
  const ref = state.selectedType === "node"
    ? items.find((n) => n.id === state.selectedId) || items[0]
    : items[0];
  for (const n of items) n.y = snap(ref.y);
  commitChange();
  renderDiagram();
  showToast("═ Nodos alineados en fila");
});

document.getElementById("btnAlignCol")?.addEventListener("click", () => {
  const items = state.nodes.filter((n) => n.kind !== "group");
  if (items.length < 2) return;
  const ref = state.selectedType === "node"
    ? items.find((n) => n.id === state.selectedId) || items[0]
    : items[0];
  for (const n of items) n.x = snap(ref.x);
  commitChange();
  renderDiagram();
  showToast("║ Nodos alineados en columna");
});

document.getElementById("btnDistributeH")?.addEventListener("click", () => {
  const items = [...state.nodes.filter((n) => n.kind !== "group")].sort((a, b) => a.x - b.x);
  if (items.length < 3) return;
  const minX = items[0].x;
  const maxX = items[items.length - 1].x;
  const step = (maxX - minX) / (items.length - 1);
  items.forEach((n, i) => { n.x = snap(minX + step * i); });
  commitChange();
  renderDiagram();
  showToast("⫼ Nodos distribuidos equitativamente");
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
    e.preventDefault();
    if (state.selectedType === "node" && state.selectedId) {
      duplicateNode(state.nodes.find((n) => n.id === state.selectedId));
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
    e.preventDefault();
    performUndo();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
    e.preventDefault();
    performRedo();
    return;
  }
  if ((e.key === "Delete" || e.key === "Backspace") && document.activeElement.tagName !== "INPUT") {
    if (state.selectedType === "node" && state.selectedId) {
      state.nodes = state.nodes.filter((n) => n.id !== state.selectedId);
      state.edges = state.edges.filter((ed) => ed.source !== state.selectedId && ed.target !== state.selectedId);
      state.selectedId = null;
      state.selectedType = null;
      renderDiagram();
      renderInspector();
    } else if (state.selectedType === "edge" && state.selectedId) {
      state.edges = state.edges.filter((ed) => ed.id !== state.selectedId);
      state.selectedId = null;
      state.selectedType = null;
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
