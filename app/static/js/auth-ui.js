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
      body.innerHTML = `<table><tr><th>Usuario</th><th>Rol</th><th>Activo</th><th></th></tr>
        ${users.map((u) => `<tr data-id="${u.id}"><td>${esc(u.username)}<br><small>${esc(u.display_name)}</small></td>
          <td><select class="role">${opts(u.role)}</select></td>
          <td><input type="checkbox" class="act" ${u.is_active ? "checked" : ""}></td>
          <td><button type="button" class="pw">Cambiar clave</button></td></tr>`).join("")}</table>
        <b>Nuevo usuario</b>
        <div class="sgx-row">
          <input id="nu" placeholder="usuario"><input id="nn" placeholder="nombre (opcional)">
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
        tr.querySelector(".pw").onclick = () => {
          const p = window.prompt("Nueva contraseña (mínimo 8 caracteres):");
          if (p) patch({ password: p }, "Contraseña cambiada (sus sesiones se cerraron)");
        };
      });
      body.querySelector("#nc").onclick = async () => {
        try {
          await api("/api/auth/admin/users", { method: "POST", body: JSON.stringify({
            username: body.querySelector("#nu").value, display_name: body.querySelector("#nn").value,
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

  document.addEventListener("DOMContentLoaded", initUserChip);
})();
