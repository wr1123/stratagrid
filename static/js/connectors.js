// Cálculo de puertos, rutas (Bézier, ortogonal 90°, recta) y puntas de flecha SVG

export const ROUTING_TYPES = [
  { id: "bezier", label: "Curva Bézier (Linaje)" },
  { id: "orthogonal", label: "Ortogonal 90° (Visio)" },
  { id: "straight", label: "Recta directa" },
];

export const LINE_STYLES = [
  { id: "solid", label: "Sólida (Flujo principal)" },
  { id: "dashed", label: "Discontinua (Orquestación / Cron)" },
  { id: "dotted", label: "Punteada (Eventos / Webhook)" },
  { id: "thick", label: "Gruesa (Alto volumen)" },
];

export const ARROW_TYPES = [
  { id: "none", label: "Sin punta" },
  { id: "stealth", label: "Stealth (Linaje)" },
  { id: "triangle", label: "Triángulo sólido" },
  { id: "open", label: "Flecha abierta (Vee)" },
  { id: "diamond", label: "Rombo (Composición)" },
  { id: "circle", label: "Círculo / Puerto" },
];

export function getPortCoords(node, port) {
  const cx = node.x + node.width / 2;
  const cy = node.y + node.height / 2;
  switch (port) {
    case "top":
      return { x: cx, y: node.y, dx: 0, dy: -1 };
    case "bottom":
      return { x: cx, y: node.y + node.height, dx: 0, dy: 1 };
    case "left":
      return { x: node.x, y: cy, dx: -1, dy: 0 };
    case "right":
    default:
      return { x: node.x + node.width, y: cy, dx: 1, dy: 0 };
  }
}

export function chooseBestPorts(sourceNode, targetNode) {
  const scx = sourceNode.x + sourceNode.width / 2;
  const scy = sourceNode.y + sourceNode.height / 2;
  const tcx = targetNode.x + targetNode.width / 2;
  const tcy = targetNode.y + targetNode.height / 2;
  const dx = tcx - scx;
  const dy = tcy - scy;

  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0
      ? { source_port: "right", target_port: "left" }
      : { source_port: "left", target_port: "right" };
  }
  return dy >= 0
    ? { source_port: "bottom", target_port: "top" }
    : { source_port: "top", target_port: "bottom" };
}

export function buildEdgeGeometry(p1, p2, routing = "bezier") {
  if (routing === "straight") {
    return {
      d: `M ${p1.x} ${p1.y} L ${p2.x} ${p2.y}`,
      midX: (p1.x + p2.x) / 2,
      midY: (p1.y + p2.y) / 2,
    };
  }

  if (routing === "orthogonal") {
    const pad = 28;
    const s1x = p1.x + p1.dx * pad;
    const s1y = p1.y + p1.dy * pad;
    const e1x = p2.x + p2.dx * pad;
    const e1y = p2.y + p2.dy * pad;

    let pts;
    const horizontalStart = p1.dx !== 0;
    const horizontalEnd = p2.dx !== 0;

    if (horizontalStart && horizontalEnd) {
      const midX = (s1x + e1x) / 2;
      pts = [p1, { x: midX, y: p1.y }, { x: midX, y: p2.y }, p2];
    } else if (!horizontalStart && !horizontalEnd) {
      const midY = (s1y + e1y) / 2;
      pts = [p1, { x: p1.x, y: midY }, { x: p2.x, y: midY }, p2];
    } else if (horizontalStart && !horizontalEnd) {
      pts = [p1, { x: p2.x, y: p1.y }, p2];
    } else {
      pts = [p1, { x: p1.x, y: p2.y }, p2];
    }

    const d = roundedPolylinePath(pts, 10);
    const midIdx = Math.floor(pts.length / 2);
    const a = pts[midIdx - 1];
    const b = pts[midIdx];
    return {
      d,
      midX: (a.x + b.x) / 2,
      midY: (a.y + b.y) / 2,
    };
  }

  // Curva Bézier suave por defecto
  const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
  const tension = Math.min(140, Math.max(45, dist * 0.45));
  const c1x = p1.x + p1.dx * tension;
  const c1y = p1.y + p1.dy * tension;
  const c2x = p2.x + p2.dx * tension;
  const c2y = p2.y + p2.dy * tension;

  // Punto medio exacto en t = 0.5 de Bézier cúbica
  const midX = 0.125 * p1.x + 0.375 * c1x + 0.375 * c2x + 0.125 * p2.x;
  const midY = 0.125 * p1.y + 0.375 * c1y + 0.375 * c2y + 0.125 * p2.y;

  return {
    d: `M ${p1.x} ${p1.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2.x} ${p2.y}`,
    midX,
    midY,
  };
}

