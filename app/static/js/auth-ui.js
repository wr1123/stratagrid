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

  // ---------- usuario en el topbar ----------
  async function initUserChip() {
    if (isEmbed) return;
    let s;
    try { s = await (await origFetch("/api/auth/status")).json(); } catch (_) { return; }
    const host = document.querySelector(".toolbar-actions");
    if (!host) return;
    const box = document.createElement("span");
    box.className = "sgx-user";

    if (s.authenticated) {
      box.innerHTML = `<span>👤 ${esc(s.user.display_name || s.user.username)}</span>`;
      if (s.user.role === "admin") {
        const b = document.createElement("button");
        b.type = "button"; b.className = "btn-ghost"; b.textContent = "👥 Usuarios";
        b.onclick = openAdminPanel;
        box.appendChild(b);
      }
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
    const ov = document.createElement("div");
    ov.className = "sgx-ov";
    ov.innerHTML = `<div class="sgx-panel">
      <div style="display:flex;justify-content:space-between;align-items:center">
        <h2>Administración</h2><button type="button" id="sgxClose">✕</button></div>
      <div class="sgx-tabs">
        <button type="button" data-t="users" class="on">Usuarios</button>
        <button type="button" data-t="roles">Roles</button></div>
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
      body.innerHTML = `<div style="overflow-x:auto;max-width:100%"><table><tr><th>Usuario / Correo</th><th>Rol</th><th>Activo</th><th></th></tr>
        ${users.map((u) => `<tr data-id="${u.id}"><td>${esc(u.username)}<br><small>${esc(u.display_name)}</small>${u.email ? `<div style="font-size:12px;color:#9aa3b5;margin-top:2px">✉️ ${esc(u.email)} ${u.email_verified ? '<span style="color:#6bdc8b">(verificado)</span>' : '<span style="color:#f5b942">(pendiente)</span> <button type="button" class="re-em" style="margin-left:6px;padding:1px 7px;font-size:11px;border-radius:5px">Reenviar</button>'}</div>` : `<div style="font-size:12px;color:#6c7486;margin-top:2px">Sin correo</div>`}</td>
          <td><select class="role">${opts(u.role)}</select></td>
          <td><input type="checkbox" class="act" ${u.is_active ? "checked" : ""}></td>
          <td style="white-space:nowrap"><button type="button" class="em">Correo</button> <button type="button" class="pw">Cambiar clave</button> <button type="button" class="del" style="background:#5c1d24;color:#ffd6da;border:1px solid #992b38;border-radius:6px;padding:4px 8px;cursor:pointer">Eliminar</button></td></tr>`).join("")}</table></div>
        <b>Nuevo usuario</b>
        <div class="sgx-row">
          <input id="nu" placeholder="usuario"><input id="nn" placeholder="nombre (opcional)">
          <input id="ne" type="email" placeholder="correo (opcional)">
          <input id="np" type="password" placeholder="contraseña (mín. 8)">
          <select id="nr">${opts("viewer")}</select><button type="button" id="nc">Crear</button></div>`;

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
        const uname = (tr.querySelector("td")?.childNodes[0]?.textContent || "").trim();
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
          const uname = (tr.querySelector("td")?.childNodes[0]?.textContent || "").trim();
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
      body.querySelector("#nc").onclick = async () => {
        try {
          await api("/api/auth/admin/users", { method: "POST", body: JSON.stringify({
            username: body.querySelector("#nu").value, display_name: body.querySelector("#nn").value,
            email: body.querySelector("#ne").value,
            password: body.querySelector("#np").value, role_name: body.querySelector("#nr").value }) });
          await render(); say("Usuario creado", true);
        } catch (e) { say(e.message, false); }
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
