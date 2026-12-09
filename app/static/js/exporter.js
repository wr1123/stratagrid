import { GLYPHS } from "./icons.js";
import {
  getPortCoords,
  buildEdgeGeometry,
  getStrokeAttrs,
} from "./connectors.js";

function escapeXml(str = "") {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

const THEMES = {
  dark: {
    bg: "#0b0f17",
    ink: "#f1f5f9",
    muted: "#94a3b8",
    cardBg: "#111827",
    cardBorder: "#293548",
    groupBg: "rgba(30, 41, 59, 0.28)",
    edgeDefault: "#64748b",
  },
  light: {
    bg: "#f8fafc",
    ink: "#0f172a",
    muted: "#64748b",
    cardBg: "#ffffff",
    cardBorder: "#cbd5e1",
    groupBg: "rgba(241, 245, 249, 0.78)",
    edgeDefault: "#475569",
  },
};

function computeBoundingBox(nodes, padding = 36) {
  if (!nodes.length) {
    return { minX: 0, minY: 0, width: 800, height: 320 };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.width);
    maxY = Math.max(maxY, n.y + n.height);
  }

  return {
    minX: Math.floor(minX - padding),
    minY: Math.floor(minY - padding),
    width: Math.ceil(maxX - minX + padding * 2),
    height: Math.ceil(maxY - minY + padding * 2),
  };
}

function buildMarkerDef(arrowType, color, isStart = false) {
  if (!arrowType || arrowType === "none") return { id: "", xml: "" };
  const safeColor = color.replace(/[^a-zA-Z0-9]/g, "");
  const dir = isStart ? "s" : "e";
  const id = `arch_mk_${arrowType}_${dir}_${safeColor}`;
  const orient = isStart ? "auto-start-reverse" : "auto";

  let inner = "";
  let attrs = `viewBox="0 0 12 12" refX="10" refY="6" markerWidth="7" markerHeight="7"`;
  if (arrowType === "stealth") {
    inner = `<path d="M 1 1.5 L 11 6 L 1 10.5 L 3.8 6 Z" fill="${color}" />`;
  } else if (arrowType === "triangle") {
    attrs = `viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6.5" markerHeight="6.5"`;
    inner = `<path d="M 0 1 L 10 5 L 0 9 Z" fill="${color}" />`;
  } else if (arrowType === "open") {
    inner = `<path d="M 2 2 L 10 6 L 2 10" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />`;
  } else if (arrowType === "diamond") {
    attrs = `viewBox="0 0 12 12" refX="11" refY="6" markerWidth="7.5" markerHeight="7.5"`;
    inner = `<path d="M 1 6 L 6 2 L 11 6 L 6 10 Z" fill="${color}" />`;
  } else if (arrowType === "circle") {
    attrs = `viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5.5" markerHeight="5.5"`;
    inner = `<circle cx="5" cy="5" r="3.5" fill="${color}" />`;
  }

  return {
    id,
    xml: `<marker id="${id}" markerUnits="strokeWidth" orient="${orient}" ${attrs}>${inner}</marker>`,
  };
}

