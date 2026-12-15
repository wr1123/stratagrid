// v1.4.0: Auto-Layout (LR/TD), Buscador catálogo, Paleta Cmd+K, Copy/Paste/Duplicate/Group, Badges, Temas y K8s/SQL

const SVG_NS = "http://www.w3.org/2000/svg";

const K8S_SAMPLE = [
  "apiVersion: networking.k8s.io/v1",
  "kind: Ingress",
  "metadata:",
  "  name: app-ingress",
  "  namespace: production",
  "spec:",
  "  tls:",
  "    - hosts: [api.example.com]",
  "  rules:",
  "    - host: api.example.com",
  "      http:",
  "        paths:",
  "          - path: /api",
  "            backend:",
  "              service:",
  "                name: fastapi-svc",
  "---",
  "apiVersion: v1",
  "kind: Service",
  "metadata:",
  "  name: fastapi-svc",
  "  namespace: production",
  "spec:",
  "  type: ClusterIP",
  "  selector:",
  "    app: fastapi",
  "  ports:",
  "    - port: 8000",
  "---",
  "apiVersion: apps/v1",
  "kind: Deployment",
  "metadata:",
  "  name: fastapi-api",
  "  namespace: production",
  "spec:",
  "  replicas: 3",
  "  template:",
  "    metadata:",
  "      labels:",
  "        app: fastapi",
  "    spec:",
  "      containers:",
  "        - name: api",
  "          image: ghcr.io/org/fastapi:1.4",
  "      volumes:",
  "        - name: data",
  "          persistentVolumeClaim:",
  "            claimName: app-data-pvc",
  "---",
  "apiVersion: v1",
  "kind: PersistentVolumeClaim",
  "metadata:",
  "  name: app-data-pvc",
  "  namespace: production",
  "spec:",
  "  resources:",
  "    requests:",
  "      storage: 20Gi",
].join("\n");

const SQL_SAMPLE = [
  "CREATE TABLE users (",
  "  id SERIAL PRIMARY KEY,",
  "  email VARCHAR(255) NOT NULL,",
  "  created_at TIMESTAMP DEFAULT NOW()",
  ");",
  "",
  "CREATE TABLE orders (",
  "  id SERIAL PRIMARY KEY,",
  "  user_id INT REFERENCES users(id),",
  "  total NUMERIC(10, 2),",
  "  status VARCHAR(32)",
  ");",
  "",
  "CREATE TABLE order_items (",
  "  id SERIAL PRIMARY KEY,",
  "  order_id INT REFERENCES orders(id),",
  "  product_id INT REFERENCES products(id),",
  "  qty INT NOT NULL",
  ");",
  "",
  "CREATE TABLE products (",
  "  id SERIAL PRIMARY KEY,",
  "  sku VARCHAR(64) UNIQUE,",
  "  price NUMERIC(10, 2)",
  ");",
].join("\n");

