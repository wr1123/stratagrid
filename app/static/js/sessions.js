(() => {
  const qs = new URLSearchParams(location.search);
  if (qs.get("embed") === "1") return;
  const skipRecover = !!qs.get("id") || /data=/.test(location.hash);

  const FORMAT = "stratagrid", FORMAT_VERSION = 1;
  const LS_KEY = "sg:draft", SS_KEY = "sg:sid";

  const css = document.createElement("style");
  css.textContent = `
    .sgx-recover{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9999;max-width:min(560px,94vw);
      background:#1d3557;color:#fff;border:1px solid #3b6ea8;border-radius:10px;padding:10px 14px;
      display:flex;gap:10px;align-items:center;flex-wrap:wrap;font:14px system-ui,sans-serif;box-shadow:0 8px 24px #0008}
    .sgx-recover button{border-radius:6px;border:1px solid #fff6;background:transparent;color:#fff;cursor:pointer;padding:4px 10px;font:inherit}
    .sgx-recover button.primary{background:#4f7cff;border-color:#4f7cff}
    #sgDraftBadge{font-size:10px;color:var(--ui-muted,#94a3b8);white-space:nowrap}
    @media (max-width:600px){#sgDraftBadge{display:none}}
  `;
  document.head.appendChild(css);

  async function init() {
    if (typeof state === "undefined" || typeof loadDocumentObject !== "function") {
      console.error("[sessions] no pude acceder a state/loadDocumentObject (¿canvas.js es un módulo?)");
      return;
    }

    const toast = (m) => (typeof showToast === "function" ? showToast(m) : console.log(m));
    const currentDoc = () => ({ title: state.title, theme: state.theme, grid_size: state.gridSize, nodes: state.nodes, edges: state.edges });
    const signature = () => JSON.stringify(currentDoc());
    const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => b.toString(16).padStart(2, "0")).join("");
    const fit = () => { if (typeof fitDiagramToViewport === "function") requestAnimationFrame(() => fitDiagramToViewport(56)); };
    const hhmm = () => new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    const ago = (iso) => {
      const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
      if (isNaN(m)) return "";
      if (m < 1) return "hace un momento";
      if (m < 60) return "hace " + m + " min";
      const h = Math.round(m / 60);
      return h < 48 ? "hace " + h + " h" : "hace " + Math.round(h / 24) + " días";
    };
    const slug = (s) => (s || "diagrama").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "diagrama";
    const clean = (doc) => {
      doc.nodes = (doc.nodes || []).filter((n) => n && typeof n.id === "string");
      doc.edges = (doc.edges || []).filter((e) => e && typeof e.source === "string" && typeof e.target === "string");
      return doc;
    };

    // ---- id de sesión por pestaña ----
    let sid = null;
    try { sid = sessionStorage.getItem(SS_KEY); } catch (_) {}
    if (!sid) { sid = newId(); try { sessionStorage.setItem(SS_KEY, sid); } catch (_) {} }

    // ---- almacenamiento local (usuarios sin sesión o red de seguridad) ----
    const localGet = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || "null"); } catch (_) { return null; } };
    const localSet = (doc) => { try { localStorage.setItem(LS_KEY, JSON.stringify({ saved_at: new Date().toISOString(), document: doc })); } catch (_) {} };
    const localClear = () => { try { localStorage.removeItem(LS_KEY); } catch (_) {} };

    // ---- servidor ----
    let serverOK = false;
    async function srv(method, path, body) {
      const r = await fetch("/api/sessions" + path, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : undefined,
      });
      if (r.status === 401 || r.status === 403) serverOK = false;
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }
    try {
      const s = await (await fetch("/api/auth/status")).json();
      serverOK = !!s.authenticated;
    } catch (_) { serverOK = false; }

    function setBadge(text) {
      let b = document.getElementById("sgDraftBadge");
      if (!b) {
        const brand = document.querySelector(".brand");
        if (!brand) return;
        b = document.createElement("span");
        b.id = "sgDraftBadge";
        brand.appendChild(b);
      }
      b.textContent = text;
    }

    // ---- autoguardado: guarda cuando el diagrama lleva ~2.5 s sin cambiar ----
    let lastSeen = signature(), lastSaved = lastSeen;
    if (skipRecover) setTimeout(() => { lastSeen = lastSaved = signature(); }, 2000);

    async function tick() {
      let sig;
      try { sig = signature(); } catch (_) { return; }
      if (sig !== lastSeen) { lastSeen = sig; return; }
      if (sig === lastSaved || !state.nodes.length) return;
      const doc = currentDoc();
      try {
        if (serverOK) await srv("PUT", "/" + sid, doc);
        else localSet(doc);
        setBadge("✓ borrador " + hhmm() + (serverOK ? "" : " (local)"));
      } catch (_) {
        localSet(doc);
        setBadge("✓ borrador " + hhmm() + " (local)");
      }
      lastSaved = sig;
    }
    setInterval(tick, 2500);

    // ---- al guardar de verdad con 💾, el borrador sobra ----
    const prevFetch = window.fetch;
    window.fetch = async (...a) => {
      const res = await prevFetch(...a);
      try {
        const url = new URL(typeof a[0] === "string" ? a[0] : a[0].url, location.href);
        const method = ((a[1] && a[1].method) || (a[0] && a[0].method) || "GET").toUpperCase();
        if (res.ok && method === "POST" && url.pathname === "/api/diagrams") {
          if (serverOK) srv("DELETE", "/" + sid).catch(() => {}); else localClear();
          lastSeen = lastSaved = signature();
          setBadge("");
        }
      } catch (_) {}
      return res;
    };

    // ---- recuperar borrador ----
    async function recover(c) {
      try {
        let doc;
        if (c.kind === "server") {
          doc = (await srv("GET", "/" + c.id)).document;
          sid = c.id;
          try { sessionStorage.setItem(SS_KEY, sid); } catch (_) {}
        } else {
          doc = c.doc;
        }
        loadDocumentObject(clean(doc));
        fit();
        lastSeen = lastSaved = signature();
        toast("✓ Borrador recuperado");
      } catch (_) { toast("No se pudo recuperar el borrador"); }
    }
    async function discard(c) {
      try { if (c.kind === "server") await srv("DELETE", "/" + c.id); else localClear(); } catch (_) {}
    }
    function showBanner(c) {
      const bar = document.createElement("div");
      bar.className = "sgx-recover";
      const txt = document.createElement("span");
      txt.textContent = "Tienes un borrador sin guardar: «" + (c.title || "sin título") + "» · " + c.nodes + " nodos · " + ago(c.saved_at);
      const ok = document.createElement("button");
      ok.className = "primary"; ok.textContent = "Recuperar";
      const no = document.createElement("button");
      no.textContent = "Descartar";
      ok.onclick = () => { bar.remove(); recover(c); };
      no.onclick = () => { bar.remove(); discard(c); };
      bar.append(txt, ok, no);
      document.body.appendChild(bar);
    }
    async function offerRecovery() {
      let cand = null;
      try {
        if (serverOK) {
          const { sessions } = await srv("GET", "");
          const s = sessions.find((x) => x.nodes > 0);
          if (s) cand = { kind: "server", id: s.id, title: s.title, nodes: s.nodes, saved_at: s.saved_at };
        } else {
          const l = localGet();
          if (l && l.document && Array.isArray(l.document.nodes) && l.document.nodes.length) {
            cand = { kind: "local", title: l.document.title, nodes: l.document.nodes.length, saved_at: l.saved_at, doc: l.document };
          }
        }
      } catch (_) {}
      if (cand && !state.nodes.length) showBanner(cand);
    }

    // ---- archivo .sgrid ----
    function downloadSgrid() {
      const env = { format: FORMAT, format_version: FORMAT_VERSION, kind: "diagram", saved_at: new Date().toISOString(), document: currentDoc() };
      const blob = new Blob([JSON.stringify(env, null, 2)], { type: "application/json" });
      const a = document.createElement("a");
      const url = URL.createObjectURL(blob);
      a.href = url;
      a.download = slug(state.title) + ".sgrid";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast("✓ Descargado " + a.download);
    }
    async function openSgrid(file) {
      if (file.size > 10 * 1024 * 1024) return toast("Archivo demasiado grande");
      let env;
      try { env = JSON.parse(await file.text()); } catch (_) { return toast("El archivo no es un .sgrid válido"); }
      let doc = null;
      if (env && env.format === FORMAT) {
        if (env.format_version > FORMAT_VERSION) return toast("Archivo de una versión más nueva de StrataGrid");
        doc = env.document;
      } else if (env && Array.isArray(env.nodes)) {
        doc = env;
      }
      if (!doc || !Array.isArray(doc.nodes)) return toast("El archivo no contiene un diagrama válido");
      loadDocumentObject(clean(doc));
      fit();
      toast("✓ Abierto " + file.name);
    }
    (function addButtons() {
      const host = document.querySelector(".toolbar-actions");
      if (!host) return;
      const input = document.createElement("input");
      input.type = "file"; input.accept = ".sgrid,application/json"; input.hidden = true;
      input.onchange = () => { const f = input.files && input.files[0]; input.value = ""; if (f) openSgrid(f); };
      const mk = (id, label, title, fn) => {
        const b = document.createElement("button");
        b.type = "button"; b.id = id; b.className = "btn-ghost"; b.textContent = label; b.title = title; b.onclick = fn;
        return b;
      };
      const dl = mk("btnDownloadSgrid", "⬇ .sgrid", "Descargar el diagrama como archivo .sgrid", downloadSgrid);
      const up = mk("btnOpenSgrid", "⬆ .sgrid", "Abrir un archivo .sgrid", () => input.click());
      const anchor = document.getElementById("btnSaveServer");
      if (anchor) anchor.after(dl, up, input); else host.append(dl, up, input);
    })();

    if (!skipRecover) offerRecovery();
  }

  if (document.readyState === "complete") init();
  else window.addEventListener("load", init);
})();
