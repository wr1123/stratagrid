(() => {
  const PRESETS = {
    autoencoder: {
      title: "Autoencoder Denso · ECOBICI (24 → 32 → 8 → 32 → 24)",
      layers: "24, 32, 8, 32, 24",
      hiddenAct: "LeakyReLU(0.2)",
      outAct: "Sigmoid → x̂",
      maxVis: 8,
      animated: true,
      brackets: true,
      formula: "$$\\mathrm{MSE}(x)=\\frac{1}{24}\\sum_{i=0}^{23}\\left(x_i-\\hat{x}_i\\right)^2$$",
    },
    mlp: {
      title: "Perceptrón Multicapa · Clasificación (12 → 24 → 16 → 4)",
      layers: "12, 24, 16, 4",
      hiddenAct: "ReLU",
      outAct: "Softmax → ŷ",
      maxVis: 8,
      animated: true,
      brackets: false,
      formula: "$$\\mathcal{L}_{\\text{CE}}=-\\sum_{c=1}^{4} y_c \\log(\\hat{y}_c)$$",
    },
    deep_ae: {
      title: "Autoencoder Profundo (64 → 32 → 16 → 4 → 16 → 32 → 64)",
      layers: "64, 32, 16, 4, 16, 32, 64",
      hiddenAct: "GELU",
      outAct: "Sigmoid → x̂",
      maxVis: 7,
      animated: true,
      brackets: true,
      formula: "$$z = E_\\phi(x)\\in\\mathbb{R}^4, \\qquad \\hat{x} = D_\\theta(z)$$",
    },
  };

  function parseLayers(raw) {
    const nums = String(raw || "")
      .split(/[\s,→>-]+/)
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 2048);
    return nums.length >= 2 ? nums.slice(0, 10) : [24, 32, 8, 32, 24];
  }

  function buildNeuralDiagram(opts) {
    const layers = parseLayers(opts.layers);
    const maxVis = Math.max(4, Math.min(12, Number(opts.maxVis) || 8));
    const n = layers.length;
    const minDim = Math.min(...layers);
    const bottleneckIdx = layers.indexOf(minDim);
    const isBottleneck =
      bottleneckIdx > 0 && bottleneckIdx < n - 1 && minDim < layers[0] && minDim < layers[n - 1];

    const theme = (window.state && window.state.theme) || "dark";
    const isLight = theme === "light" || theme === "paper";

    const palette = isLight
      ? { io: "#0284c7", enc: "#7c3aed", neck: "#d97706", dec: "#db2777", edge: "rgba(100, 116, 139, 0.28)" }
      : { io: "#38bdf8", enc: "#a78bfa", neck: "#f59e0b", dec: "#f472b6", edge: "rgba(148, 163, 184, 0.24)" };

    const x0 = 90;
    const dx = 185;
    const neuronSize = 24;
    const dy = 38;
    const headerY = 26;
    const topNeuronY = 108;
    const maxRows = Math.max(...layers.map((c) => Math.min(c, maxVis)));
    const stackH = (maxRows - 1) * dy + neuronSize;
    const yCenter = topNeuronY + stackH / 2 - neuronSize / 2;

    const nodes = [];
    const edges = [];
    const layerNeuronIds = [];

    layers.forEach((count, i) => {
      const lx = x0 + i * dx;
      let role = "Capa oculta";
      let accent = palette.enc;
      let sub = `${count} neuronas`;
      let act = opts.hiddenAct;
      let fillOpacity = 0.34;

      if (i === 0) {
        role = "Entrada";
        accent = palette.io;
        sub = `${count} variables`;
        act = "x";
      } else if (i === n - 1) {
        role = "Salida";
        accent = palette.io;
        sub = `${count} neuronas`;
        act = opts.outAct;
      } else if (isBottleneck && i === bottleneckIdx) {
        role = "Cuello de botella";
        accent = palette.neck;
        sub = `${count} neuronas`;
        act = `${opts.hiddenAct} → z`;
      } else if (isBottleneck && i < bottleneckIdx) {
        role = "Oculta · encoder";
        accent = palette.enc;
      } else if (isBottleneck && i > bottleneckIdx) {
        role = "Oculta · decoder";
        accent = palette.dec;
        fillOpacity = 0.85;
      }

      nodes.push({
        id: `nn_hdr_${i}`,
        kind: "nn_header",
        category: "ai",
        icon: "ai",
        title: role,
        subtitle: sub,
        x: lx + neuronSize / 2 - 80,
        y: headerY,
        width: 160,
        height: 64,
        accent,
        meta: { act },
      });

      const vis = Math.min(count, maxVis);
      const hasEllipsis = count > vis;
      const ids = [];

      for (let k = 0; k < vis; k++) {
        const ny = Math.round(yCenter + (k - (vis - 1) / 2) * dy);
        if (hasEllipsis && k === vis - 2) {
          nodes.push({
            id: `nn_ell_${i}`,
            kind: "ellipsis",
            category: "ai",
            icon: "ai",
            title: "⋮",
            subtitle: "",
            x: lx,
            y: ny,
            width: neuronSize,
            height: neuronSize,
            accent,
          });
          continue;
        }
        const nid = `n_${i}_${k}`;
        nodes.push({
          id: nid,
          kind: "neuron",
          category: "ai",
          icon: "ai",
          title: "",
          subtitle: "",
          x: lx,
          y: ny,
          width: neuronSize,
          height: neuronSize,
          accent,
          meta: { fillOpacity },
        });
        ids.push(nid);
      }
      layerNeuronIds.push(ids);
    });

    for (let i = 0; i < layerNeuronIds.length - 1; i++) {
      for (const src of layerNeuronIds[i]) {
        for (const dst of layerNeuronIds[i + 1]) {
          edges.push({
            id: `e_${src}_${dst}`,
            source: src,
            target: dst,
            source_port: "right",
            target_port: "left",
            routing: "straight",
            line_style: "solid",
            arrow_start: "none",
            arrow_end: "none",
            label: "",
            color: palette.edge,
            animated: Boolean(opts.animated),
            meta: { thin: true },
          });
        }
      }
    }

    let bottomY = topNeuronY + stackH + 26;
    if (opts.brackets && isBottleneck) {
      const encStart = x0 - 16;
      const encEnd = x0 + bottleneckIdx * dx - 12;
      if (encEnd > encStart + 60) {
        nodes.push({
          id: "brk_encoder",
          kind: "nn_bracket",
          category: "ai",
          icon: "ai",
          title: "ENCODER · comprime información",
          subtitle: "",
          x: encStart,
          y: bottomY,
          width: encEnd - encStart,
          height: 36,
          accent: palette.enc,
        });
      }
      const decStart = x0 + bottleneckIdx * dx + neuronSize + 12;
      const decEnd = x0 + (n - 1) * dx + neuronSize + 16;
      if (decEnd > decStart + 60) {
        nodes.push({
          id: "brk_decoder",
          kind: "nn_bracket",
          category: "ai",
          icon: "ai",
          title: "DECODER · reconstruye entrada",
          subtitle: "",
          x: decStart,
          y: bottomY,
          width: decEnd - decStart,
          height: 36,
          accent: palette.dec,
        });
      }
      bottomY += 54;
    }

    const formulaTxt = (opts.formula || "").trim();
    if (formulaTxt) {
      const totalW = (n - 1) * dx + neuronSize;
      const fW = Math.min(480, Math.max(320, totalW * 0.58));
      nodes.push({
        id: "nn_formula_loss",
        kind: "formula",
        category: "note",
        icon: "note",
        title: formulaTxt,
        subtitle: "",
        x: Math.round(x0 + totalW / 2 - fW / 2),
        y: bottomY,
        width: Math.round(fW),
        height: 58,
        accent: palette.io,
        meta: { framed: true },
      });
    }

    return {
      title: (opts.title || "").trim() || `Red Neuronal (${layers.join(" → ")})`,
      theme,
      grid_size: 20,
      nodes,
      edges,
    };
  }

  function openNNModal() {
    let modal = document.getElementById("sgNnModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "sgNnModal";
      modal.className = "modal-backdrop";
      modal.innerHTML = `
        <div class="modal-card" style="max-width:580px;width:94vw;padding:24px 26px 22px;border-radius:14px;box-sizing:border-box;">
          <div class="modal-head" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:18px;padding-bottom:12px;border-bottom:1px solid rgba(148,163,184,0.16);">
            <strong style="font-size:15px;letter-spacing:0.01em;">🧠 Generador de Red Neuronal</strong>
            <button type="button" id="sgNnClose" class="btn-ghost" style="padding:4px 9px;">✕</button>
          </div>
          <div style="display:grid;gap:14px;font-size:13px;">
            <label style="display:grid;gap:6px;">
              <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Plantilla rápida</span>
              <select id="sgNnPreset" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-size:13.5px;">
                <option value="autoencoder">Autoencoder Denso (24 → 32 → 8 → 32 → 24)</option>
                <option value="mlp">MLP Clasificador (12 → 24 → 16 → 4)</option>
                <option value="deep_ae">Autoencoder Profundo (64 → 32 → 16 → 4 → 16 → 32 → 64)</option>
              </select>
            </label>
            <label style="display:grid;gap:6px;">
              <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Título del diagrama</span>
              <input id="sgNnTitle" type="text" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-size:13.5px;" />
            </label>
            <label style="display:grid;gap:6px;">
              <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Neuronas por capa (separadas por coma)</span>
              <input id="sgNnLayers" type="text" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-family:monospace;font-size:13.5px;" />
            </label>
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;">
              <label style="display:grid;gap:6px;">
                <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Act. oculta</span>
                <select id="sgNnHiddenAct" style="width:100%;box-sizing:border-box;padding:10px 10px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-size:13px;">
                  <option value="LeakyReLU(0.2)">LeakyReLU(0.2)</option>
                  <option value="ReLU">ReLU</option>
                  <option value="GELU">GELU</option>
                  <option value="Tanh">Tanh</option>
                </select>
              </label>
              <label style="display:grid;gap:4px;">
                <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Act. salida</span>
                <select id="sgNnOutAct" style="width:100%;box-sizing:border-box;padding:10px 10px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-size:13px;">
                  <option value="Sigmoid → x̂">Sigmoid → x̂</option>
                  <option value="Softmax → ŷ">Softmax → ŷ</option>
                  <option value="Softplus → ŷ">Softplus → ŷ</option>
                  <option value="Linear">Linear</option>
                </select>
              </label>
              <label style="display:grid;gap:4px;">
                <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Máx. nodos/capa</span>
                <input id="sgNnMaxVis" type="number" min="4" max="12" value="8" style="width:100%;box-sizing:border-box;padding:10px 10px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-size:13px;" />
              </label>
            </div>
            <label style="display:grid;gap:6px;">
              <span style="color:#cbd5e1;font-size:12.5px;font-weight:500;">Fórmula LaTeX inferior (opcional, usa $$...$$)</span>
              <input id="sgNnFormula" type="text" style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:9px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-family:monospace;font-size:13px;" />
            </label>
            <div style="display:flex;gap:18px;flex-wrap:wrap;padding:6px 2px;">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:#e2e8f0;">
                <input id="sgNnAnim" type="checkbox" checked />
                <span>✨ Flujo sináptico animado</span>
              </label>
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;color:#e2e8f0;">
                <input id="sgNnBrackets" type="checkbox" checked />
                <span>Llaves inferiores Encoder / Decoder</span>
              </label>
            </div>
            <div style="display:flex;justify-content:flex-end;gap:10px;margin-top:6px;padding-top:14px;border-top:1px solid rgba(148,163,184,0.16);">
              <button type="button" id="sgNnCancel" class="btn-ghost" style="padding:8px 16px;">Cancelar</button>
              <button type="button" id="sgNnGenerate" class="btn-primary" style="padding:8px 18px;border-radius:9px;background:#2563eb;color:#fff;border:0;font-weight:600;cursor:pointer;">Generar en lienzo</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const applyPreset = (key) => {
        const p = PRESETS[key] || PRESETS.autoencoder;
        document.getElementById("sgNnTitle").value = p.title;
        document.getElementById("sgNnLayers").value = p.layers;
        document.getElementById("sgNnHiddenAct").value = p.hiddenAct;
        document.getElementById("sgNnOutAct").value = p.outAct;
        document.getElementById("sgNnMaxVis").value = p.maxVis;
        document.getElementById("sgNnFormula").value = p.formula;
        document.getElementById("sgNnAnim").checked = p.animated;
        document.getElementById("sgNnBrackets").checked = p.brackets;
      };
      applyPreset("autoencoder");

      document.getElementById("sgNnPreset").addEventListener("change", (e) => applyPreset(e.target.value));
      const close = () => modal.classList.add("hidden");
      document.getElementById("sgNnClose").addEventListener("click", close);
      document.getElementById("sgNnCancel").addEventListener("click", close);
      modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

      document.getElementById("sgNnGenerate").addEventListener("click", () => {
        const doc = buildNeuralDiagram({
          title: document.getElementById("sgNnTitle").value,
          layers: document.getElementById("sgNnLayers").value,
          hiddenAct: document.getElementById("sgNnHiddenAct").value,
          outAct: document.getElementById("sgNnOutAct").value,
          maxVis: document.getElementById("sgNnMaxVis").value,
          formula: document.getElementById("sgNnFormula").value,
          animated: document.getElementById("sgNnAnim").checked,
          brackets: document.getElementById("sgNnBrackets").checked,
        });
        if (typeof window.loadDocumentObject === "function") {
          window.loadDocumentObject(doc);
          if (typeof window.fitDiagramToViewport === "function") {
            setTimeout(() => window.fitDiagramToViewport(48), 50);
          }
        }
        close();
      });
    }
    modal.classList.remove("hidden");
  }

  function openLatexModal() {
    let modal = document.getElementById("sgLatexModal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "sgLatexModal";
      modal.className = "modal-backdrop";
      modal.innerHTML = `
        <div class="modal-card" style="max-width:480px;width:94vw;">
          <div class="modal-head" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <strong>∑ Insertar Fórmula LaTeX (KaTeX)</strong>
            <button type="button" id="sgLatexClose" class="btn-ghost">✕</button>
          </div>
          <div style="display:grid;gap:10px;font-size:13px;">
            <label style="display:grid;gap:4px;">
              <span>Expresión LaTeX (usa <code>$$...$$</code> o <code>$...$</code>)</span>
              <textarea id="sgLatexExpr" rows="3" style="padding:8px;border-radius:8px;background:#0f172a;color:#f1f5f9;border:1px solid #334155;font-family:monospace;">$$\\mathrm{MSE}(x)=\\frac{1}{d}\\sum_{i=1}^{d}(x_i-\\hat{x}_i)^2$$</textarea>
            </label>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button type="button" class="btn-ghost sg-ltx-sample" data-expr="$$\\mathrm{MSE}(x)=\\frac{1}{d}\\sum_{i=1}^{d}(x_i-\\hat{x}_i)^2$$">MSE</button>
              <button type="button" class="btn-ghost sg-ltx-sample" data-expr="$$\\hat{y}_{i,t}=\\operatorname{Softplus}\\!\\big(f_\\theta(\\mathbf{h}_{i,t-24},\\mathbf{e}_i,\\mathbf{w}_t)\\big)$$">Softplus NN</button>
              <button type="button" class="btn-ghost sg-ltx-sample" data-expr="$$\\sigma(z)=\\frac{1}{1+e^{-z}}\\in(0,1)$$">Sigmoid</button>
              <button type="button" class="btn-ghost sg-ltx-sample" data-expr="$$\\nabla\\mathcal{L}(\\theta)=\\frac{1}{B}\\sum_{i\\in\\mathcal{B}}\\nabla\\ell_i(\\theta)$$">SGD</button>
            </div>
            <div id="sgLatexPreview" style="min-height:54px;padding:10px;border-radius:8px;background:#0b0f14;border:1px solid #262626;display:flex;align-items:center;justify-content:center;"></div>
            <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:4px;">
              <button type="button" id="sgLatexCancel" class="btn-ghost">Cancelar</button>
              <button type="button" id="sgLatexInsert" class="btn-primary" style="padding:7px 14px;border-radius:8px;background:#2563eb;color:#fff;border:0;font-weight:600;cursor:pointer;">Añadir al lienzo</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      const exprInp = document.getElementById("sgLatexExpr");
      const prevBox = document.getElementById("sgLatexPreview");
      const updatePrev = () => {
        const raw = exprInp.value.trim();
        if (typeof window.katex !== "undefined") {
          const clean = raw.replace(/^\$\$|\$\$$/g, "").replace(/^\$|\$$/g, "");
          prevBox.innerHTML = window.katex.renderToString(clean, { displayMode: true, throwOnError: false });
        } else {
          prevBox.textContent = raw;
        }
      };
      exprInp.addEventListener("input", updatePrev);
      modal.querySelectorAll(".sg-ltx-sample").forEach((b) => {
        b.addEventListener("click", () => { exprInp.value = b.dataset.expr; updatePrev(); });
      });
      updatePrev();

      const close = () => modal.classList.add("hidden");
      document.getElementById("sgLatexClose").addEventListener("click", close);
      document.getElementById("sgLatexCancel").addEventListener("click", close);
      modal.addEventListener("click", (e) => { if (e.target === modal) close(); });

      document.getElementById("sgLatexInsert").addEventListener("click", () => {
        if (!window.state || typeof window.loadDocumentObject !== "function") return;
        const doc = {
          title: window.state.title || "Diagrama",
          theme: window.state.theme || "dark",
          grid_size: window.state.gridSize || 20,
          nodes: [...(window.state.nodes || [])],
          edges: [...(window.state.edges || [])],
        };
        doc.nodes.push({
          id: "f_" + Date.now().toString(36),
          kind: "formula",
          category: "note",
          icon: "note",
          title: exprInp.value.trim(),
          subtitle: "",
          x: 140,
          y: 140,
          width: 360,
          height: 60,
          accent: "#38bdf8",
          meta: { framed: true },
        });
        window.loadDocumentObject(doc);
        close();
      });
    }
    modal.classList.remove("hidden");
  }

  document.addEventListener("DOMContentLoaded", () => {
    document.getElementById("btnOpenNN")?.addEventListener("click", openNNModal);
    document.getElementById("btnAddLatex")?.addEventListener("click", openLatexModal);
  });
})();