export function generateCleanSvg(docState, options = {}) {
  const themeName = options.theme || docState.theme || "dark";
  const transparentBg = Boolean(options.transparentBg);
  const t = THEMES[themeName] || THEMES.dark;
  const box = computeBoundingBox(docState.nodes, 36);
  const nodeMap = new Map(docState.nodes.map((n) => [n.id, n]));

  const markersMap = new Map();
  let hasAnimated = false;

  // 1. Renderizar aristas
  const edgesXml = [];
  for (const edge of docState.edges) {
    const src = nodeMap.get(edge.source);
    const tgt = nodeMap.get(edge.target);
    if (!src || !tgt) continue;

    const p1 = getPortCoords(src, edge.source_port || "right");
    const p2 = getPortCoords(tgt, edge.target_port || "left");
    const geom = buildEdgeGeometry(p1, p2, edge.routing || "bezier");
    const strokeInfo = getStrokeAttrs(edge.line_style || "solid");
    const color = edge.color || t.edgeDefault;

    const mkStart = buildMarkerDef(edge.arrow_start, color, true);
    const mkEnd = buildMarkerDef(edge.arrow_end, color, false);
    if (mkStart.id) markersMap.set(mkStart.id, mkStart.xml);
    if (mkEnd.id) markersMap.set(mkEnd.id, mkEnd.xml);

    if (edge.animated) hasAnimated = true;
    const dashAttr = edge.animated
      ? ' stroke-dasharray="6 6"'
      : (strokeInfo.dash ? ` stroke-dasharray="${strokeInfo.dash}"` : "");
    const animClass = edge.animated ? ' class="arch-flow-anim"' : "";

    edgesXml.push(
      `    <path${animClass} d="${geom.d}" fill="none" stroke="${color}" stroke-width="${strokeInfo.width}" stroke-linecap="round"${dashAttr}${mkStart.id ? ` marker-start="url(#${mkStart.id})"` : ""}${mkEnd.id ? ` marker-end="url(#${mkEnd.id})"` : ""} />`
    );

    if (edge.label && edge.label.trim()) {
      const text = edge.label.trim();
      const boxW = Math.max(42, text.length * 6.8 + 14);
      edgesXml.push(
        `    <rect x="${(geom.midX - boxW / 2).toFixed(1)}" y="${(geom.midY - 10).toFixed(1)}" width="${boxW.toFixed(1)}" height="19" rx="5" fill="${t.bg}" stroke="${color}" stroke-width="0.9" />`
      );
      edgesXml.push(
        `    <text x="${geom.midX.toFixed(1)}" y="${(geom.midY + 3).toFixed(1)}" text-anchor="middle" fill="${t.ink}" font-size="10.5" font-weight="600">${escapeXml(text)}</text>`
      );
    }
  }

  // 2. Renderizar contenedores (grupos) y nodos
  const groupsXml = [];
  const nodesXml = [];

  for (const node of docState.nodes) {
    if (node.kind === "group") {
      groupsXml.push(
        `    <g transform="translate(${node.x}, ${node.y})">` +
          `<rect x="0" y="0" width="${node.width}" height="${node.height}" rx="14" fill="${t.groupBg}" stroke="${node.accent}" stroke-width="1.5" stroke-dasharray="6 4" />` +
          `<text x="14" y="22" fill="${node.accent}" font-size="11" font-weight="700" letter-spacing="0.06em">${escapeXml(node.title.toUpperCase())}</text>` +
          (node.subtitle ? `<text x="14" y="38" fill="${t.muted}" font-size="10">${escapeXml(node.subtitle)}</text>` : "") +
          `</g>`
      );
    } else if (node.kind === "note") {
      nodesXml.push(
        `    <g transform="translate(${node.x}, ${node.y})">` +
          `<rect x="0" y="0" width="${node.width}" height="${node.height}" rx="10" fill="${t.cardBg}" stroke="${node.accent}" stroke-width="1.4" />` +
          `<rect x="0" y="0" width="5" height="${node.height}" rx="2" fill="${node.accent}" />` +
          `<text x="14" y="26" fill="${t.ink}" font-size="12" font-weight="700">${escapeXml(node.title)}</text>` +
          `<text x="14" y="45" fill="${t.muted}" font-size="11">${escapeXml(node.subtitle)}</text>` +
          `</g>`
      );
    } else {
      const glyph = GLYPHS[node.icon] || GLYPHS.container;
      const cx = node.width / 2;
      const tileSize = 42;
      const tileX = cx - tileSize / 2;
      nodesXml.push(
        `    <g transform="translate(${node.x}, ${node.y})">` +
          `<rect x="0" y="0" width="${node.width}" height="${node.height}" rx="12" fill="${t.cardBg}" stroke="${t.cardBorder}" stroke-width="1.4" />` +
          `<rect x="${tileX}" y="10" width="${tileSize}" height="${tileSize}" rx="11" fill="${node.accent}" />` +
          `<g transform="translate(${tileX + 9}, 19)" color="${node.glyphColor || "#ffffff"}">${glyph}</g>` +
          `<text x="${cx}" y="68" text-anchor="middle" fill="${t.ink}" font-size="12" font-weight="700">${escapeXml(node.title)}</text>` +
          `<text x="${cx}" y="84" text-anchor="middle" fill="${t.muted}" font-size="10">${escapeXml(node.subtitle)}</text>` +
          `</g>`
      );
    }
  }

  const styleBlock = hasAnimated
    ? `\n  <style>\n    @keyframes archFlowDash { to { stroke-dashoffset: -24; } }\n    .arch-flow-anim { animation: archFlowDash 1s linear infinite; }\n  </style>`
    : "";

  const defsBlock = markersMap.size
    ? `\n  <defs>\n    ${Array.from(markersMap.values()).join("\n    ")}\n  </defs>`
    : "";

  const bgRect = transparentBg
    ? ""
    : `\n  <rect x="${box.minX}" y="${box.minY}" width="${box.width}" height="${box.height}" rx="14" fill="${t.bg}" />`;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.minX} ${box.minY} ${box.width} ${box.height}" width="100%" role="img" aria-label="${escapeXml(docState.title || "Diagrama de arquitectura")}" style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:100%;height:auto;display:block;">${styleBlock}${defsBlock}${bgRect}
  <g id="arch-groups">
${groupsXml.join("\n")}
  </g>
  <g id="arch-edges">
${edgesXml.join("\n")}
  </g>
  <g id="arch-nodes">
${nodesXml.join("\n")}
  </g>
</svg>`;
}

export function generateHtmlSnippet(docState, options = {}) {
  const svgCode = generateCleanSvg(docState, options);
  const title = escapeXml(docState.title || "Arquitectura del sistema");
  const isDark = (options.theme || docState.theme) === "dark";
  const border = isDark ? "#1e293b" : "#cbd5e1";
  const captionColor = isDark ? "#94a3b8" : "#64748b";
  const bg = options.transparentBg ? "transparent" : (isDark ? "#0b0f17" : "#f8fafc");

  return `<!-- Diagrama generado con Arch Diagram Studio -->
<figure class="arch-diagram-card" style="margin:1.5rem 0;padding:1rem;border-radius:14px;border:1px solid ${border};background:${bg};">
  ${svgCode}
  <figcaption style="margin-top:0.65rem;font-size:0.82rem;color:${captionColor};text-align:center;">
    ${title}
  </figcaption>
</figure>`;
}

export function exportSvgToPng(docState, options = {}) {
  const scale = Number(options.scale) || 2;
  const svgString = generateCleanSvg(docState, options);
  const viewBoxMatch = svgString.match(/viewBox="([-\d.\s]+)"/);
  const parts = viewBoxMatch ? viewBoxMatch[1].trim().split(/\s+/).map(Number) : [0, 0, 800, 400];
  const width = Math.max(100, parts[2] || 800);
  const height = Math.max(100, parts[3] || 400);

  return new Promise((resolve, reject) => {
    const svgBlob = new Blob([svgString], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);

      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("No se pudo generar el PNG"));
        resolve(blob);
      }, "image/png");
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Error al rasterizar SVG"));
    };

    img.src = url;
  });
}
