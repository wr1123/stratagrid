(() => {
  const isEmbed = new URLSearchParams(location.search).get("embed") === "1";
  if (isEmbed) return;

  const css = document.createElement("style");
  css.textContent = `
    .sgf-ov{position:fixed;inset:0;background:rgba(2,6,23,.76);backdrop-filter:blur(4px);z-index:9997;display:grid;place-items:center;padding:16px}
    .sgf-box{width:min(960px,96vw);max-height:88vh;display:flex;flex-direction:column;background:#131722;color:#e6e8ee;
      border:1px solid #2a3245;border-radius:14px;overflow:hidden;font:14px system-ui,sans-serif;box-shadow:0 24px 60px rgba(0,0,0,.55)}
    .sgf-box.sm{width:min(500px,95vw)}
    .sgf-head{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px;border-bottom:1px solid #232a3b}
    .sgf-head h2{margin:0;font-size:17px}
    .sgf-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:10px 18px;border-bottom:1px solid #232a3b;background:#0e121b}
    .sgf-bar button,.sgf-bar input,.sgf-form input,.sgf-form select{background:#181d2b;color:#e6e8ee;border:1px solid #2c354b;border-radius:8px;padding:7px 11px;font:inherit}
    .sgf-bar button{cursor:pointer}
    .sgf-bar button.on{background:#2563eb;border-color:#2563eb;color:#fff}
    .sgf-bar button.acc{background:#0f766e;border-color:#0f766e;color:#fff}
    .sgf-crumb{display:flex;align-items:center;gap:6px;flex-wrap:wrap;padding:8px 18px;font-size:13px;background:#0b0f18;border-bottom:1px solid #232a3b;color:#94a3b8}
    .sgf-crumb button{background:none;border:none;color:#93c5fd;cursor:pointer;padding:2px 4px;font:inherit}
    .sgf-crumb button:hover{text-decoration:underline}
    .sgf-body{display:grid;grid-template-columns:1.3fr .9fr;min-height:360px;flex:1;overflow:hidden}
    @media (max-width:760px){.sgf-body{grid-template-columns:1fr}}
    .sgf-list{overflow:auto;padding:10px 14px;border-right:1px solid #232a3b}
    .sgf-item{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 10px;border-radius:8px;
      border:1px solid transparent;cursor:pointer;margin-bottom:6px;background:#171c29}
    .sgf-item:hover,.sgf-item.sel{border-color:#3b82f6;background:#1c2335}
    .sgf-meta{min-width:0;flex:1}
    .sgf-name{font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .sgf-sub{font-size:12px;color:#94a3b8}
    .sgf-acts{display:flex;gap:5px;flex-shrink:0}
    .sgf-acts button{background:#0f131d;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:4px 8px;cursor:pointer;font-size:12px}
    .sgf-acts button.del{color:#fca5a5;border-color:#7f1d1d}
    .sgf-prev{overflow:auto;padding:14px;display:flex;flex-direction:column;gap:10px;background:#0b0f17}
    .sgf-prev img{max-width:100%;max-height:320px;object-fit:contain;background:#fff;border-radius:8px;padding:8px}
    .sgf-msg{padding:9px 18px;font-size:13px;color:#93c5fd;border-top:1px solid #232a3b;min-height:1.4em}
    .sgf-msg.err{color:#fca5a5}
    .sgf-form{padding:16px 18px;display:flex;flex-direction:column;gap:14px}
    .sgf-field{display:flex;flex-direction:column;gap:6px}
    .sgf-field label{font-size:13px;color:#cbd5e1;font-weight:600}
    .sgf-formats{display:grid;gap:8px}
    .sgf-fmt{display:flex;align-items:flex-start;gap:10px;padding:10px 12px;border:1px solid #2c354b;border-radius:10px;background:#171c29;cursor:pointer}
    .sgf-fmt:has(input:checked){border-color:#3b82f6;background:#1c2740}
    .sgf-fmt small{display:block;color:#94a3b8;font-size:12px;margin-top:2px}
    .sgf-foot{display:flex;justify-content:flex-end;gap:8px;padding:12px 18px;border-top:1px solid #232a3b;background:#0e121b}
    .sgf-foot button{border-radius:8px;padding:8px 14px;border:1px solid #2c354b;background:#181d2b;color:#e6e8ee;cursor:pointer;font:inherit}
    .sgf-foot button.pri{background:#2563eb;border-color:#2563eb;color:#fff;font-weight:600}
    .sgf-ov.sgf-dlg-ov{z-index:10050;background:rgba(2,6,23,.82);animation:sgfFade .14s ease-out}
    .sgf-box.xs{width:min(430px,92vw);animation:sgfPop .16s ease-out}
    .sgf-dlg-body{padding:16px 18px;display:flex;flex-direction:column;gap:10px;line-height:1.45;color:#cbd5e1}
    .sgf-dlg-body p{margin:0}
    .sgf-dlg-body strong{color:#f8fafc}
    .sgf-dlg-body input{background:#181d2b;color:#f8fafc;border:1px solid #334155;border-radius:8px;padding:9px 12px;font:inherit;width:100%;box-sizing:border-box}
    .sgf-dlg-body input:focus{outline:none;border-color:#3b82f6;box-shadow:0 0 0 3px rgba(59,130,246,.22)}
    .sgf-dlg-hint{font-size:12px;color:#94a3b8}
    .sgf-foot button.danger{background:#dc2626;border-color:#dc2626;color:#fff;font-weight:600}
    .sgf-foot button.danger:hover{background:#b91c1c}
    @keyframes sgfFade{from{opacity:0}to{opacity:1}}
    @keyframes sgfPop{from{opacity:0;transform:scale(.96) translateY(6px)}to{opacity:1;transform:none}}
  `;
  document.head.appendChild(css);

  const AMP = String.fromCharCode(38);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": AMP + "amp;", "<": AMP + "lt;", ">": AMP + "gt;", '"': AMP + "quot;", "'": AMP + "#39;",
  }[c]));
  const encodePath = (p) => String(p || "").split("/").map(encodeURIComponent).join("/");
  const fmtBytes = (n) => (n < 1024 ? n + " B" : n < 1048576 ? (n / 1024).toFixed(1) + " KB" : (n / 1048576).toFixed(2) + " MB");
  const fmtDate = (iso) => { try { return new Date(iso).toLocaleString(); } catch { return iso || ""; } };
  const toast = (m) => (typeof showToast === "function" ? showToast(m) : console.log(m));

  function getCurrentDoc(customTitle) {
    if (typeof state === "undefined") return null;
    return {
      title: customTitle || state.title || "diagrama",
      theme: state.theme,
      grid_size: state.gridSize,
      nodes: state.nodes,
      edges: state.edges,
    };
  }

  function getCurrentSvgMarkup() {
  if (typeof window.buildExportSvg === "function") {
    return window.buildExportSvg({
      theme: (window.state && window.state.theme) || "dark",
      transparentBg: false,
    });
  }
  const svg = document.querySelector("svg#diagramSvg");
  if (!svg) return null;
  const clone = svg.cloneNode(true);
  if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  return new XMLSerializer().serializeToString(clone);
})();