function roundedPolylinePath(pts, radius = 10) {
  if (pts.length < 2) return "";
  let d = `M ${pts[0].x} ${pts[0].y}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
    const r = Math.min(radius, d1 / 2, d2 / 2);
    if (r < 1) {
      d += ` L ${curr.x} ${curr.y}`;
      continue;
    }
    const pStart = {
      x: curr.x - ((curr.x - prev.x) / d1) * r,
      y: curr.y - ((curr.y - prev.y) / d1) * r,
    };
    const pEnd = {
      x: curr.x + ((next.x - curr.x) / d2) * r,
      y: curr.y + ((next.y - curr.y) / d2) * r,
    };
    d += ` L ${pStart.x} ${pStart.y} Q ${curr.x} ${curr.y} ${pEnd.x} ${pEnd.y}`;
  }
  const last = pts[pts.length - 1];
  d += ` L ${last.x} ${last.y}`;
  return d;
}

export function getStrokeAttrs(lineStyle) {
  switch (lineStyle) {
    case "dashed":
      return { width: 1.8, dash: "7 5" };
    case "dotted":
      return { width: 2, dash: "2 5" };
    case "thick":
      return { width: 3.2, dash: "" };
    case "solid":
    default:
      return { width: 1.8, dash: "" };
  }
}

// Genera marcador SVG dinámico para un color y tipo de punta dados
export function ensureArrowMarker(defsEl, arrowType, color, isStart = false) {
  if (!arrowType || arrowType === "none") return "";
  const safeColor = color.replace(/[^a-zA-Z0-9]/g, "");
  const dir = isStart ? "start" : "end";
  const id = `mk_${arrowType}_${dir}_${safeColor}`;
  if (defsEl.querySelector(`#${id}`)) return `url(#${id})`;

  const marker = document.createElementNS("http://www.w3.org/2000/svg", "marker");
  marker.setAttribute("id", id);
  marker.setAttribute("markerUnits", "strokeWidth");
  marker.setAttribute("orient", isStart ? "auto-start-reverse" : "auto");

  if (arrowType === "stealth") {
    marker.setAttribute("viewBox", "0 0 12 12");
    marker.setAttribute("refX", "10");
    marker.setAttribute("refY", "6");
    marker.setAttribute("markerWidth", "7");
    marker.setAttribute("markerHeight", "7");
    marker.innerHTML = `<path d="M 1 1.5 L 11 6 L 1 10.5 L 3.8 6 Z" fill="${color}" />`;
  } else if (arrowType === "triangle") {
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "9");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "6.5");
    marker.setAttribute("markerHeight", "6.5");
    marker.innerHTML = `<path d="M 0 1 L 10 5 L 0 9 Z" fill="${color}" />`;
  } else if (arrowType === "open") {
    marker.setAttribute("viewBox", "0 0 12 12");
    marker.setAttribute("refX", "10");
    marker.setAttribute("refY", "6");
    marker.setAttribute("markerWidth", "7");
    marker.setAttribute("markerHeight", "7");
    marker.innerHTML = `<path d="M 2 2 L 10 6 L 2 10" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />`;
  } else if (arrowType === "diamond") {
    marker.setAttribute("viewBox", "0 0 12 12");
    marker.setAttribute("refX", "11");
    marker.setAttribute("refY", "6");
    marker.setAttribute("markerWidth", "7.5");
    marker.setAttribute("markerHeight", "7.5");
    marker.innerHTML = `<path d="M 1 6 L 6 2 L 11 6 L 6 10 Z" fill="${color}" />`;
  } else if (arrowType === "circle") {
    marker.setAttribute("viewBox", "0 0 10 10");
    marker.setAttribute("refX", "5");
    marker.setAttribute("refY", "5");
    marker.setAttribute("markerWidth", "5.5");
    marker.setAttribute("markerHeight", "5.5");
    marker.innerHTML = `<circle cx="5" cy="5" r="3.5" fill="${color}" />`;
  }

  defsEl.appendChild(marker);
  return `url(#${id})`;
}
