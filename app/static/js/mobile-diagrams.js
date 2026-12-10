(() => {
  const qs = new URLSearchParams(location.search);
  const isEmbed = qs.get("embed") === "1";
  if (isEmbed) document.body.classList.add("sg-embed-mode");

  const isCompactViewport = () =>
    window.innerWidth <= 900 || window.matchMedia("(pointer: coarse)").matches;

  function fitNow() {
    if (typeof fitDiagramToViewport !== "function") return;
    if (typeof state !== "undefined" && Array.isArray(state.nodes) && !state.nodes.length) return;
    const pad = isCompactViewport() ? 22 : 52;
    requestAnimationFrame(() => {
      try { fitDiagramToViewport(pad); } catch (_) {}
    });
  }

  function init() {
    const stage = document.querySelector(".canvas-stage");
    if (!stage) return;

    // 1) Auto-encuadre al cargar cualquier diagrama en móvil o embed
    if (typeof window.loadDocumentObject === "function" && !window.__sgWrappedLoad) {
      const origLoad = window.loadDocumentObject;
      window.loadDocumentObject = function (...args) {
        const res = origLoad.apply(this, args);
        if (isCompactViewport() || isEmbed) {
          setTimeout(fitNow, 80);
        }
        return res;
      };
      window.__sgWrappedLoad = true;
    }

    // 2) Re-encuadre automático al rotar pantalla o redimensionar el lienzo
    let lastW = stage.clientWidth;
    let lastH = stage.clientHeight;
    let resizeTimer = null;

    const scheduleFit = (force = false) => {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => {
        const w = stage.clientWidth;
        const h = stage.clientHeight;
        const delta = Math.abs(w - lastW) + Math.abs(h - lastH);
        if (force || (delta > 60 && (isCompactViewport() || isEmbed))) {
          lastW = w;
          lastH = h;
          fitNow();
        }
      }, 180);
    };

    if (typeof ResizeObserver !== "undefined") {
      new ResizeObserver(() => scheduleFit(false)).observe(stage);
    }
    window.addEventListener("orientationchange", () => scheduleFit(true));

    // Ajuste inicial tras montar el lienzo
    if (isCompactViewport() || isEmbed) {
      setTimeout(fitNow, 250);
    }

    // 3) Pinch-to-zoom con dos dedos en pantallas táctiles
    let pinchDist = 0;

    const touchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

    stage.addEventListener("touchstart", (e) => {
      if (e.touches.length === 2) {
        pinchDist = touchDist(e.touches[0], e.touches[1]);
      }
    }, { passive: true });

    stage.addEventListener("touchmove", (e) => {
      if (e.touches.length !== 2 || !pinchDist) return;
      e.preventDefault();
      const t1 = e.touches[0], t2 = e.touches[1];
      const nextDist = touchDist(t1, t2);
      const diff = nextDist - pinchDist;
      if (Math.abs(diff) < 3) return;

      const midX = (t1.clientX + t2.clientX) / 2;
      const midY = (t1.clientY + t2.clientY) / 2;
      const target = stage.querySelector("svg") || stage;

      target.dispatchEvent(new WheelEvent("wheel", {
        deltaY: -diff * 2.2,
        clientX: midX,
        clientY: midY,
        bubbles: true,
        cancelable: true,
      }));
      pinchDist = nextDist;
    }, { passive: false });

    stage.addEventListener("touchend", (e) => {
      if (e.touches.length < 2) pinchDist = 0;
    }, { passive: true });

    // 4) Doble toque en fondo vacío para encuadrar el diagrama
    let lastTapTime = 0;
    stage.addEventListener("touchend", (e) => {
      if (e.changedTouches.length !== 1 || e.touches.length !== 0) return;
      const t = e.target;
      if (t && t.closest && t.closest(".node, .edge, button, input, textarea")) return;
      const now = Date.now();
      if (now - lastTapTime < 300) {
        fitNow();
        lastTapTime = 0;
      } else {
        lastTapTime = now;
      }
    }, { passive: true });

    // 5) Botón flotante rápido "Encuadrar" en móvil
    if (!isEmbed && !document.getElementById("sgMobileFitBtn")) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.id = "sgMobileFitBtn";
      btn.className = "sg-mobile-fit";
      btn.title = "Encuadrar diagrama en pantalla";
      btn.setAttribute("aria-label", "Encuadrar diagrama");
      btn.textContent = "⊞";
      btn.onclick = () => {
        fitNow();
        if (typeof showToast === "function") showToast("✓ Diagrama encuadrado");
      };
      document.body.appendChild(btn);
    }
  }

  if (document.readyState === "complete") init();
  else window.addEventListener("load", init);
})();