export function initV14(ctx) {
  const {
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
  } = ctx;

  let clipboard = null;
  let pasteCount = 0;

  // --- Helpers de selección compatibles con selección única y múltiple ---
  function getSelectedNodeIds() {
    if (state.selectedIds && state.selectedIds.size > 0) {
      return [...state.selectedIds].filter((id) => state.nodes.some((n) => n.id === id));
    }
    if (state.selectedType === "node" && state.selectedId) {
      return [state.selectedId];
    }
    return [];
  }

  function setSelection(ids) {
    if (state.selectedIds) {
      state.selectedIds.clear();
      ids.forEach((id) => state.selectedIds.add(id));
    }
    state.selectedType = ids.length ? "node" : null;
    state.selectedId = ids.length ? ids[ids.length - 1] : null;
  }

  // --- 1. Temas extra (dark, light, blueprint, paper, nord) ---
  const VALID_THEMES = ["dark", "light", "blueprint", "paper", "nord"];
  function applyExtendedTheme(theme) {
    const t = VALID_THEMES.includes(theme) ? theme : "dark";
    if (t === "dark" || t === "light") {
      setDiagramTheme(t);
    } else {
      state.theme = t;
      document.documentElement.setAttribute("data-diagram-theme", t);
      stage?.setAttribute("data-diagram-theme", t);
      renderDiagram();
    }
    const sel = document.getElementById("themeSelectV14");
    if (sel && sel.value !== t) sel.value = t;
  }

  document.getElementById("themeSelectV14")?.addEventListener("change", (e) => {
    applyExtendedTheme(e.target.value);
    showToast("Tema: " + e.target.value);
  });

  // --- 2. Auto-Layout en 1 clic (LR / TD) con soporte Ctrl+Z ---
  function runAutoLayout(direction = "LR") {
    const regular = state.nodes.filter((n) => n.kind !== "group");
    const groups = state.nodes.filter((n) => n.kind === "group");
    if (!regular.length) {
      showToast("No hay nodos en el lienzo para ordenar");
      return;
    }

    try { commitChange?.(); } catch (_) {}

    // Mapear qué nodos pertenecían a cada grupo antes de reordenar
    const groupMembers = new Map();
    for (const g of groups) {
      const members = regular.filter((n) => {
        const cx = n.x + n.width / 2;
        const cy = n.y + n.height / 2;
        return cx >= g.x && cx <= g.x + g.width && cy >= g.y && cy <= g.y + g.height;
      });
      groupMembers.set(g.id, members);
    }

    // Cálculo topológico de capas (Kahn + relajación de ruta más larga)
    const ids = new Set(regular.map((n) => n.id));
    const adj = new Map([...ids].map((id) => [id, []]));
    const indeg = new Map([...ids].map((id) => [id, 0]));

    for (const e of state.edges) {
      if (ids.has(e.source) && ids.has(e.target) && e.source !== e.target) {
        adj.get(e.source).push(e.target);
        indeg.set(e.target, (indeg.get(e.target) || 0) + 1);
      }
    }

    const layer = new Map([...ids].map((id) => [id, 0]));
    const queue = [...ids].filter((id) => indeg.get(id) === 0);
    const visited = new Set();

    while (queue.length) {
      const u = queue.shift();
      visited.add(u);
      for (const v of adj.get(u)) {
        layer.set(v, Math.max(layer.get(v), layer.get(u) + 1));
        indeg.set(v, indeg.get(v) - 1);
        if (indeg.get(v) === 0) queue.push(v);
      }
    }
    // Nodos en ciclos (si los hay)
    for (const id of ids) {
      if (!visited.has(id)) layer.set(id, 0);
    }

    const buckets = new Map();
    for (const n of regular) {
      const l = layer.get(n.id) || 0;
      if (!buckets.has(l)) buckets.set(l, []);
      buckets.get(l).push(n);
    }

    const sortedLayers = [...buckets.keys()].sort((a, b) => a - b);
    const gapPrimary = direction === "LR" ? 250 : 165;
    const gapSecondary = direction === "LR" ? 135 : 220;

    sortedLayers.forEach((l, li) => {
      const items = buckets.get(l);
      items.forEach((n, idx) => {
        if (direction === "LR") {
          n.x = snap(100 + li * gapPrimary);
          n.y = snap(100 + idx * gapSecondary);
        } else {
          n.x = snap(100 + idx * gapSecondary);
          n.y = snap(100 + li * gapPrimary);
        }
      });
    });

    // Ajustar puertos de conectores según dirección
    for (const e of state.edges) {
      if (direction === "LR") {
        e.source_port = "right";
        e.target_port = "left";
      } else {
        e.source_port = "bottom";
        e.target_port = "top";
      }
    }

    // Reajustar grupos alrededor de sus miembros
    for (const g of groups) {
      const members = groupMembers.get(g.id) || [];
      if (!members.length) continue;
      const minX = Math.min(...members.map((m) => m.x)) - 28;
      const minY = Math.min(...members.map((m) => m.y)) - 44;
      const maxX = Math.max(...members.map((m) => m.x + m.width)) + 28;
      const maxY = Math.max(...members.map((m) => m.y + m.height)) + 26;
      g.x = snap(minX);
      g.y = snap(minY);
      g.width = snap(maxX - minX);
      g.height = snap(maxY - minY);
    }

    renderDiagram();
    fitDiagramToViewport(48);
    showToast(direction === "LR" ? "⇄ Auto-Layout Horizontal aplicado" : "⇅ Auto-Layout Vertical aplicado");
  }

  document.getElementById("btnLayoutLR")?.addEventListener("click", () => runAutoLayout("LR"));
  document.getElementById("btnLayoutTD")?.addEventListener("click", () => runAutoLayout("TD"));

  // --- 3. Renderizado automático de Badges en nodos SVG + campo editable ---
  const viewportEl = document.getElementById("viewport") || svg;
  let paintingBadges = false;
  const obs = new MutationObserver(() => paintBadges());

  function paintBadges() {
    if (paintingBadges) return;
    paintingBadges = true;
    obs.disconnect();
    try {
      svg.querySelectorAll(".diag-node").forEach((el) => {
        el.querySelector(".node-badge-pill")?.remove();
        const node = state.nodes.find((n) => n.id === el.dataset.id);
        if (!node || !node.badge) return;

        const text = String(node.badge).trim().slice(0, 14);
        if (!text) return;

        const w = Math.max(32, text.length * 7 + 14);
        const h = 18;
        const bx = Math.max(4, (node.width || 130) - w - 6);
        const by = 6;

        const g = document.createElementNS(SVG_NS, "g");
        g.setAttribute("class", "node-badge-pill");
        g.setAttribute("transform", `translate(${bx}, ${by})`);

        const rect = document.createElementNS(SVG_NS, "rect");
        rect.setAttribute("width", String(w));
        rect.setAttribute("height", String(h));
        rect.setAttribute("rx", "9");
        rect.setAttribute("fill", node.accent || "#38bdf8");
        rect.setAttribute("fill-opacity", "0.22");
        rect.setAttribute("stroke", node.accent || "#38bdf8");
        rect.setAttribute("stroke-width", "1");

        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", String(w / 2));
        t.setAttribute("y", "12.5");
        t.setAttribute("text-anchor", "middle");
        t.setAttribute("font-size", "10");
        t.setAttribute("font-weight", "700");
        t.setAttribute("fill", "currentColor");
        t.textContent = text;

        g.appendChild(rect);
        g.appendChild(t);
        el.appendChild(g);
      });
    } finally {
      obs.observe(viewportEl, { childList: true, subtree: true });
      paintingBadges = false;
    }
  }

  paintBadges();

  // Inyectar control de Badge en el panel derecho de propiedades
  const rightPanel = document.querySelector(".panel-right");
  let badgeInput = null;
  if (rightPanel && !document.getElementById("propBadgeV14")) {
    const box = document.createElement("div");
    box.id = "badgeEditorBoxV14";
    box.className = "prop-group badge-editor-box hidden";
    box.innerHTML = [
      '<label for="propBadgeV14">Badge del nodo (ej. :8000, TLS, HA, GPU)</label>',
      '<input id="propBadgeV14" type="text" maxlength="14" placeholder="Ej. :8000, TLS, 3x" />',
    ].join("");
    rightPanel.appendChild(box);
    badgeInput = box.querySelector("#propBadgeV14");

    badgeInput.addEventListener("input", () => {
      const ids = getSelectedNodeIds();
      if (!ids.length) return;
      const n = state.nodes.find((item) => item.id === ids[0]);
      if (!n) return;
      n.badge = badgeInput.value.trim();
      paintBadges();
    });

    function syncBadgeEditor() {
      const ids = getSelectedNodeIds();
      if (ids.length === 1) {
        const n = state.nodes.find((item) => item.id === ids[0]);
        if (n) {
          box.classList.remove("hidden");
          badgeInput.value = n.badge || "";
          return;
        }
      }
      box.classList.add("hidden");
    }

    svg.addEventListener("pointerup", () => setTimeout(syncBadgeEditor, 0));
    document.addEventListener("keyup", () => setTimeout(syncBadgeEditor, 0));
  }

  // --- 4. Buscador ya integrado en el panel izquierdo ---

  // --- 5. Edición rápida: Copy (Ctrl+C), Paste (Ctrl+V), Duplicate (Ctrl+D), Group (Ctrl+G) ---
  function copySelection() {
    const ids = getSelectedNodeIds();
    if (!ids.length) return false;
    const idSet = new Set(ids);
    clipboard = {
      nodes: state.nodes.filter((n) => idSet.has(n.id)).map((n) => ({ ...n })),
      edges: state.edges.filter((e) => idSet.has(e.source) && idSet.has(e.target)).map((e) => ({ ...e })),
    };
    pasteCount = 0;
    showToast(`📋 ${clipboard.nodes.length} elemento(s) copiado(s)`);
    return true;
  }

  function pasteSelection(sourceClip = clipboard) {
    if (!sourceClip || !sourceClip.nodes.length) return false;
    try { commitChange?.(); } catch (_) {}
    pasteCount += 1;
    const offset = 24 * pasteCount;
    const idMap = new Map();
    const newIds = [];

    for (const n of sourceClip.nodes) {
      const nid = nextId(n.kind === "group" ? "group" : "node");
      idMap.set(n.id, nid);
      state.nodes.push({
        ...n,
        id: nid,
        x: snap((n.x || 0) + offset),
        y: snap((n.y || 0) + offset),
        locked: false,
      });
      newIds.push(nid);
    }

    for (const e of sourceClip.edges) {
      const s = idMap.get(e.source);
      const t = idMap.get(e.target);
      if (s && t) {
        state.edges.push({
          ...e,
          id: nextId("edge"),
          source: s,
          target: t,
        });
      }
    }

    setSelection(newIds);
    renderDiagram();
    showToast(`✓ ${newIds.length} elemento(s) pegado(s)`);
    return true;
  }

  function duplicateSelection() {
    if (!copySelection()) return;
    pasteSelection(clipboard);
  }

  function groupSelection() {
    const ids = getSelectedNodeIds();
    const members = state.nodes.filter((n) => ids.includes(n.id) && n.kind !== "group");
    if (members.length < 1) {
      showToast("Selecciona 1 o más nodos para agrupar (Ctrl+G)");
      return;
    }
    try { commitChange?.(); } catch (_) {}
    const minX = Math.min(...members.map((m) => m.x)) - 28;
    const minY = Math.min(...members.map((m) => m.y)) - 44;
    const maxX = Math.max(...members.map((m) => m.x + m.width)) + 28;
    const maxY = Math.max(...members.map((m) => m.y + m.height)) + 26;

    const gid = nextId("group");
    state.nodes.unshift({
      id: gid,
      kind: "group",
      icon: "stage",
      title: "Grupo",
      subtitle: "",
      badge: "",
      x: snap(minX),
      y: snap(minY),
      width: snap(maxX - minX),
      height: snap(maxY - minY),
      accent: "#38bdf8",
      glyphColor: "#ffffff",
      locked: false,
      z_index: 0,
    });
    setSelection([gid]);
    renderDiagram();
    showToast("📦 Contenedor creado alrededor de la selección");
  }

  // --- 6. Paleta de comandos (Cmd/Ctrl + K) ---
  const cmdModal = document.getElementById("cmdPaletteModal");
  const cmdInput = document.getElementById("cmdPaletteInput");
  const cmdList = document.getElementById("cmdPaletteList");

  function addCatalogNodeAtCenter(item) {
    try { commitChange?.(); } catch (_) {}
    const rect = svg.getBoundingClientRect();
    const cx = (rect.width / 2 - (state.viewport?.x || 0)) / (state.viewport?.scale || 1);
    const cy = (rect.height / 2 - (state.viewport?.y || 0)) / (state.viewport?.scale || 1);
    const isGroup = item.kind === "group";
    const w = isGroup ? 280 : 150;
    const h = isGroup ? 180 : 88;
    const nid = nextId(isGroup ? "group" : "node");
    state.nodes.push({
      id: nid,
      kind: isGroup ? "group" : "node",
      icon: item.icon || "note",
      title: item.title || item.label || "Servicio",
      subtitle: item.subtitle || "",
      badge: "",
      x: snap(cx - w / 2),
      y: snap(cy - h / 2),
      width: w,
      height: h,
      accent: item.accent || "#38bdf8",
      glyphColor: item.glyphColor || "#ffffff",
      locked: false,
      z_index: isGroup ? 0 : 1,
    });
    setSelection([nid]);
    renderDiagram();
    showToast("➕ Añadido: " + (item.title || item.label));
  }

  function buildCommands() {
    const actions = [
      { label: "⇄ Auto-Layout Horizontal (LR)", group: "Diseño", run: () => runAutoLayout("LR") },
      { label: "⇅ Auto-Layout Vertical (TD)", group: "Diseño", run: () => runAutoLayout("TD") },
      { label: "⤢ Encuadrar todo el diagrama", group: "Vista", run: () => fitDiagramToViewport(48) },
      { label: "📦 Agrupar selección en contenedor (Ctrl+G)", group: "Edición", run: () => groupSelection() },
      { label: "📋 Duplicar selección (Ctrl+D)", group: "Edición", run: () => duplicateSelection() },
      { label: "☸ Importar Kubernetes YAML / SQL DDL", group: "Importar", run: () => openK8sSqlModal("k8s") },
      { label: "🧜 Importar Mermaid", group: "Importar", run: () => document.getElementById("btnImportMermaid")?.click() },
      { label: "📄 Importar Docker Compose", group: "Importar", run: () => document.getElementById("btnImportCompose")?.click() },
      { label: "🔗 Compartir enlace / iframe", group: "Exportar", run: () => document.getElementById("btnShare")?.click() },
      { label: "🎨 Tema: Oscuro (Dark)", group: "Tema", run: () => applyExtendedTheme("dark") },
      { label: "🎨 Tema: Claro (Light)", group: "Tema", run: () => applyExtendedTheme("light") },
      { label: "🎨 Tema: Blueprint (Plano técnico)", group: "Tema", run: () => applyExtendedTheme("blueprint") },
      { label: "🎨 Tema: Minimal Paper", group: "Tema", run: () => applyExtendedTheme("paper") },
      { label: "🎨 Tema: Nord", group: "Tema", run: () => applyExtendedTheme("nord") },
    ];

    const flatCatalog = [];
    if (Array.isArray(NODE_CATALOG)) {
      for (const entry of NODE_CATALOG) {
        if (Array.isArray(entry.items)) {
          entry.items.forEach((it) => flatCatalog.push(it));
        } else {
          flatCatalog.push(entry);
        }
      }
    }
    flatCatalog.forEach((it) => {
      const name = it.title || it.label || it.icon;
      actions.push({
        label: `➕ Insertar nodo: ${name}`,
        group: "Catálogo",
        run: () => addCatalogNodeAtCenter(it),
      });
    });
    return actions;
  }

  let activeCmdIdx = 0;
  let filteredCmds = [];

  function renderCmdList() {
    if (!cmdList) return;
    const q = (cmdInput?.value || "").trim().toLowerCase();
    const all = buildCommands();
    filteredCmds = q ? all.filter((c) => (c.label + " " + c.group).toLowerCase().includes(q)) : all.slice(0, 18);
    activeCmdIdx = Math.min(activeCmdIdx, Math.max(0, filteredCmds.length - 1));

    cmdList.innerHTML = "";
    filteredCmds.forEach((c, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cmd-item" + (idx === activeCmdIdx ? " active" : "");
      btn.innerHTML = `<span>${c.label}</span><small>${c.group}</small>`;
      btn.addEventListener("click", () => {
        cmdModal?.classList.add("hidden");
        c.run();
      });
      cmdList.appendChild(btn);
    });
  }

  function openCmdPalette() {
    if (!cmdModal) return;
    cmdModal.classList.remove("hidden");
    if (cmdInput) {
      cmdInput.value = "";
      cmdInput.focus();
    }
    activeCmdIdx = 0;
    renderCmdList();
  }

  document.getElementById("btnCmdPalette")?.addEventListener("click", openCmdPalette);
  cmdInput?.addEventListener("input", () => {
    activeCmdIdx = 0;
    renderCmdList();
  });
  cmdInput?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      activeCmdIdx = (activeCmdIdx + 1) % Math.max(1, filteredCmds.length);
      renderCmdList();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      activeCmdIdx = (activeCmdIdx - 1 + Math.max(1, filteredCmds.length)) % Math.max(1, filteredCmds.length);
      renderCmdList();
    } else if (e.key === "Enter" && filteredCmds[activeCmdIdx]) {
      e.preventDefault();
      cmdModal?.classList.add("hidden");
      filteredCmds[activeCmdIdx].run();
    }
  });
  cmdModal?.addEventListener("click", (e) => {
    if (e.target === cmdModal) cmdModal.classList.add("hidden");
  });

  // --- 7. Modal Importar Kubernetes YAML / SQL DDL ---
  const k8sModal = document.getElementById("k8sSqlModal");
  const k8sTa = document.getElementById("k8sSqlTextarea");
  let activeImportTab = "k8s";

  function setImportTab(tab) {
    activeImportTab = tab;
    document.querySelectorAll(".import-tab-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    if (k8sTa) {
      k8sTa.placeholder = tab === "k8s"
        ? "Pega tus manifiestos Kubernetes YAML (Ingress, Service, Deployment, PVC...)"
        : "Pega sentencias SQL CREATE TABLE (...) con REFERENCES para generar relaciones FK...";
    }
  }

  function openK8sSqlModal(tab = "k8s") {
    setImportTab(tab);
    k8sModal?.classList.remove("hidden");
    k8sTa?.focus();
  }

  document.getElementById("btnImportK8sSql")?.addEventListener("click", () => openK8sSqlModal("k8s"));
  document.getElementById("btnCloseK8sSql")?.addEventListener("click", () => k8sModal?.classList.add("hidden"));
  k8sModal?.addEventListener("click", (e) => {
    if (e.target === k8sModal) k8sModal.classList.add("hidden");
  });
  document.querySelectorAll(".import-tab-btn").forEach((b) => {
    b.addEventListener("click", () => setImportTab(b.dataset.tab));
  });
  document.getElementById("btnClearK8sSql")?.addEventListener("click", () => {
    if (k8sTa) {
      k8sTa.value = "";
      k8sTa.focus();
    }
    showToast("🧹 Editor limpiado");
  });
  document.getElementById("btnSampleK8sSql")?.addEventListener("click", () => {
    if (k8sTa) k8sTa.value = activeImportTab === "k8s" ? K8S_SAMPLE : SQL_SAMPLE;
  });
  document.getElementById("btnRunK8sSql")?.addEventListener("click", async () => {
    const code = (k8sTa?.value || "").trim();
    if (!code) {
      showToast("Pega código o pulsa ✨ Cargar ejemplo");
      return;
    }
    const url = activeImportTab === "k8s" ? "/api/import/k8s" : "/api/import/sql";
    const body = activeImportTab === "k8s"
      ? { yaml: code, title: "Arquitectura Kubernetes" }
      : { sql: code, title: "Esquema SQL" };
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Error al importar");
      try { commitChange?.(); } catch (_) {}
      loadDocumentObject(data);
      k8sModal?.classList.add("hidden");
      requestAnimationFrame(() => fitDiagramToViewport(48));
      showToast(`✓ Importado (${data.nodes.length} nodos, ${data.edges.length} conexiones)`);
    } catch (err) {
      console.error("Error importando K8s/SQL:", err);
      showToast("Error: " + (err?.message || err));
    }
  });

  // --- 8. Atajos de teclado globales (Cmd/Ctrl + K, C, V, D, G, Escape) ---
  document.addEventListener("keydown", (e) => {
    const mod = e.metaKey || e.ctrlKey;
    const tag = (e.target?.tagName || "").toLowerCase();
    const editingText = tag === "input" || tag === "textarea" || tag === "select" || e.target?.isContentEditable;

    if (e.key === "Escape") {
      cmdModal?.classList.add("hidden");
      k8sModal?.classList.add("hidden");
      return;
    }
    if (mod && e.key.toLowerCase() === "k") {
      e.preventDefault();
      openCmdPalette();
      return;
    }
    if (editingText || !mod) return;

    const k = e.key.toLowerCase();
    if (k === "c") {
      if (copySelection()) e.preventDefault();
    } else if (k === "v") {
      if (pasteSelection()) e.preventDefault();
    } else if (k === "d") {
      e.preventDefault();
      duplicateSelection();
    } else if (k === "g") {
      e.preventDefault();
      groupSelection();
    }
  });
}
