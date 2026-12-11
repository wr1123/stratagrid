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
    if (typeof window.buildExportSvg === "function") return window.buildExportSvg();
    const svg = (document.querySelector("svg#diagramSvg") || document.querySelector(".canvas-stage svg"));
    if (!svg) return null;
    const clone = svg.cloneNode(true);
    if (!clone.getAttribute("xmlns")) clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    if (!clone.getAttribute("viewBox")) {
      const r = svg.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        clone.setAttribute("viewBox", `0 0 ${Math.round(r.width)} ${Math.round(r.height)}`);
      }
    }
    return new XMLSerializer().serializeToString(clone);
  }


  function sgConfirm({ title = "Confirmar acción", message = "", confirmLabel = "Confirmar", danger = false }) {
    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "sgf-ov sgf-dlg-ov";
      ov.innerHTML = `
        <div class="sgf-box xs" role="alertdialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="sgf-head">
            <h2>${esc(title)}</h2>
            <button type="button" class="btn-ghost" data-act="no">✕</button>
          </div>
          <div class="sgf-dlg-body"><p>${message}</p></div>
          <div class="sgf-foot">
            <button type="button" data-act="no">Cancelar</button>
            <button type="button" class="${danger ? "danger" : "pri"}" data-act="yes">${esc(confirmLabel)}</button>
          </div>
        </div>`;
      const done = (val) => {
        window.removeEventListener("keydown", onKey, true);
        ov.remove();
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(false); }
        else if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); done(true); }
      };
      ov.addEventListener("click", (e) => { if (e.target === ov) done(false); });
      ov.querySelectorAll('[data-act="no"]').forEach((b) => { b.onclick = () => done(false); });
      const yesBtn = ov.querySelector('[data-act="yes"]');
      yesBtn.onclick = () => done(true);
      document.body.appendChild(ov);
      window.addEventListener("keydown", onKey, true);
      yesBtn.focus();
    });
  }

  function sgPrompt({ title = "Ingresar valor", label = "", placeholder = "", value = "", hint = "", confirmLabel = "Guardar" }) {
    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "sgf-ov sgf-dlg-ov";
      ov.innerHTML = `
        <div class="sgf-box xs" role="dialog" aria-modal="true" aria-label="${esc(title)}">
          <div class="sgf-head">
            <h2>${esc(title)}</h2>
            <button type="button" class="btn-ghost" data-act="no">✕</button>
          </div>
          <form id="sgDlgForm">
            <div class="sgf-dlg-body">
              ${label ? `<label for="sgDlgInput" style="font-size:13px;font-weight:600;color:#e2e8f0">${esc(label)}</label>` : ""}
              <input id="sgDlgInput" maxlength="100" value="${esc(value)}" placeholder="${esc(placeholder)}" autocomplete="off" />
              ${hint ? `<div class="sgf-dlg-hint">${esc(hint)}</div>` : ""}
            </div>
            <div class="sgf-foot">
              <button type="button" data-act="no">Cancelar</button>
              <button type="submit" class="pri">${esc(confirmLabel)}</button>
            </div>
          </form>
        </div>`;
      const input = ov.querySelector("#sgDlgInput");
      const done = (val) => {
        window.removeEventListener("keydown", onKey, true);
        ov.remove();
        resolve(val);
      };
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); done(null); }
      };
      ov.addEventListener("click", (e) => { if (e.target === ov) done(null); });
      ov.querySelectorAll('[data-act="no"]').forEach((b) => { b.onclick = () => done(null); });
      ov.querySelector("#sgDlgForm").onsubmit = (e) => {
        e.preventDefault();
        const v = input.value.trim();
        if (!v) { input.focus(); return; }
        done(v);
      };
      document.body.appendChild(ov);
      window.addEventListener("keydown", onKey, true);
      input.focus();
      input.select();
    });
  }

  // ---------- Menú "Guardar como..." ----------
  async function openSaveAsModal(defaultSubpath = "", onSaved = null) {
    const defaultName = (typeof state !== "undefined" && state.title) ? state.title : "mi-diagrama";

    const ov = document.createElement("div");
    ov.className = "sgf-ov";
    ov.innerHTML = `
      <div class="sgf-box sm" role="dialog" aria-modal="true" aria-label="Guardar archivo en Mis Archivos">
        <div class="sgf-head">
          <h2>💾 Guardar en Mis Archivos</h2>
          <button type="button" class="btn-ghost" id="sgsClose">✕</button>
        </div>
        <form class="sgf-form" id="sgsForm">
          <div class="sgf-field">
            <label for="sgsName">Nombre del archivo</label>
            <input id="sgsName" required maxlength="100" value="${esc(defaultName)}" placeholder="Ej. Arquitectura API" />
          </div>
          <div class="sgf-field">
            <label for="sgsFolder">Carpeta destino en el servidor</label>
            <select id="sgsFolder"><option value="">📁 Mis Archivos (raíz)</option></select>
          </div>
          <div class="sgf-field">
            <label>Formato del archivo</label>
            <div class="sgf-formats">
              <label class="sgf-fmt">
                <input type="radio" name="sgsFmt" value="svg" checked />
                <div><strong>🖼️ Vector responsivo (.svg)</strong><small>Ideal para web, documentación y dispositivos móviles.</small></div>
              </label>
              <label class="sgf-fmt">
                <input type="radio" name="sgsFmt" value="sgrid" />
                <div><strong>📐 Archivo StrataGrid (.sgrid)</strong><small>Formato nativo editable con todos los nodos y conexiones.</small></div>
              </label>
              <label class="sgf-fmt">
                <input type="radio" name="sgsFmt" value="both" />
                <div><strong>📦 Ambos (.svg + .sgrid)</strong><small>Guarda la imagen lista para usar y el editable juntos.</small></div>
              </label>
            </div>
          </div>
          <div class="sgf-msg" id="sgsMsg" style="border-top:none;padding:0"></div>
        </form>
        <div class="sgf-foot">
          <button type="button" id="sgsCancel">Cancelar</button>
          <button type="button" id="sgsOpenExp">🗂️ Ir a Mis Archivos</button>
          <button type="submit" form="sgsForm" class="pri" id="sgsSubmit">Guardar</button>
        </div>
      </div>`;
    document.body.appendChild(ov);

    const nameEl = ov.querySelector("#sgsName");
    const folderEl = ov.querySelector("#sgsFolder");
    const msgEl = ov.querySelector("#sgsMsg");
    const say = (t, err = false) => { msgEl.textContent = t; msgEl.className = err ? "sgf-msg err" : "sgf-msg"; };

    ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
    ov.querySelector("#sgsClose").onclick = () => ov.remove();
    ov.querySelector("#sgsCancel").onclick = () => ov.remove();
    ov.querySelector("#sgsOpenExp").onclick = () => { ov.remove(); openExplorer(folderEl.value || ""); };

    // Cargar subcarpetas existentes en Mis Archivos
    try {
      const r = await fetch("/api/files/folders");
      if (r.ok) {
        const d = await r.json();
        folderEl.innerHTML = (d.folders || [""]).map((f) =>
          `<option value="${esc(f)}">📁 Mis Archivos${f ? " / " + esc(f) : " (raíz)"}</option>`
        ).join("");
        folderEl.value = defaultSubpath || "";
      }
    } catch (_) {}

    nameEl.focus();
    nameEl.select();

    ov.querySelector("#sgsForm").onsubmit = async (e) => {
      e.preventDefault();
      const filename = nameEl.value.trim();
      if (!filename) return say("Escribe un nombre para el archivo.", true);
      const format = ov.querySelector('input[name="sgsFmt"]:checked').value;
      const subpath = folderEl.value || "";

      const payload = { filename, format, subpath };
      if (format === "svg" || format === "both") {
        const svg = getCurrentSvgMarkup();
        if (!svg) return say("No se pudo capturar el SVG del lienzo.", true);
        payload.svg = svg;
      }
      if (format === "sgrid" || format === "both") {
        const doc = getCurrentDoc(filename);
        if (!doc) return say("No hay diagrama activo en el lienzo.", true);
        payload.document = doc;
      }

      const btn = ov.querySelector("#sgsSubmit");
      btn.disabled = true;
      say("Guardando...");
      try {
        const r = await fetch("/api/files/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) {
          btn.disabled = false;
          return say(d.detail || "No se pudo guardar (verifica tu sesión).", true);
        }
        toast(`✓ Guardado en ${d.folder}: ${(d.files || []).join(", ")}`);
        ov.remove();
        if (typeof onSaved === "function") onSaved(subpath);
      } catch (_) {
        btn.disabled = false;
        say("Error de red al guardar.", true);
      }
    };
  }

  // ---------- Explorador "Mis Archivos" ----------
  function openExplorer(initialSubpath = "") {
    const ov = document.createElement("div");
    ov.className = "sgf-ov";
    ov.innerHTML = `
      <div class="sgf-box" role="dialog" aria-modal="true" aria-label="Explorador Mis Archivos">
        <div class="sgf-head">
          <h2>🗂️ Mis Archivos</h2>
          <button type="button" class="btn-ghost" id="sgfClose">✕ Cerrar</button>
        </div>
        <div class="sgf-bar">
          <button type="button" data-cat="mis_archivos" class="on">📁 Mis Archivos</button>
          <button type="button" data-cat="diagrams">📐 Diagramas</button>
          <button type="button" data-cat="sessions">⏱️ Borradores</button>
          <span style="width:1px;height:20px;background:#2c354b"></span>
          <button type="button" data-ext="all" class="on">Todos</button>
          <button type="button" data-ext="svg">.svg</button>
          <button type="button" data-ext="sgrid">.sgrid</button>
          <input id="sgfSearch" placeholder="Buscar..." style="flex:1;min-width:130px" />
          <button type="button" id="sgfNewFolder">📁+ Carpeta</button>
          <button type="button" id="sgfSaveHere" class="acc">💾 Guardar aquí</button>
        </div>
        <div class="sgf-crumb" id="sgfCrumb"></div>
        <div class="sgf-body">
          <div class="sgf-list" id="sgfList">Cargando...</div>
          <div class="sgf-prev" id="sgfPrev"><div style="color:#94a3b8">Selecciona un archivo para ver su vista previa, abrirlo o cambiarle el nombre.</div></div>
        </div>
        <div class="sgf-msg" id="sgfMsg"></div>
      </div>`;
    document.body.appendChild(ov);

    const listEl = ov.querySelector("#sgfList");
    const prevEl = ov.querySelector("#sgfPrev");
    const crumbEl = ov.querySelector("#sgfCrumb");
    const msgEl = ov.querySelector("#sgfMsg");
    const searchEl = ov.querySelector("#sgfSearch");
    const newFolderBtn = ov.querySelector("#sgfNewFolder");
    const say = (t, err = false) => { msgEl.textContent = t; msgEl.className = err ? "sgf-msg err" : "sgf-msg"; };

    ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
    ov.querySelector("#sgfClose").onclick = () => ov.remove();

    let category = "mis_archivos";
    let subpath = initialSubpath || "";
    let extFilter = "all";
    let folders = [];
    let files = [];

    function renderCrumb() {
      const rootTitle = category === "mis_archivos" ? "Mis Archivos" : (category === "diagrams" ? "Diagramas" : "Borradores");
      newFolderBtn.style.display = category === "mis_archivos" ? "" : "none";
      const parts = subpath ? subpath.split("/").filter(Boolean) : [];
      let html = `<button type="button" data-p="">📁 ${esc(rootTitle)}</button>`;
      let acc = "";
      for (const part of parts) {
        acc = acc ? `${acc}/${part}` : part;
        html += `<span>/</span><button type="button" data-p="${esc(acc)}">${esc(part)}</button>`;
      }
      crumbEl.innerHTML = html;
      crumbEl.querySelectorAll("button").forEach((b) => {
        b.onclick = () => { subpath = b.dataset.p || ""; load(); };
      });
    }

    async function load() {
      say("");
      renderCrumb();
      const qs = new URLSearchParams({ category, subpath, ext: extFilter });
      const r = await fetch("/api/files?" + qs.toString());
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        listEl.innerHTML = "";
        say(d.detail || "Inicia sesión para ver tus archivos.", true);
        return;
      }
      folders = d.folders || [];
      files = d.files || [];
      renderList();
    }

    async function renameItem(item, isFolder) {
      const currentDisplay = isFolder ? item.name : item.stem;
      const next = await sgPrompt({
        title: isFolder ? "✏️ Renombrar carpeta" : "✏️ Renombrar archivo",
        label: `Nuevo nombre para «${item.name}»`,
        value: currentDisplay,
        hint: isFolder ? "" : `Se conservará la extensión ${item.ext}`,
        confirmLabel: "Renombrar",
      });
      if (next === null || !next.trim() || next.trim() === currentDisplay) return;
      const r = await fetch("/api/files/rename", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: item.category, path: item.path, new_name: next.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return say(d.detail || "No se pudo renombrar", true);
      say(`✓ Renombrado a ${d.name}`);
      prevEl.innerHTML = `<div style="color:#94a3b8">Renombrado a <strong>${esc(d.name)}</strong>.</div>`;
      await load();
    }

    async function deleteItem(item, isFolder) {
      const ok = await sgConfirm({
        title: isFolder ? "🗑 Eliminar carpeta" : "🗑 Eliminar archivo",
        message: `¿Seguro que quieres eliminar ${isFolder ? "la carpeta" : "el archivo"} <strong>«${esc(item.name)}»</strong>? Esta acción no se puede deshacer.`,
        confirmLabel: "Eliminar",
        danger: true,
      });
      if (!ok) return;
      const url = `/api/files/${encodeURIComponent(item.category)}/${encodePath(item.path)}`;
      const r = await fetch(url, { method: "DELETE" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return say(d.detail || "No se pudo eliminar", true);
      say(`✓ Eliminado ${item.name}`);
      prevEl.innerHTML = `<div style="color:#94a3b8">Elemento eliminado.</div>`;
      await load();
    }

    function renderList() {
      const q = searchEl.value.trim().toLowerCase();
      const fFolders = q ? folders.filter((x) => x.name.toLowerCase().includes(q)) : folders;
      const fFiles = q ? files.filter((x) => x.name.toLowerCase().includes(q)) : files;

      let html = "";
      if (subpath) {
        html += `<div class="sgf-item" id="sgfUp"><div class="sgf-meta"><div class="sgf-name">⬅ .. (Subir nivel)</div></div></div>`;
      }
      html += fFolders.map((d, i) => `
        <div class="sgf-item" data-folder="${i}">
          <div class="sgf-meta">
            <div class="sgf-name">📁 ${esc(d.name)}</div>
            <div class="sgf-sub">Carpeta · ${esc(fmtDate(d.modified_at))}</div>
          </div>
          <div class="sgf-acts">
            <button type="button" class="ren" title="Cambiar nombre">✏️</button>
            <button type="button" class="del" title="Eliminar carpeta vacía">🗑</button>
          </div>
        </div>`).join("");

      html += fFiles.map((f, i) => `
        <div class="sgf-item" data-file="${i}">
          <div class="sgf-meta">
            <div class="sgf-name">${f.ext === ".svg" ? "🖼️" : "📐"} ${esc(f.name)}</div>
            <div class="sgf-sub">${esc(f.ext)} · ${fmtBytes(f.size)} · ${esc(fmtDate(f.modified_at))}</div>
          </div>
          <div class="sgf-acts">
            ${f.ext !== ".svg" ? `<button type="button" class="open" title="Abrir en el lienzo">Abrir</button>` : ""}
            <button type="button" class="ren" title="Cambiar nombre">✏️</button>
            <button type="button" class="dl" title="Descargar">⬇</button>
            <button type="button" class="del" title="Eliminar">🗑</button>
          </div>
        </div>`).join("");

      if (!html) {
        html = `<div style="color:#94a3b8;padding:12px">Esta carpeta está vacía. Usa <strong>💾 Guardar aquí</strong> para guardar tu dibujo actual.</div>`;
      }
      listEl.innerHTML = html;

      const upEl = listEl.querySelector("#sgfUp");
      if (upEl) {
        upEl.onclick = () => {
          const parts = subpath.split("/").filter(Boolean);
          parts.pop();
          subpath = parts.join("/");
          load();
        };
      }

      listEl.querySelectorAll("[data-folder]").forEach((el) => {
        const d = fFolders[Number(el.dataset.folder)];
        el.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          subpath = d.path;
          load();
        });
        el.querySelector(".ren").onclick = () => renameItem(d, true);
        el.querySelector(".del").onclick = () => deleteItem(d, true);
      });

      listEl.querySelectorAll("[data-file]").forEach((el) => {
        const f = fFiles[Number(el.dataset.file)];
        el.addEventListener("click", (e) => {
          if (e.target.closest("button")) return;
          listEl.querySelectorAll(".sgf-item").forEach((x) => x.classList.remove("sel"));
          el.classList.add("sel");
          showPreview(f);
        });
        const openBtn = el.querySelector(".open");
        if (openBtn) openBtn.onclick = () => openInCanvas(f);
        el.querySelector(".ren").onclick = () => renameItem(f, false);
        el.querySelector(".dl").onclick = () => {
          window.open(`/api/files/raw/${encodeURIComponent(f.category)}/${encodePath(f.path)}?download=1`, "_blank");
        };
        el.querySelector(".del").onclick = () => deleteItem(f, false);
      });
    }

    function showPreview(f) {
      const rawUrl = `/api/files/raw/${encodeURIComponent(f.category)}/${encodePath(f.path)}`;
      if (f.ext === ".svg") {
        prevEl.innerHTML = `
          <strong>${esc(f.name)}</strong>
          <img src="${rawUrl}?t=${Date.now()}" alt="${esc(f.name)}" />
          <div class="sgf-sub">Ruta: Mis Archivos/${esc(f.path)} · ${fmtBytes(f.size)}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-ghost" id="sgfPrevRen">✏️ Renombrar</button>
            <button type="button" class="btn-ghost" id="sgfPrevDl">⬇ Descargar SVG</button>
          </div>`;
        prevEl.querySelector("#sgfPrevRen").onclick = () => renameItem(f, false);
        prevEl.querySelector("#sgfPrevDl").onclick = () => window.open(rawUrl + "?download=1", "_blank");
      } else {
        prevEl.innerHTML = `
          <strong>${esc(f.name)}</strong>
          <div class="sgf-sub">Formato: ${esc(f.ext)} · ${fmtBytes(f.size)}</div>
          <div class="sgf-sub">Modificado: ${esc(fmtDate(f.modified_at))}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button type="button" class="btn-ghost" id="sgfOpenPrev">📐 Abrir en el lienzo</button>
            <button type="button" class="btn-ghost" id="sgfPrevRen">✏️ Renombrar</button>
          </div>`;
        prevEl.querySelector("#sgfOpenPrev").onclick = () => openInCanvas(f);
        prevEl.querySelector("#sgfPrevRen").onclick = () => renameItem(f, false);
      }
    }

    async function openInCanvas(f) {
      if (typeof loadDocumentObject !== "function") return say("No se puede cargar en el lienzo.", true);
      const rawUrl = `/api/files/raw/${encodeURIComponent(f.category)}/${encodePath(f.path)}`;
      const r = await fetch(rawUrl);
      if (!r.ok) return say("No se pudo leer el archivo", true);
      const data = await r.json().catch(() => null);
      const doc = data && data.format === "stratagrid" ? data.document : data;
      if (!doc || !Array.isArray(doc.nodes)) return say("Archivo de dibujo inválido", true);
      loadDocumentObject(doc);
      if (typeof fitDiagramToViewport === "function") requestAnimationFrame(() => fitDiagramToViewport(56));
      toast("✓ Abierto " + f.name);
      ov.remove();
    }

    ov.querySelectorAll(".sgf-bar button[data-cat]").forEach((b) => {
      b.onclick = () => {
        category = b.dataset.cat;
        subpath = "";
        ov.querySelectorAll(".sgf-bar button[data-cat]").forEach((x) => x.classList.toggle("on", x === b));
        load();
      };
    });

    ov.querySelectorAll(".sgf-bar button[data-ext]").forEach((b) => {
      b.onclick = () => {
        extFilter = b.dataset.ext;
        ov.querySelectorAll(".sgf-bar button[data-ext]").forEach((x) => x.classList.toggle("on", x === b));
        load();
      };
    });

    searchEl.oninput = renderList;

    newFolderBtn.onclick = async () => {
      const name = await sgPrompt({
        title: "📁 Nueva carpeta",
        label: "Nombre de la carpeta",
        placeholder: "Ej. Arquitectura 2026",
        hint: subpath ? `Se creará en Mis Archivos/${subpath}` : "Se creará en la raíz de Mis Archivos",
        confirmLabel: "Crear carpeta",
      });
      if (!name || !name.trim()) return;
      const r = await fetch("/api/files/mkdir", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subpath, name: name.trim() }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) return say(d.detail || "No se pudo crear la carpeta", true);
      say(`✓ Carpeta «${d.name}» creada`);
      await load();
    };

    ov.querySelector("#sgfSaveHere").onclick = () => {
      const targetSub = category === "mis_archivos" ? subpath : "";
      openSaveAsModal(targetSub, (savedSub) => {
        category = "mis_archivos";
        subpath = savedSub || "";
        ov.querySelectorAll(".sgf-bar button[data-cat]").forEach((x) => x.classList.toggle("on", x.dataset.cat === "mis_archivos"));
        load();
      });
    };

    load();
  }

  function addButtons() {
    const host = document.querySelector(".toolbar-actions");
    if (!host) return;

    if (!document.getElementById("btnSaveAsFile")) {
      const saveBtn = document.createElement("button");
      saveBtn.type = "button";
      saveBtn.id = "btnSaveAsFile";
      saveBtn.className = "btn-ghost";
      saveBtn.title = "Guardar con nombre en Mis Archivos (.svg o .sgrid)";
      saveBtn.textContent = "💾 Guardar como";
      saveBtn.onclick = () => openSaveAsModal();
      const anchor = document.getElementById("btnTemplates");
      if (anchor) anchor.before(saveBtn);
      else host.appendChild(saveBtn);
    }

    if (!document.getElementById("btnFileExplorer")) {
      const expBtn = document.createElement("button");
      expBtn.type = "button";
      expBtn.id = "btnFileExplorer";
      expBtn.className = "btn-ghost";
      expBtn.title = "Navegar y renombrar mis archivos guardados";
      expBtn.textContent = "🗂️ Mis Archivos";
      expBtn.onclick = () => openExplorer();
      const saveBtn = document.getElementById("btnSaveAsFile");
      if (saveBtn) saveBtn.after(expBtn);
      else host.appendChild(expBtn);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", addButtons);
  else addButtons();
})();
