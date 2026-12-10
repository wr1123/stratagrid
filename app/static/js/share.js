// Serialización compacta y compresión URL-safe para compartir y embeber diagramas

function bytesToBase64Url(bytes) {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function base64UrlToBytes(b64url) {
  let b64 = b64url.replace(/-/g, "+").replace(/_/g, "/");
  while (b64.length % 4) b64 += "=";
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function buildPortablePayload(state) {
  return {
    v: 1,
    title: state.title || "Arquitectura",
    theme: state.theme || "dark",
    grid_size: state.gridSize || 20,
    nodes: (state.nodes || []).map((n) => ({
      id: n.id,
      kind: n.kind || "node",
      icon: n.icon || "code",
      title: n.title || "",
      subtitle: n.subtitle || "",
      badge: n.badge || "",
      x: Math.round(n.x || 0),
      y: Math.round(n.y || 0),
      width: Math.round(n.width || 130),
      height: Math.round(n.height || 96),
      accent: n.accent || "#38bdf8",
      glyphColor: n.glyphColor || "#ffffff",
      locked: Boolean(n.locked),
      z_index: n.z_index || 0,
    })),
    edges: (state.edges || []).map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      source_port: e.source_port || "right",
      target_port: e.target_port || "left",
      routing: e.routing || "bezier",
      line_style: e.line_style || "solid",
      arrow_start: e.arrow_start || "none",
      arrow_end: e.arrow_end || "stealth",
      label: e.label || "",
      color: e.color || null,
      animated: Boolean(e.animated),
    })),
  };
}

export async function encodeStateToHash(state) {
  const json = JSON.stringify(buildPortablePayload(state));
  const rawBytes = new TextEncoder().encode(json);

  if (typeof CompressionStream !== "undefined") {
    try {
      const cs = new CompressionStream("deflate-raw");
      const readPromise = new Response(cs.readable).arrayBuffer();
      const writer = cs.writable.getWriter();
      await writer.write(rawBytes);
      await writer.close();
      const buf = await readPromise;
      return "z." + bytesToBase64Url(new Uint8Array(buf));
    } catch (_) {
      // Fallback a Base64URL sin comprimir
    }
  }
  return "u." + bytesToBase64Url(rawBytes);
}

export async function decodeStateFromHash(token) {
  if (!token) return null;
  let mode = "u";
  let payload = token.trim();
  if (payload.startsWith("z.")) {
    mode = "z";
    payload = payload.slice(2);
  } else if (payload.startsWith("u.")) {
    mode = "u";
    payload = payload.slice(2);
  }

  const bytes = base64UrlToBytes(payload);
  let jsonStr = "";
  if (mode === "z") {
    if (typeof DecompressionStream === "undefined") {
      throw new Error("Este navegador no soporta descompresión (#data=z....)");
    }
    const ds = new DecompressionStream("deflate-raw");
    const readPromise = new Response(ds.readable).arrayBuffer();
    const writer = ds.writable.getWriter();
    await writer.write(bytes);
    await writer.close();
    const buf = await readPromise;
    jsonStr = new TextDecoder().decode(buf);
  } else {
    jsonStr = new TextDecoder().decode(bytes);
  }
  return JSON.parse(jsonStr);
}

export async function buildShareBundle(state, options = {}) {
  const origin = window.location.origin;
  const path = window.location.pathname || "/";
  const baseUrl = `${origin}${path}`;
  const theme = options.theme && options.theme !== "auto" ? options.theme : (state.theme || "dark");
  const height = Math.max(260, Number(options.height) || 520);
  const hashToken = await encodeStateToHash(state);

  const editUrl = `${baseUrl}?theme=${encodeURIComponent(theme)}#data=${hashToken}`;
  const embedUrl = `${baseUrl}?embed=1&theme=${encodeURIComponent(theme)}#data=${hashToken}`;
  const safeTitle = String(state.title || "Diagrama de arquitectura").replace(/"/g, "'");
  const iframeCode = `<iframe\n  src="${embedUrl}"\n  title="${safeTitle}"\n  width="100%"\n  height="${height}"\n  style="border:1px solid #1e293b;border-radius:12px;overflow:hidden;"\n  loading="lazy"\n  allowfullscreen\n></iframe>`;

  return { editUrl, embedUrl, iframeCode, length: embedUrl.length };
}
