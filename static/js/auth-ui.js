(() => {
  const isEmbed = new URLSearchParams(location.search).get("embed") === "1";

  // ---------- aviso ante 401 (sin perder el trabajo abierto) ----------
  const origFetch = window.fetch.bind(window);
  let noticeShown = false;

  window.fetch = async (...args) => {
    const res = await origFetch(...args);
    if (res.status === 401) {
      try {
        const raw = typeof args[0] === "string" ? args[0] : (args[0] && args[0].url) || "";
        const path = new URL(raw, location.href).pathname;
        if (path.startsWith("/api/") && !path.startsWith("/api/auth/")) showLoginNotice();
      } catch (_) {}
    }
    return res;
  };

  const css = document.createElement("style");
  css.textContent = `
    .sgx-notice{position:fixed;top:0;left:0;right:0;z-index:9999;background:#7a2e2e;color:#fff;
      padding:10px 16px;display:flex;gap:12px;align-items:center;justify-content:center;font:14px system-ui,sans-serif}
    .sgx-notice a{color:#fff;font-weight:600}
    .sgx-notice button{background:transparent;border:1px solid #fff8;color:#fff;border-radius:6px;cursor:pointer;padding:2px 8px}
    .sgx-user{display:inline-flex;gap:6px;align-items:center;font-size:13px;opacity:.9;margin-left:8px}
    .sgx-ov{position:fixed;inset:0;background:#000a;z-index:9998;display:grid;place-items:center}
    .sgx-panel{width:min(820px,94vw);max-height:88vh;overflow:auto;background:#181b24;color:#e6e8ee;
      border:1px solid #2a2f3d;border-radius:12px;padding:20px;font:14px system-ui,sans-serif}
    .sgx-panel h2{margin:0 0 12px;font-size:18px}
    .sgx-tabs{display:flex;gap:8px;margin-bottom:14px}
    .sgx-tabs button.on{background:#4f7cff;color:#fff}
    .sgx-panel button,.sgx-panel select,.sgx-panel input{background:#0f1117;color:inherit;border:1px solid #2a2f3d;
      border-radius:6px;padding:6px 10px;font:inherit}
    .sgx-panel button{cursor:pointer}
    .sgx-panel table{width:100%;border-collapse:collapse;margin-bottom:14px}
    .sgx-panel td,.sgx-panel th{padding:6px 8px;border-bottom:1px solid #2a2f3d;text-align:left;vertical-align:middle}
    .sgx-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
    .sgx-msg{min-height:1.2em;margin-top:8px;font-size:13px}
    .sgx-msg.err{color:#ff6b6b}.sgx-msg.ok{color:#6bdc8b}
  `;
  document.head.appendChild(css);

  function showLoginNotice() {
    if (noticeShown || isEmbed) return;
    noticeShown = true;
    const n = document.createElement("div");
    n.className = "sgx-notice";
    n.innerHTML = `<span>Necesitas iniciar sesión para esta acción. Tu diagrama no se ha perdido.</span>
      <a href="/login" target="_blank" rel="noopener">Iniciar sesión (nueva pestaña)</a>
      <button type="button">Cerrar</button>`;
    n.querySelector("button").onclick = () => { n.remove(); noticeShown = false; };
    document.body.appendChild(n);
  }

  // ---------- helpers ----------
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  async function api(path, opts = {}) {
    const r = await fetch(path, { headers: { "Content-Type": "application/json" }, ...opts });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(typeof d.detail === "string" ? d.detail : "Error " + r.status);
    return d;
  }

  function openFeedbackModal(userObj) {
    if (!document.getElementById("sgxFbStyle")) {
      const st = document.createElement("style");
      st.id = "sgxFbStyle";
      st.textContent = `
        .sgx-fb-ov{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:rgba(4,7,15,.76);backdrop-filter:blur(8px);padding:16px;box-sizing:border-box}
        .sgx-fb-card{background:linear-gradient(180deg,#151c2c 0%,#101623 100%);color:#f1f5f9;border:1px solid rgba(56,189,248,.26);border-radius:16px;padding:22px;width:min(490px,95vw);max-height:90vh;overflow:auto;box-shadow:0 28px 72px rgba(0,0,0,.72);font:14px system-ui,sans-serif;box-sizing:border-box}
        .sgx-fb-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .sgx-fb-head h3{margin:0;font-size:18px;color:#f8fafc}
        .sgx-fb-sub{margin:6px 0 14px;font-size:13px;color:#94a3b8;line-height:1.45}
        .sgx-fb-chips{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-bottom:14px}
        @media(max-width:460px){.sgx-fb-chips{grid-template-columns:1fr}}
        .sgx-fb-chip{display:flex;align-items:center;gap:8px;padding:9px 11px;border-radius:10px;background:#0b101b;border:1px solid #263248;color:#cbd5e1;font-size:12.5px;font-weight:600;cursor:pointer;user-select:none;transition:.15s}
        .sgx-fb-chip:hover{border-color:#38bdf8}
        .sgx-fb-chip input{accent-color:#10b981;width:15px;height:15px;margin:0;cursor:pointer}
        .sgx-fb-chip.on{background:rgba(14,165,233,.14);border-color:#38bdf8;color:#f8fafc;box-shadow:0 0 0 1px rgba(56,189,248,.22) inset}
        .sgx-fb-lbl{display:grid;gap:6px;font-size:13px;font-weight:600;color:#e2e8f0}
        .sgx-fb-ta{width:100%;min-height:125px;resize:vertical;background:#090e1a;border:1px solid #263248;border-radius:11px;color:#f8fafc;padding:11px 12px;font:13.5px/1.5 system-ui,sans-serif;box-sizing:border-box;outline:none}
        .sgx-fb-ta:focus{border-color:#38bdf8;box-shadow:0 0 0 3px rgba(56,189,248,.16)}
        .sgx-fb-meta{display:flex;justify-content:space-between;align-items:center;font-size:11.5px;color:#64748b;margin-top:4px}
        .sgx-fb-msg{min-height:1.3em;font-size:13px;margin:10px 0 4px}
        .sgx-fb-msg.err{color:#fca5a5}
        .sgx-fb-msg.ok{color:#6ee7b7;background:rgba(16,185,129,.12);border:1px solid rgba(110,231,183,.3);padding:9px 12px;border-radius:9px}
        .sgx-fb-acts{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
        .sgx-fb-btn{background:#161e2e;color:#e2e8f0;border:1px solid #2b374f;border-radius:9px;padding:9px 14px;font:600 13.5px system-ui,sans-serif;cursor:pointer}
        .sgx-fb-btn:hover{border-color:#38bdf8}
        .sgx-fb-btn.pri{background:linear-gradient(90deg,#2563eb 0%,#0ea5e9 55%,#10b981 100%);border:none;color:#fff;box-shadow:0 6px 20px rgba(14,165,233,.25)}
        .sgx-fb-btn:disabled{opacity:.6;cursor:default}
      `;
      document.head.appendChild(st);
    }
    document.querySelectorAll(".sgx-fb-ov").forEach((n) => n.remove());

    const options = [
      { id: "feature", label: "✨ Nueva funcionalidad" },
      { id: "bug", label: "🐞 Reportar problema / error" },
      { id: "ui", label: "🎨 Diseño e interfaz" },
      { id: "nodes", label: "🧩 Nodos / Plantillas" },
      { id: "perf", label: "⚡ Rendimiento" },
      { id: "other", label: "💬 Otro comentario" },
    ];

    const ov = document.createElement("div");
    ov.className = "sgx-fb-ov";
    ov.innerHTML = `
      <div class="sgx-fb-card" role="dialog" aria-modal="true" aria-labelledby="sgxFbTitle">
        <div class="sgx-fb-head">
          <h3 id="sgxFbTitle">💡 Mejoras y Soporte</h3>
          <button type="button" class="sgx-fb-btn" id="sgxFbClose" style="padding:4px 9px" aria-label="Cerrar">✕</button>
        </div>
        <p class="sgx-fb-sub">Cuéntanos qué podemos mejorar o si estás teniendo algún problema con la aplicación. Selecciona una o varias opciones:</p>
        <form id="sgxFbForm">
          <div class="sgx-fb-chips">
            ${options.map((o) => `
              <label class="sgx-fb-chip">
                <input type="checkbox" name="cat" value="${o.id}">
                <span>${o.label}</span>
              </label>`).join("")}
          </div>
          <label class="sgx-fb-lbl">
            <span>Detalle de tu mejora o problema</span>
            <textarea id="sgxFbText" class="sgx-fb-ta" maxlength="4000" placeholder="Describe con detalle qué te gustaría ver en StrataGrid o los pasos para reproducir el problema..." required></textarea>
          </label>
          <div class="sgx-fb-meta">
            <span>${userObj && userObj.email ? `Contacto: ${esc(userObj.email)}` : "Sugerencia vinculada a tu cuenta"}</span>
            <span id="sgxFbCount">0 / 4000</span>
          </div>
          <div class="sgx-fb-msg" id="sgxFbMsg"></div>
          <div class="sgx-fb-acts">
            <button type="button" class="sgx-fb-btn" id="sgxFbCancel">Cancelar</button>
            <button type="submit" class="sgx-fb-btn pri" id="sgxFbSend">Enviar mensaje</button>
          </div>
        </form>
      </div>`;

    const close = () => { document.removeEventListener("keydown", onKey, true); ov.remove(); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close(); } };
    document.addEventListener("keydown", onKey, true);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    ov.querySelector("#sgxFbClose").onclick = close;
    ov.querySelector("#sgxFbCancel").onclick = close;

    ov.querySelectorAll(".sgx-fb-chip input").forEach((chk) => {
      chk.onchange = () => chk.closest(".sgx-fb-chip").classList.toggle("on", chk.checked);
    });

    const ta = ov.querySelector("#sgxFbText");
    const cnt = ov.querySelector("#sgxFbCount");
    const msg = ov.querySelector("#sgxFbMsg");
    const sendBtn = ov.querySelector("#sgxFbSend");

    ta.oninput = () => { cnt.textContent = `${ta.value.length} / 4000`; };

    ov.querySelector("#sgxFbForm").onsubmit = async (e) => {
      e.preventDefault();
      msg.className = "sgx-fb-msg";
      msg.textContent = "";
      const categories = Array.from(ov.querySelectorAll(".sgx-fb-chip input:checked")).map((c) => c.value);
      const message = ta.value.trim();
      if (!categories.length) {
        msg.className = "sgx-fb-msg err";
        msg.textContent = "Selecciona al menos una categoría arriba.";
        return;
      }
      if (message.length < 10) {
        msg.className = "sgx-fb-msg err";
        msg.textContent = "Por favor escribe un poco más de detalle (mínimo 10 caracteres).";
        ta.focus();
        return;
      }
      sendBtn.disabled = true;
      sendBtn.textContent = "Enviando...";
      try {
        const res = await api("/api/auth/feedback", {
          method: "POST",
          body: JSON.stringify({ categories, message }),
        });
        msg.className = "sgx-fb-msg ok";
        msg.textContent = res.message || "✓ ¡Mensaje enviado! Gracias por ayudarnos a mejorar.";
        sendBtn.textContent = "Enviado ✓";
        setTimeout(close, 1500);
      } catch (err) {
        msg.className = "sgx-fb-msg err";
        msg.textContent = err.message || "No se pudo enviar el mensaje";
        sendBtn.disabled = false;
        sendBtn.textContent = "Enviar mensaje";
      }
    };

    document.body.appendChild(ov);
    ta.focus();
  }

  // ---------- usuario en el topbar ----------
  function userInitials(x) {
    const base = ((x && (x.display_name || x.username)) || "SG").trim();
    const parts = base.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
    return Array.from(base).slice(0, 2).join("").toUpperCase();
  }

  function renderAvatarInto(el, x) {
    if (!el) return;
    el.textContent = "";
    if (x && x.avatar_url) {
      const img = document.createElement("img");
      img.alt = "";
      img.style.cssText = "width:100%;height:100%;object-fit:cover;border-radius:50%;display:block";
      img.onerror = () => { el.textContent = userInitials(x); };
      img.src = x.avatar_url;
      el.appendChild(img);
    } else {
      el.textContent = userInitials(x);
    }
  }

  async function imageFileToAvatarDataUrl(file) {
    if (!file || !/^image\/(png|jpeg|webp)$/i.test(file.type)) throw new Error("Selecciona una imagen PNG, JPG o WebP");
    if (file.size > 8 * 1024 * 1024) throw new Error("La imagen original no debe superar 8 MB");
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      try { await img.decode(); } catch (_) { throw new Error("Archivo de imagen dañado o no soportado"); }
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) throw new Error("Archivo de imagen dañado o no soportado");
      const size = 256;
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      ctx.imageSmoothingQuality = "high";
      const sx = Math.floor((img.naturalWidth - side) / 2);
      const sy = Math.floor((img.naturalHeight - side) / 2);
      ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
      let out = canvas.toDataURL("image/webp", 0.88);
      if (!out.startsWith("data:image/webp")) {
        ctx.globalCompositeOperation = "destination-over";
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, size, size);
        out = canvas.toDataURL("image/jpeg", 0.9);
      }
      return out;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function openAvatarModal(userObj, onUpdated) {
    if (!document.getElementById("sgxAvStyle")) {
      const st = document.createElement("style");
      st.id = "sgxAvStyle";
      st.textContent = `
        .sgx-avm-ov{position:fixed;inset:0;z-index:2147483200;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.62);padding:16px;box-sizing:border-box}
        .sgx-avm-card{background:#161b26;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:14px;padding:20px 22px;width:min(390px,94vw);max-height:90vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.55);font:14px system-ui,sans-serif;box-sizing:border-box}
        .sgx-avm-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
        .sgx-avm-head h3{margin:0;font-size:18px}
        .sgx-avm-sub{margin:8px 0 0 0;font-size:12.5px;color:#94a3b8}
        .sgx-avm-prev{width:112px;height:112px;border-radius:50%;background:#1e293b;border:2px solid #38bdf8;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:800;color:#f8fafc;overflow:hidden;box-shadow:0 8px 24px rgba(0,0,0,.4)}
        .sgx-avm-btn{background:#0f1117;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:8px;padding:8px 14px;font:inherit;cursor:pointer}
        .sgx-avm-btn:hover{border-color:#4c6ef5}
        .sgx-avm-btn.primary{background:#4c6ef5;border-color:#4c6ef5;color:#fff}
        .sgx-avm-btn.danger{color:#fca5a5;border-color:rgba(248,113,113,.35)}
        .sgx-avm-btn:disabled{opacity:.55;cursor:default}
      `;
      document.head.appendChild(st);
    }
    document.querySelectorAll(".sgx-avm-ov").forEach((n) => n.remove());

    const hadAvatar = !!userObj.avatar_url;
    let pending = null;     // data URL nueva
    let removing = false;   // quitar la foto actual

    const ov = document.createElement("div");
    ov.className = "sgx-avm-ov";
    ov.innerHTML = `
      <div class="sgx-avm-card" role="dialog" aria-modal="true">
        <div class="sgx-avm-head">
          <h3>🖼️ Foto de perfil</h3>
          <button type="button" class="sgx-avm-btn" id="sgxAvClose" style="padding:4px 9px" aria-label="Cerrar">✕</button>
        </div>
        <p class="sgx-avm-sub">PNG, JPG o WebP. Se recorta al centro en formato cuadrado.</p>
        <div style="display:flex;flex-direction:column;align-items:center;gap:14px;margin:16px 0">
          <div class="sgx-avm-prev" id="sgxAvPrev"></div>
          <input type="file" id="sgxAvFile" accept="image/png,image/jpeg,image/webp" style="display:none">
          <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center">
            <button type="button" class="sgx-avm-btn" id="sgxAvPick">📁 Elegir imagen</button>
            <button type="button" class="sgx-avm-btn danger" id="sgxAvDel">Quitar foto</button>
          </div>
        </div>
        <div id="sgxAvMsg" style="min-height:1.2em;font-size:13px;color:#ff6b6b;margin-bottom:10px"></div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <button type="button" class="sgx-avm-btn" id="sgxAvCancel">Cancelar</button>
          <button type="button" class="sgx-avm-btn primary" id="sgxAvSave" disabled>Guardar foto</button>
        </div>
      </div>`;

    const prev = ov.querySelector("#sgxAvPrev");
    const fileInp = ov.querySelector("#sgxAvFile");
    const delBtn = ov.querySelector("#sgxAvDel");
    const saveBtn = ov.querySelector("#sgxAvSave");
    const msg = ov.querySelector("#sgxAvMsg");

    const refresh = () => {
      if (pending) {
        prev.textContent = "";
        const im = new Image();
        im.alt = "";
        im.style.cssText = "width:100%;height:100%;object-fit:cover;display:block";
        im.src = pending;
        prev.appendChild(im);
      } else if (removing || !hadAvatar) {
        prev.textContent = userInitials(userObj);
      } else {
        renderAvatarInto(prev, userObj);
      }
      delBtn.style.display = (pending || (hadAvatar && !removing)) ? "" : "none";
      saveBtn.disabled = !(pending || removing);
    };

    const close = () => { document.removeEventListener("keydown", onKey, true); ov.remove(); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopImmediatePropagation(); close(); } };
    document.addEventListener("keydown", onKey, true);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    ov.querySelector("#sgxAvClose").onclick = close;
    ov.querySelector("#sgxAvCancel").onclick = close;
    ov.querySelector("#sgxAvPick").onclick = () => fileInp.click();

    fileInp.onchange = async () => {
      const f = fileInp.files && fileInp.files[0];
      fileInp.value = "";
      if (!f) return;
      msg.textContent = "";
      try {
        pending = await imageFileToAvatarDataUrl(f);
        removing = false;
        refresh();
      } catch (err) {
        msg.textContent = err.message || "No se pudo procesar la imagen";
      }
    };

    delBtn.onclick = () => {
      msg.textContent = "";
      if (pending) pending = null;
      else if (hadAvatar) removing = true;
      refresh();
    };

    saveBtn.onclick = async () => {
      if (!pending && !removing) return;
      msg.textContent = "";
      saveBtn.disabled = true;
      try {
        const res = await api("/api/auth/avatar", {
          method: "POST",
          body: JSON.stringify({ data_url: removing ? "" : pending }),
        });
        userObj.avatar_url = res.avatar_url || "";
        if (onUpdated) onUpdated(userObj);
        close();
      } catch (err) {
        msg.textContent = err.message || "No se pudo guardar la foto";
        saveBtn.disabled = false;
      }
    };

    document.body.appendChild(ov);
    refresh();
  }

  async function initUserChip() {
    if (isEmbed) return;
    let s;
    try { s = await (await origFetch("/api/auth/status")).json(); } catch (_) { return; }
    const host = document.querySelector(".toolbar-actions");
    if (!host) return;
    const box = document.createElement("span");
    box.className = "sgx-user";

    if (s.authenticated) {
      box.innerHTML = "";
      const profBtn = document.createElement("button");
      profBtn.type = "button";
      profBtn.title = "Cambiar foto de perfil";
      profBtn.style.cssText = "display:inline-flex;align-items:center;gap:7px;background:none;border:none;color:inherit;font:inherit;cursor:pointer;padding:2px 6px 2px 2px;border-radius:999px";
      const avSpan = document.createElement("span");
      avSpan.style.cssText = "width:24px;height:24px;border-radius:50%;background:#1e293b;border:1px solid #38bdf8;color:#f8fafc;font-size:10.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;overflow:hidden;flex-shrink:0";
      renderAvatarInto(avSpan, s.user);
      const nameSpan = document.createElement("span");
      nameSpan.textContent = s.user.display_name || s.user.username;
      profBtn.appendChild(avSpan);
      profBtn.appendChild(nameSpan);
      profBtn.onclick = () => openAvatarModal(s.user, (upd) => renderAvatarInto(avSpan, upd));
      box.appendChild(profBtn);
      if (s.user.role === "admin") {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn-ghost"; b.textContent = "👥 Usuarios";
        b.onclick = openAdminPanel;
        box.appendChild(b);
      }
      const fbBtn = document.createElement("button");
      fbBtn.type = "button"; fbBtn.className = "btn-ghost"; fbBtn.textContent = "💡 Mejoras";
      fbBtn.title = "Enviar sugerencias de mejora o reportar un problema";
      fbBtn.onclick = () => openFeedbackModal(s.user);
      box.appendChild(fbBtn);
      const pwBtn = document.createElement("button");
      pwBtn.type = "button"; pwBtn.className = "btn-ghost"; pwBtn.textContent = "🔑 Clave";
      pwBtn.title = "Cambiar mi contraseña";
      pwBtn.onclick = () => openPasswordModal({
        title: "Cambiar mi contraseña",
        subtitle: "Tu sesión actual se renovará y las demás sesiones se cerrarán.",
        requireCurrent: true,
        onSubmit: async ({ currentPassword, newPassword }) => {
          await api("/api/auth/change-password", {
            method: "POST",
            body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
          });
        },
      });
      box.appendChild(pwBtn);
      const delBtn = document.createElement("button");
      delBtn.type = "button"; delBtn.className = "btn-ghost"; delBtn.textContent = "Eliminar cuenta";
      delBtn.title = "Eliminar mi cuenta permanentemente";
      delBtn.onclick = openDeleteAccountModal;
      box.appendChild(delBtn);
      const out = document.createElement("button");
      out.type = "button"; out.className = "btn-ghost"; out.textContent = "Salir";
      out.onclick = async () => { await fetch("/api/auth/logout", { method: "POST" }); location.reload(); };
      box.appendChild(out);
    } else {
      const a = document.createElement("a");
      a.href = "/login"; a.target = "_blank"; a.rel = "noopener";
      a.className = "btn-ghost"; a.textContent = "🔑 Entrar";
      a.style.textDecoration = "none";
      box.appendChild(a);
    }
    host.appendChild(box);
  }

  // ---------- panel de administración ----------
  function openAdminPanel() {
        if (!document.getElementById("sgxAdmUiStyle")) {
      const st = document.createElement("style");
      st.id = "sgxAdmUiStyle";
      st.textContent = `
        .sgx-panel{background:#121723!important;border:1px solid #263147!important;border-radius:16px!important;box-shadow:0 24px 64px rgba(0,0,0,.65)!important}
        .sgx-adm-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:14px}
        .sgx-adm-title{display:flex;align-items:center;gap:10px}
        .sgx-adm-title h2{margin:0;font-size:20px;color:#f8fafc;letter-spacing:-.2px}
        .sgx-adm-pill{font-size:11.5px;color:#94a3b8;background:#1c2436;border:1px solid #2c3852;padding:3px 10px;border-radius:999px}
        .sgx-adm-close{background:transparent;border:none;color:#94a3b8;font-size:18px;cursor:pointer;padding:4px 8px;border-radius:8px}
        .sgx-adm-close:hover{background:#1e2638;color:#fff}
        .sgx-tabs{display:inline-flex!important;gap:4px!important;background:#0c1018!important;border:1px solid #232d42!important;padding:4px!important;border-radius:11px!important;margin-bottom:18px!important}
        .sgx-tabs button{border:none!important;background:transparent!important;color:#94a3b8!important;padding:7px 14px!important;border-radius:8px!important;font-weight:600!important;font-size:13px!important;cursor:pointer!important}
        .sgx-tabs button.on{background:linear-gradient(135deg,#3b82f6,#6366f1)!important;color:#fff!important;box-shadow:0 4px 14px rgba(79,70,229,.35)}
        .sgx-sec-title{font-size:15px;font-weight:700;color:#f1f5f9;margin:0 0 10px 0}
        .sgx-tbl-wrap{border:1px solid #232d42;border-radius:12px;overflow-x:auto;background:#161c2b;margin-bottom:20px}
        .sgx-tbl{width:100%;border-collapse:collapse;margin:0!important}
        .sgx-tbl th{background:#1c2436;color:#cbd5e1;font-size:12px;font-weight:600;text-align:left;padding:10px 12px;border-bottom:1px solid #263147;white-space:nowrap}
        .sgx-tbl td{padding:12px;border-bottom:1px solid #20293d;vertical-align:middle}
        .sgx-tbl tr:last-child td{border-bottom:none}
        .sgx-u-cell{display:flex;align-items:center;gap:11px;min-width:0}
        .sgx-av{width:36px;height:36px;border-radius:50%;background:#232d42;border:1px solid #33415c;color:#f1f5f9;font-weight:700;font-size:12.5px;display:flex;align-items:center;justify-content:center;flex-shrink:0;letter-spacing:.5px}
        .sgx-u-name{font-weight:700;font-size:14px;color:#f8fafc;line-height:1.25}
        .sgx-u-sub{font-size:12px;color:#94a3b8;line-height:1.3}
        .sgx-u-mail{font-size:12px;color:#94a3b8;margin-top:3px;display:flex;align-items:center;gap:5px;max-width:240px}
        .sgx-u-mail span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .sgx-badge-ok,.sgx-badge-pend{display:inline-flex;align-items:center;gap:5px;margin-top:5px;padding:2px 9px;border-radius:999px;font-size:11px;font-weight:600}
        .sgx-badge-ok{background:rgba(16,185,129,.18);color:#34d399;border:1px solid rgba(52,211,153,.3)}
        .sgx-badge-pend{background:rgba(245,158,11,.16);color:#fbbf24;border:1px solid rgba(251,191,36,.3)}
        .sgx-tbl select.role{background:#111622;color:#f1f5f9;border:1px solid #2e3a54;border-radius:9px;padding:6px 10px;font-size:13px;cursor:pointer}
        .sgx-tbl input.act{width:17px;height:17px;accent-color:#14b8a6;cursor:pointer}
        .sgx-acts{display:flex;align-items:center;gap:6px;justify-content:flex-end}
        .sgx-ico-btn{width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;background:#1c2436;border:1px solid #2c3852;color:#cbd5e1;border-radius:8px;cursor:pointer;font-size:14px;padding:0}
        .sgx-ico-btn:hover{border-color:#60a5fa;background:#242f47}
        .sgx-ico-btn.del{background:rgba(153,27,27,.22);border-color:rgba(248,113,113,.32);color:#fca5a5}
        .sgx-ico-btn.del:hover{background:#7f1d1d;border-color:#f87171}
        .sgx-new-card{border-top:1px solid #232d42;padding-top:16px}
        .sgx-new-sub{font-size:12px;color:#94a3b8;margin:-6px 0 12px 0}
        .sgx-req{color:#f87171;font-weight:700}
        .sgx-form-grid{display:grid;gap:11px}
        .sgx-fld{display:grid;gap:5px;font-size:12.5px;font-weight:600;color:#e2e8f0}
        .sgx-inp-box{position:relative;display:flex;align-items:center}
        .sgx-inp-ico{position:absolute;left:11px;font-size:14px;pointer-events:none}
        .sgx-inp{width:100%;background:#161c2b;border:1px solid #2a354d;color:#f8fafc;border-radius:10px;padding:10px 12px 10px 34px;font-size:13.5px;box-sizing:border-box;outline:none}
        .sgx-inp:focus{border-color:#38bdf8;box-shadow:0 0 0 2px rgba(56,189,248,.16)}
        .sgx-inp.no-ico{padding-left:12px}
        .sgx-eye-btn{position:absolute;right:8px;background:transparent;border:none;color:#94a3b8;cursor:pointer;font-size:14px;padding:2px 4px}
        .sgx-two-col{display:grid;grid-template-columns:1fr 130px;gap:10px}
        .sgx-submit-btn{width:100%;margin-top:4px;padding:11px 16px;border:none;border-radius:10px;background:linear-gradient(90deg,#3b82f6 0%,#10b981 100%);color:#fff;font-weight:700;font-size:14px;cursor:pointer;box-shadow:0 6px 20px rgba(16,185,129,.25)}
        .sgx-submit-btn:hover{filter:brightness(1.07)}
        .sgx-submit-btn:disabled{opacity:.6;cursor:default}
      `;
      document.head.appendChild(st);
    }
    const ov = document.createElement("div");
    ov.className = "sgx-ov";
    ov.innerHTML = `<div class="sgx-panel">
      <div class="sgx-adm-head">
        <div class="sgx-adm-title">
          <h2>Administración</h2>
          <span class="sgx-adm-pill">Panel de control</span>
        </div>
        <button type="button" id="sgxClose" class="sgx-adm-close" aria-label="Cerrar">✕</button>
      </div>
      <div class="sgx-tabs">
        <button type="button" data-t="users" class="on">👥 Usuarios</button>
        <button type="button" data-t="roles">🔑 Roles</button>
      </div>
      <div id="sgxBody"></div><div id="sgxMsg" class="sgx-msg"></div></div>`;
    document.body.appendChild(ov);
    ov.addEventListener("click", (e) => { if (e.target === ov) ov.remove(); });
    ov.querySelector("#sgxClose").onclick = () => ov.remove();

    const body = ov.querySelector("#sgxBody"), msg = ov.querySelector("#sgxMsg");
    const say = (t, ok) => { msg.textContent = t; msg.className = "sgx-msg " + (ok ? "ok" : "err"); };
    let tab = "users";

    ov.querySelectorAll(".sgx-tabs button").forEach((b) => b.onclick = () => {
      tab = b.dataset.t;
      ov.querySelectorAll(".sgx-tabs button").forEach((x) => x.classList.toggle("on", x === b));
      render();
    });

    async function render() {
      msg.textContent = "";
      try { tab === "users" ? await renderUsers() : await renderRoles(); }
      catch (e) { say(e.message, false); }
    }

    async function renderUsers() {
      const [{ users }, { roles }] = await Promise.all([api("/api/auth/admin/users"), api("/api/auth/admin/roles")]);
      const opts = (sel) => roles.map((r) => `<option ${r.name === sel ? "selected" : ""}>${esc(r.name)}</option>`).join("");
      const userById = new Map(users.map((u) => [String(u.id), u]));
      const initials = (x) => {
        const base = (x.display_name || x.username || "SG").trim();
        const parts = base.split(/\s+/).filter(Boolean);
        if (parts.length >= 2) return (Array.from(parts[0])[0] + Array.from(parts[1])[0]).toUpperCase();
        return Array.from(base).slice(0, 2).join("").toUpperCase();
      };
      const hueOf = (x) => Array.from(x.username || "").reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
      body.innerHTML = `
        <h3 class="sgx-sec-title">Usuarios registrados</h3>
        <div class="sgx-tbl-wrap">
          <table class="sgx-tbl">
            <tr><th>Usuario</th><th>Rol</th><th style="text-align:center">Activo</th><th style="text-align:right">Acciones</th></tr>
            ${users.map((x) => {
              const hue = hueOf(x);
              const showName = x.display_name && x.display_name !== x.username;
              const mailRow = x.email
                ? `<div class="sgx-u-mail" title="${esc(x.email)}">✉️ <span>${esc(x.email)}</span></div>
                   <div>${x.email_verified
                     ? '<span class="sgx-badge-ok">✓ Verificado</span>'
                     : '<span class="sgx-badge-pend">⏳ Pendiente <button type="button" class="re-em" style="margin-left:4px;padding:1px 6px;font-size:10.5px;border-radius:4px;background:#292012;color:#fcd34d;border:1px solid #92400e;cursor:pointer">Reenviar</button></span>'}</div>`
                : `<div class="sgx-u-mail" style="color:#64748b">✉️ Sin correo</div>`;
              return `<tr data-id="${x.id}">
                <td>
                  <div class="sgx-u-cell">
                    <div class="sgx-av" style="background:hsl(${hue} 45% 26%);border-color:hsl(${hue} 45% 40%);overflow:hidden">${x.avatar_url ? `<img src="${esc(x.avatar_url)}" alt="" style="width:100%;height:100%;object-fit:cover;display:block">` : esc(initials(x))}</div>
                    <div style="min-width:0">
                      <div class="sgx-u-name">${esc(x.username)}</div>
                      ${showName ? `<div class="sgx-u-sub">${esc(x.display_name)}</div>` : ""}
                      ${mailRow}
                    </div>
                  </div>
                </td>
                <td><select class="role">${opts(x.role)}</select></td>
                <td style="text-align:center"><input type="checkbox" class="act" ${x.is_active ? "checked" : ""}></td>
                <td>
                  <div class="sgx-acts">
                    <button type="button" class="sgx-ico-btn em" title="Gestionar correo" aria-label="Gestionar correo">✉️</button>
                    <button type="button" class="sgx-ico-btn pw" title="Cambiar contraseña" aria-label="Cambiar contraseña">🔑</button>
                    <button type="button" class="sgx-ico-btn del" title="Eliminar usuario" aria-label="Eliminar usuario">🗑️</button>
                  </div>
                </td>
              </tr>`;
            }).join("")}
          </table>
        </div>
        <div class="sgx-new-card">
          <h3 class="sgx-sec-title">Nuevo usuario</h3>
          <div class="sgx-new-sub">Todos los campos son obligatorios <span class="sgx-req">*</span></div>
          <form id="sgxNewUserForm" class="sgx-form-grid" autocomplete="off">
            <label class="sgx-fld">
              <span>Usuario <span class="sgx-req">*</span></span>
              <div class="sgx-inp-box"><span class="sgx-inp-ico">👤</span>
                <input id="nu" class="sgx-inp" placeholder="ej. carlos.mendoza" minlength="3" maxlength="64" required></div>
            </label>
            <label class="sgx-fld">
              <span>Nombre completo <span class="sgx-req">*</span></span>
              <div class="sgx-inp-box"><span class="sgx-inp-ico">🪪</span>
                <input id="nn" class="sgx-inp" placeholder="ej. Carlos Mendoza" minlength="2" maxlength="80" required></div>
            </label>
            <label class="sgx-fld">
              <span>Correo electrónico <span class="sgx-req">*</span></span>
              <div class="sgx-inp-box"><span class="sgx-inp-ico">✉️</span>
                <input id="ne" type="email" class="sgx-inp" placeholder="ej. carlos@stratagrid.app" maxlength="160" required></div>
            </label>
            <div class="sgx-two-col">
              <label class="sgx-fld">
                <span>Contraseña <span class="sgx-req">*</span></span>
                <div class="sgx-inp-box">
                  <input id="np" type="password" class="sgx-inp no-ico" style="padding-right:34px" placeholder="mín. 8 caracteres" minlength="8" maxlength="128" autocomplete="new-password" required>
                  <button type="button" id="npEye" class="sgx-eye-btn" aria-label="Mostrar contraseña">👁</button>
                </div>
              </label>
              <label class="sgx-fld">
                <span>Rol <span class="sgx-req">*</span></span>
                <select id="nr" class="sgx-inp no-ico" required>${opts("viewer")}</select>
              </label>
            </div>
            <button type="submit" id="nc" class="sgx-submit-btn">+ Crear usuario</button>
          </form>
        </div>`;

      body.querySelectorAll("tr[data-id]").forEach((tr) => {
        const id = tr.dataset.id;
        const patch = async (data, okMsg) => {
          try {
            await api("/api/auth/admin/users/" + id, { method: "PATCH", body: JSON.stringify(data) });
            await render(); say(okMsg, true);
          } catch (e) { await render(); say(e.message, false); }
        };
        tr.querySelector(".role").onchange = (e) => patch({ role_name: e.target.value }, "Rol actualizado");
        tr.querySelector(".act").onchange = (e) => patch({ is_active: e.target.checked }, "Estado actualizado");
        const uObj = userById.get(String(id)) || {};
        const reEmBtn = tr.querySelector(".re-em");
        if (reEmBtn) {
          reEmBtn.onclick = async () => {
            if (reEmBtn.disabled) return;
            reEmBtn.disabled = true;
            try {
              const res = await api("/api/auth/resend-verification", {
                method: "POST",
                body: JSON.stringify({ identifier: uObj.email || uObj.username }),
              });
              say(res.message || "Enlace reenviado", true);
              let rem = Number(res.retry_after || 60);
              reEmBtn.textContent = `Reenviar (${rem}s)`;
              const iv = setInterval(() => {
                rem -= 1;
                if (rem <= 0) { clearInterval(iv); reEmBtn.disabled = false; reEmBtn.textContent = "Reenviar"; }
                else reEmBtn.textContent = `Reenviar (${rem}s)`;
              }, 1000);
            } catch (e) { reEmBtn.disabled = false; say(e.message, false); }
          };
        }
        const emBtn = tr.querySelector(".em");
        if (emBtn) {
          emBtn.onclick = () => {
            openEmailModal({
              username: uObj.username || "",
              currentEmail: uObj.email || "",
              onSubmit: async ({ email, emailAction }) => {
                const res = await api("/api/auth/admin/users/" + id, {
                  method: "PATCH",
                  body: JSON.stringify({ email, email_action: emailAction }),
                });
                await render();
                if (res.warning) say(res.warning, false);
                else if (emailAction === "verify" && email) say("Correo guardado y enlace de validación enviado", true);
                else if (emailAction === "notify" && email) say("Correo guardado y notificación enviada", true);
                else say("Correo actualizado", true);
              },
            });
          };
        }
        const delBtn = tr.querySelector(".del");
    if (delBtn) {
      delBtn.onclick = async () => {
        const uname = ((userById.get(String(id)) || {}).username || tr.querySelector(".sgx-u-name")?.textContent || "").trim();
        const ok = await openConfirmModal({
              title: "Eliminar cuenta",
              message: `¿Eliminar permanentemente la cuenta "${uname}" y sus diagramas?`,
              confirmText: "Eliminar",
              danger: true,
            });
            if (!ok) return;
        try {
          await api("/api/auth/admin/users/" + id, { method: "DELETE" });
          await render();
          say("Usuario eliminado", true);
        } catch (e) { await render(); say(e.message, false); }
      };
    }
        tr.querySelector(".pw").onclick = () => {
          const uname = ((userById.get(String(id)) || {}).username || tr.querySelector(".sgx-u-name")?.textContent || "").trim();
          openPasswordModal({
            title: "Cambiar clave" + (uname ? " · " + uname : ""),
            subtitle: "Al guardar se cerrarán las sesiones activas de este usuario.",
            onSubmit: async ({ newPassword }) => {
              await api("/api/auth/admin/users/" + id, { method: "PATCH", body: JSON.stringify({ password: newPassword }) });
              await render();
              say("Contraseña cambiada (sus sesiones se cerraron)", true);
            },
          });
        };
      });
      const npEye = body.querySelector("#npEye");
      if (npEye) {
        npEye.onclick = () => {
          const inp = body.querySelector("#np");
          const show = inp.type === "password";
          inp.type = show ? "text" : "password";
          npEye.textContent = show ? "🙈" : "👁";
          npEye.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
        };
      }
      body.querySelector("#sgxNewUserForm").onsubmit = async (e) => {
        e.preventDefault();
        const btn = body.querySelector("#nc");
        const data = {
          username: body.querySelector("#nu").value.trim(),
          display_name: body.querySelector("#nn").value.trim(),
          email: body.querySelector("#ne").value.trim(),
          password: body.querySelector("#np").value,
          role_name: body.querySelector("#nr").value,
        };
        if (!data.username || !data.display_name || !data.email || !data.password || !data.role_name) {
          say("Completa todos los campos obligatorios", false);
          return;
        }
        btn.disabled = true;
        try {
          await api("/api/auth/admin/users", { method: "POST", body: JSON.stringify(data) });
          await render(); say("Usuario creado correctamente", true);
        } catch (e2) { btn.disabled = false; say(e2.message, false); }
      };
    }

    async function renderRoles() {
      const { roles } = await api("/api/auth/admin/roles");
      body.innerHTML = `<table><tr><th>Rol</th><th>Descripción</th><th>Permisos</th></tr>
        ${roles.map((r) => `<tr><td>${esc(r.name)}${r.is_system ? " 🔒" : ""}</td><td>${esc(r.description)}</td>
          <td><code>${esc(r.permissions.join(", "))}</code></td></tr>`).join("")}</table>
        <b>Nuevo rol</b>
        <div class="sgx-row">
          <input id="rn" placeholder="nombre"><input id="rd" placeholder="descripción">
          <input id="rp" placeholder="permisos separados por coma" value="diagrams:read" style="min-width:240px">
          <button type="button" id="rc">Crear</button></div>`;
      body.querySelector("#rc").onclick = async () => {
        try {
          await api("/api/auth/admin/roles", { method: "POST", body: JSON.stringify({
            name: body.querySelector("#rn").value, description: body.querySelector("#rd").value,
            permissions: body.querySelector("#rp").value.split(",").map((x) => x.trim()).filter(Boolean) }) });
          await render(); say("Rol creado", true);
        } catch (e) { say(e.message, false); }
      };
    }
    render();
  }

  
  function openPasswordModal({ title, subtitle = "", requireCurrent = false, onSubmit }) {
    if (!document.getElementById("sgx-pw-css")) {
      const st = document.createElement("style");
      st.id = "sgx-pw-css";
      st.textContent = `
        .sgx-pw-ov{position:fixed;inset:0;background:rgba(4,7,15,.76);backdrop-filter:blur(4px);z-index:10050;display:grid;place-items:center;padding:16px}
        .sgx-pw-card{width:min(410px,94vw);background:#181b24;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:14px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.55);font:14px system-ui,sans-serif;display:grid;gap:14px}
        .sgx-pw-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
        .sgx-pw-head h3{margin:0;font-size:17px}
        .sgx-pw-sub{margin:-8px 0 0;font-size:12.5px;color:#9aa3b5;line-height:1.4}
        .sgx-pw-form{display:grid;gap:12px}
        .sgx-pw-form label{display:grid;gap:6px;font-size:12.5px;color:#9aa3b5}
        .sgx-pw-wrap{position:relative;display:flex;align-items:center}
        .sgx-pw-wrap input{width:100%;padding:9px 38px 9px 11px;border-radius:8px;border:1px solid #2a2f3d;background:#0f1117;color:#e6e8ee;font:14px system-ui,sans-serif;box-sizing:border-box}
        .sgx-pw-wrap input:focus{outline:2px solid #4f7cff;border-color:transparent}
        .sgx-pw-eye{position:absolute;right:5px;background:transparent;border:0;color:#8c96ab;cursor:pointer;padding:4px 6px;border-radius:6px;font-size:14px}
        .sgx-pw-eye:hover{color:#fff;background:#222736}
        .sgx-pw-err{min-height:1.2em;font-size:13px;color:#ff6b6b}
        .sgx-pw-err.ok{color:#6bdc8b}
        .sgx-pw-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
        .sgx-pw-btn{padding:8px 14px;border-radius:8px;border:1px solid #2a2f3d;background:#0f1117;color:#e6e8ee;cursor:pointer;font:13.5px system-ui,sans-serif}
        .sgx-pw-btn.primary{background:#4f7cff;border-color:#4f7cff;color:#fff;font-weight:600}
        .sgx-pw-btn:disabled{opacity:.6;cursor:wait}
      `;
      document.head.appendChild(st);
    }

    const ov = document.createElement("div");
    ov.className = "sgx-pw-ov";
    ov.innerHTML = `
      <div class="sgx-pw-card" role="dialog" aria-modal="true">
        <div class="sgx-pw-head">
          <h3>🔑 ${esc(title)}</h3>
          <button type="button" class="sgx-pw-btn" id="sgxPwClose" style="padding:4px 9px">✕</button>
        </div>
        ${subtitle ? `<p class="sgx-pw-sub">${esc(subtitle)}</p>` : ""}
        <form class="sgx-pw-form" id="sgxPwForm">
          ${requireCurrent ? `
            <label>Contraseña actual
              <div class="sgx-pw-wrap">
                <input name="cur" type="password" autocomplete="current-password" required autofocus>
                <button type="button" class="sgx-pw-eye" aria-label="Mostrar">👁</button>
              </div>
            </label>` : ""}
          <label>Nueva contraseña (mínimo 8 caracteres)
            <div class="sgx-pw-wrap">
              <input name="p1" type="password" autocomplete="new-password" minlength="8" required ${requireCurrent ? "" : "autofocus"}>
              <button type="button" class="sgx-pw-eye" aria-label="Mostrar">👁</button>
            </div>
          </label>
          <label>Confirmar nueva contraseña
            <div class="sgx-pw-wrap">
              <input name="p2" type="password" autocomplete="new-password" minlength="8" required>
              <button type="button" class="sgx-pw-eye" aria-label="Mostrar">👁</button>
            </div>
          </label>
          <div class="sgx-pw-err" id="sgxPwMsg"></div>
          <div class="sgx-pw-actions">
            <button type="button" class="sgx-pw-btn" id="sgxPwCancel">Cancelar</button>
            <button type="submit" class="sgx-pw-btn primary" id="sgxPwSave">Guardar contraseña</button>
          </div>
        </form>
      </div>`;

    const close = () => { document.removeEventListener("keydown", onKey); ov.remove(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    ov.querySelector("#sgxPwClose").onclick = close;
    ov.querySelector("#sgxPwCancel").onclick = close;
    ov.querySelectorAll(".sgx-pw-eye").forEach((b) => {
      b.onclick = () => {
        const inp = b.previousElementSibling;
        const show = inp.type === "password";
        inp.type = show ? "text" : "password";
        b.textContent = show ? "🙈" : "👁";
      };
    });

    ov.querySelector("#sgxPwForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const msg = ov.querySelector("#sgxPwMsg");
      const saveBtn = ov.querySelector("#sgxPwSave");
      msg.className = "sgx-pw-err";
      msg.textContent = "";
      if (f.p1.value.length < 8) {
        msg.textContent = "La contraseña debe tener al menos 8 caracteres";
        return;
      }
      if (f.p1.value !== f.p2.value) {
        msg.textContent = "Las contraseñas nuevas no coinciden";
        return;
      }
      saveBtn.disabled = true;
      try {
        await onSubmit({ currentPassword: f.cur ? f.cur.value : "", newPassword: f.p1.value });
        close();
      } catch (err) {
        msg.textContent = err.message || "No se pudo cambiar la contraseña";
        saveBtn.disabled = false;
      }
    };

    document.body.appendChild(ov);
    const first = ov.querySelector("input");
    if (first) first.focus();
  }

  
  function ensureModalStyles() {
    if (document.getElementById("sgx-modal-v192")) return;
    const st = document.createElement("style");
    st.id = "sgx-modal-v192";
    st.textContent = `
      .sgx-ov{position:fixed;inset:0;background:rgba(4,7,15,.74);backdrop-filter:blur(6px);z-index:10050;display:grid;place-items:center;padding:16px}
      .sgx-card{width:min(430px,94vw);background:#151923;color:#e6e8ee;border:1px solid #2a3142;border-radius:16px;padding:24px;box-shadow:0 24px 64px rgba(0,0,0,.62);font:14px/1.45 system-ui,-apple-system,sans-serif;display:grid;gap:16px;box-sizing:border-box}
      .sgx-card *{box-sizing:border-box}
      .sgx-head{display:flex;align-items:center;justify-content:space-between;gap:12px}
      .sgx-head h3{margin:0;font-size:18px;font-weight:600;color:#f3f5fa;display:flex;align-items:center;gap:8px}
      .sgx-x{width:32px;height:32px;border-radius:8px;border:1px solid #2b3245;background:#0e121a;color:#9aa3b5;cursor:pointer;font-size:15px;display:grid;place-items:center;transition:all .15s}
      .sgx-x:hover{color:#fff;background:#1e2536;border-color:#3a435c}
      .sgx-warn{background:rgba(185,28,28,.12);border:1px solid rgba(248,113,113,.28);color:#fca5a5;border-radius:10px;padding:11px 13px;font-size:13px;line-height:1.45;margin:0}
      .sgx-form{display:grid;gap:14px}
      .sgx-lbl{display:grid;gap:7px;font-size:13px;color:#aeb7ca;font-weight:500}
      .sgx-pw-box{position:relative;display:flex;align-items:center}
      .sgx-pw-box input{width:100%;padding:10px 42px 10px 12px;border-radius:9px;border:1px solid #2b3245;background:#0d1018;color:#f3f5fa;font:14px system-ui,-apple-system,sans-serif;transition:border-color .15s,box-shadow .15s}
      .sgx-pw-box input:focus{outline:none;border-color:#4f7cff;box-shadow:0 0 0 3px rgba(79,124,255,.22)}
      .sgx-eye{position:absolute;right:6px;width:30px;height:30px;border-radius:7px;border:0;background:transparent;color:#9aa3b5;cursor:pointer;font-size:15px;display:grid;place-items:center}
      .sgx-eye:hover{color:#fff;background:#1b2130}
      .sgx-chk{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:#cbd3e3;cursor:pointer;padding:8px 10px;border-radius:10px;background:#0f131c;border:1px solid #222838;line-height:1.4}
      .sgx-chk input{width:16px;height:16px;margin:2px 0 0;accent-color:#ef4444;cursor:pointer;flex:0 0 auto}
      .sgx-msg{min-height:1.2em;font-size:13px;color:#ff7b7b;margin:0}
      .sgx-foot{display:flex;justify-content:flex-end;gap:10px;margin-top:4px}
      .sgx-btn{padding:9px 15px;border-radius:9px;border:1px solid #2d3548;background:#1b2130;color:#e6e8ee;font:600 13.5px system-ui,-apple-system,sans-serif;cursor:pointer;transition:all .15s}
      .sgx-btn:hover{background:#242c3f;border-color:#3d4760}
      .sgx-btn.danger{background:#dc2626;border-color:#dc2626;color:#fff}
      .sgx-btn.danger:hover{background:#b91c1c;border-color:#b91c1c}
      .sgx-btn:disabled{opacity:.55;cursor:wait}
    `;
    document.head.appendChild(st);
  }

  function openDeleteAccountModal() {
    ensureModalStyles();
    const ov = document.createElement("div");
    ov.className = "sgx-ov";
    ov.innerHTML = `
      <div class="sgx-card" role="dialog" aria-modal="true" aria-labelledby="sgxDelTitle">
        <div class="sgx-head">
          <h3 id="sgxDelTitle">🗑️ Eliminar mi cuenta</h3>
          <button type="button" class="sgx-x" id="sgxDelClose" aria-label="Cerrar">✕</button>
        </div>
        <p class="sgx-warn">Esta acción es permanente: eliminará tu usuario, tus sesiones activas y todos tus diagramas o borradores guardados en tu espacio.</p>
        <form class="sgx-form" id="sgxDelForm">
          <label class="sgx-lbl">Confirma tu contraseña actual
            <span class="sgx-pw-box">
              <input name="pw" type="password" autocomplete="current-password" placeholder="Ingresa tu contraseña" required autofocus>
              <button type="button" class="sgx-eye" aria-label="Mostrar contraseña">👁</button>
            </span>
          </label>
          <label class="sgx-chk">
            <input type="checkbox" name="ok" required>
            <span>Entiendo que se borrará mi cuenta y mis archivos de forma permanente</span>
          </label>
          <p class="sgx-msg" id="sgxDelMsg"></p>
          <div class="sgx-foot">
            <button type="button" class="sgx-btn" id="sgxDelCancel">Cancelar</button>
            <button type="submit" class="sgx-btn danger" id="sgxDelBtn">Eliminar cuenta</button>
          </div>
        </form>
      </div>`;

    const close = () => { document.removeEventListener("keydown", onKey); ov.remove(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    ov.querySelector("#sgxDelClose").onclick = close;
    ov.querySelector("#sgxDelCancel").onclick = close;
    ov.querySelectorAll(".sgx-eye").forEach((b) => {
      b.onclick = () => {
        const inp = b.previousElementSibling;
        const show = inp.type === "password";
        inp.type = show ? "text" : "password";
        b.textContent = show ? "🙈" : "👁";
      };
    });

    ov.querySelector("#sgxDelForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const msg = ov.querySelector("#sgxDelMsg");
      const btn = ov.querySelector("#sgxDelBtn");
      msg.textContent = "";
      btn.disabled = true;
      try {
        await api("/api/auth/delete-account", {
          method: "POST",
          body: JSON.stringify({ password: f.pw.value }),
        });
        location.href = "/login";
      } catch (err) {
        msg.textContent = err.message || "No se pudo eliminar la cuenta";
        btn.disabled = false;
      }
    };

    document.body.appendChild(ov);
    const inp = ov.querySelector('input[name="pw"]');
    if (inp) inp.focus();
  }

  function openConfirmModal({ title = "Confirmar", message = "", confirmText = "Confirmar", danger = false }) {
    if (!document.getElementById("sgx-cfm-css")) {
      const st = document.createElement("style");
      st.id = "sgx-cfm-css";
      st.textContent = `
        .sgx-cfm-ov{position:fixed;inset:0;background:rgba(4,7,15,.76);backdrop-filter:blur(4px);z-index:10050;display:grid;place-items:center;padding:16px}
        .sgx-cfm-card{width:min(410px,94vw);background:#181b24;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:14px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.55);font:14px system-ui,sans-serif;display:grid;gap:14px}
        .sgx-cfm-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
        .sgx-cfm-head h3{margin:0;font-size:17px}
        .sgx-cfm-msg{margin:0;font-size:13.5px;color:#c3c9d6;line-height:1.45}
        .sgx-cfm-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
        .sgx-cfm-btn{padding:8px 14px;border-radius:8px;border:1px solid #2a2f3d;background:#0f1117;color:#e6e8ee;cursor:pointer;font:13.5px system-ui,sans-serif}
        .sgx-cfm-btn:hover{background:#222736}
        .sgx-cfm-btn.primary{background:#4f7cff;border-color:#4f7cff;color:#fff;font-weight:600}
        .sgx-cfm-btn.danger{background:#8f2431;border-color:#b83242;color:#fff;font-weight:600}
        .sgx-cfm-btn.danger:hover{background:#a82a39}
      `;
      document.head.appendChild(st);
    }

    return new Promise((resolve) => {
      const ov = document.createElement("div");
      ov.className = "sgx-cfm-ov";
      ov.innerHTML = `
        <div class="sgx-cfm-card" role="dialog" aria-modal="true">
          <div class="sgx-cfm-head">
            <h3>${danger ? "⚠️ " : ""}${esc(title)}</h3>
            <button type="button" class="sgx-cfm-btn" id="sgxCfmClose" style="padding:4px 9px">✕</button>
          </div>
          <p class="sgx-cfm-msg">${esc(message)}</p>
          <div class="sgx-cfm-actions">
            <button type="button" class="sgx-cfm-btn" id="sgxCfmCancel">Cancelar</button>
            <button type="button" class="sgx-cfm-btn ${danger ? "danger" : "primary"}" id="sgxCfmOk">${esc(confirmText)}</button>
          </div>
        </div>`;

      const done = (val) => {
        document.removeEventListener("keydown", onKey);
        ov.remove();
        resolve(val);
      };
      const onKey = (e) => { if (e.key === "Escape") done(false); };
      document.addEventListener("keydown", onKey);
      ov.addEventListener("click", (e) => { if (e.target === ov) done(false); });
      ov.querySelector("#sgxCfmClose").onclick = () => done(false);
      ov.querySelector("#sgxCfmCancel").onclick = () => done(false);
      ov.querySelector("#sgxCfmOk").onclick = () => done(true);

      document.body.appendChild(ov);
      ov.querySelector("#sgxCfmCancel").focus();
    });
  }

  function openEmailModal({ username, currentEmail = "", onSubmit }) {
    if (!document.getElementById("sgxEmStyle")) {
      const st = document.createElement("style");
      st.id = "sgxEmStyle";
      st.textContent = `
        .sgx-em-ov{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;
          background:rgba(0,0,0,.62);padding:16px;box-sizing:border-box}
        .sgx-em-card{background:#161b26;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:14px;
          padding:20px 22px;max-height:90vh;overflow:auto;box-shadow:0 20px 60px rgba(0,0,0,.55);
          font:14px system-ui,sans-serif;box-sizing:border-box}
        .sgx-em-head{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:14px}
        .sgx-em-head h3{margin:0;font-size:18px}
        .sgx-em-btn{background:#0f1117;color:#e6e8ee;border:1px solid #2a2f3d;border-radius:8px;
          padding:8px 14px;font:inherit;cursor:pointer}
        .sgx-em-btn:hover{border-color:#4c6ef5}
        .sgx-em-btn.primary{background:#4c6ef5;border-color:#4c6ef5;color:#fff}
        .sgx-em-btn:disabled{opacity:.6;cursor:default}
        .sgx-em-actions{display:flex;gap:8px;justify-content:flex-end}`;
      document.head.appendChild(st);
    }
    document.querySelectorAll(".sgx-em-ov").forEach((n) => n.remove());
    const ov = document.createElement("div");
    ov.className = "sgx-em-ov";
    ov.innerHTML = `
      <div class="sgx-em-card" role="dialog" aria-modal="true" style="width:min(440px,94vw)">
        <div class="sgx-em-head">
          <h3>✉️ Correo · ${esc(username)}</h3>
          <button type="button" class="sgx-em-btn" id="sgxEmClose" style="padding:4px 9px">✕</button>
        </div>
        <form id="sgxEmForm" style="display:grid;gap:12px">
          <label style="display:grid;gap:6px;font-size:12.5px;color:#9aa3b5">
            Correo electrónico
            <input name="email" type="email" value="${esc(currentEmail)}" placeholder="usuario@dominio.com"
              style="width:100%;padding:9px 11px;border-radius:8px;border:1px solid #2a2f3d;background:#0f1117;color:#e6e8ee;font:14px system-ui,sans-serif;box-sizing:border-box">
          </label>
          <div style="display:grid;gap:7px;font-size:13px;color:#c3c9d6;background:#0f1117;border:1px solid #2a2f3d;border-radius:8px;padding:10px 12px">
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="radio" name="act" value="none" checked>
              <span>Solo guardar el correo (sin enviar email)</span>
            </label>
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="radio" name="act" value="notify">
              <span>Enviar notificación al nuevo correo</span>
            </label>
            <label style="display:flex;gap:8px;align-items:center;cursor:pointer">
              <input type="radio" name="act" value="verify">
              <span>Enviar validación al nuevo correo (requiere verificar)</span>
            </label>
          </div>
          <div id="sgxEmMsg" style="min-height:1.2em;font-size:13px;color:#ff6b6b"></div>
          <div class="sgx-em-actions">
            <button type="button" class="sgx-em-btn" id="sgxEmCancel">Cancelar</button>
            <button type="submit" class="sgx-em-btn primary" id="sgxEmSave">Guardar correo</button>
          </div>
        </form>
      </div>`;

    const close = () => { document.removeEventListener("keydown", onKey); ov.remove(); };
    const onKey = (e) => { if (e.key === "Escape") close(); };
    document.addEventListener("keydown", onKey);
    ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    ov.querySelector("#sgxEmClose").onclick = close;
    ov.querySelector("#sgxEmCancel").onclick = close;

    ov.querySelector("#sgxEmForm").onsubmit = async (e) => {
      e.preventDefault();
      const f = e.target;
      const msg = ov.querySelector("#sgxEmMsg");
      const btn = ov.querySelector("#sgxEmSave");
      msg.textContent = "";
      btn.disabled = true;
      try {
        await onSubmit({ email: f.email.value.trim(), emailAction: f.act.value });
        close();
      } catch (err) {
        msg.textContent = err.message || "No se pudo actualizar el correo";
        btn.disabled = false;
      }
    };

    document.body.appendChild(ov);
    ov.querySelector('input[name="email"]').focus();
  }

  document.addEventListener("DOMContentLoaded", initUserChip);
})();
