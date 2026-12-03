(() => {
  const ua = () => navigator.userAgent || "";
  const vendor = () => navigator.vendor || "";

  const isIOSFamily = () => {
    const s = ua();
    if (/iPhone|iPad|iPod/i.test(s)) return true;
    // iPadOS desktop UA reports as Macintosh
    return /Macintosh/i.test(s) && Number(navigator.maxTouchPoints || 0) > 1;
  };

  /**
   * Real Apple Safari only (iPhone / iPad / Mac).
   */
  const isSafariBrowser = () => {
    const s = ua();
    const v = vendor();

    if (
      /Android|CriOS|FxiOS|EdgiOS|OPiOS|Edg\/|OPR\/|OPT\/|Chromium|Chrome\/|CriOS|SamsungBrowser|UCBrowser|QQBrowser|MicroMessenger|FBAN|FBAV|Instagram|Line\/|Twitter|LinkedInApp|Snapchat|GSA\//i.test(
        s
      )
    ) {
      return false;
    }

    const appleVendor = /Apple/i.test(v);
    const hasSafariToken = /Safari/i.test(s);
    const hasVersionToken = /Version\/\d+/i.test(s);

    if (appleVendor && hasSafariToken && hasVersionToken) return true;
    if (appleVendor && hasSafariToken) return true;

    if (
      isIOSFamily() &&
      hasSafariToken &&
      hasVersionToken &&
      !/Chrome|CriOS|FxiOS|EdgiOS|OPiOS|Android/i.test(s)
    ) {
      return true;
    }

    return false;
  };

  const absoluteUrl = () =>
    location.protocol +
    "//" +
    location.host +
    location.pathname +
    location.search +
    location.hash;

  const safariSchemeUrl = () => {
    const proto = location.protocol === "http:" ? "http" : "https";
    const path =
      location.host + location.pathname + location.search + location.hash;
    return `x-safari-${proto}://${path}`;
  };

  const tryOpenSafari = () => {
    const url = absoluteUrl();

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).catch(() => {});
      }
    } catch {
      /* ignore */
    }

    // Hand-off only works on iOS / iPadOS in-app browsers.
    if (!isIOSFamily()) return;

    const scheme = safariSchemeUrl();
    try {
      const a = document.createElement("a");
      a.href = scheme;
      a.rel = "noopener";
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      a.remove();
    } catch {
      /* ignore */
    }

    setTimeout(() => {
      try {
        if (isSafariBrowser()) return;
        location.href = scheme;
      } catch {
        /* ignore */
      }
    }, 180);
  };

  const t = (key) => {
    if (window.ShouhaoI18n && typeof window.ShouhaoI18n.t === "function") {
      return window.ShouhaoI18n.t(key);
    }
    const pack = window.SHOUHAO_I18N?.strings;
    const lang = window.ShouhaoI18n?.getLang?.() || "en";
    return pack?.[lang]?.[key] || pack?.en?.[key] || key;
  };

  const applyText = (root) => {
    root.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (!key) return;
      el.textContent = t(key);
    });
  };

  const buildModal = () => {
    let root = document.getElementById("safari-gate");
    if (root) return root;

    root = document.createElement("div");
    root.id = "safari-gate";
    root.className = "safari-gate";
    root.setAttribute("role", "alertdialog");
    root.setAttribute("aria-modal", "true");
    root.setAttribute("aria-labelledby", "safari-gate-title");

    const bgSrc = new URL(
      "images/brand/gate-bg-antitheft.jpg",
      document.baseURI || location.href
    ).href;

    root.innerHTML = `
      <div class="safari-gate__phone">
        <div class="safari-gate__bg" aria-hidden="true">
          <img src="${bgSrc}" alt="" width="900" height="1600" decoding="async" fetchpriority="high" />
        </div>
        <div class="safari-gate__panel">
          <div class="safari-gate__mark" aria-hidden="true"></div>
          <h2 class="safari-gate__title" id="safari-gate-title" data-i18n="safari.title"></h2>
          <ul class="safari-gate__points">
            <li data-i18n="safari.point1"></li>
            <li data-i18n="safari.point3"></li>
          </ul>
          <button type="button" class="safari-gate__btn" id="safari-gate-btn" data-i18n="safari.btn"></button>
        </div>
      </div>
    `;
    document.body.appendChild(root);

    root.querySelector("#safari-gate-btn").addEventListener("click", (e) => {
      e.preventDefault();
      tryOpenSafari();
      // Offline HTML / localhost preview can continue; live HTTPS stays locked
      const preview =
        location.protocol === "file:" ||
        /^(localhost|127\.0\.0\.1)$/i.test(location.hostname || "");
      if (preview) hide();
    });

    root.addEventListener("click", (e) => {
      if (e.target === root) e.stopPropagation();
    });
    document.addEventListener(
      "keydown",
      (e) => {
        if (!root.hidden && (e.key === "Escape" || e.key === "Esc")) {
          e.preventDefault();
          e.stopPropagation();
        }
      },
      true
    );

    return root;
  };

  const show = () => {
    const root = buildModal();
    applyText(root);
    root.hidden = false;
    document.documentElement.classList.add("safari-gate-lock");
  };

  const hide = () => {
    const root = document.getElementById("safari-gate");
    if (root) root.hidden = true;
    document.documentElement.classList.remove("safari-gate-lock");
  };

  const boot = () => {
    // Real Safari only — everyone else stays locked on the gate
    if (isSafariBrowser()) {
      hide();
      return;
    }

    show();

    if (window.ShouhaoI18n?.ready) {
      window.ShouhaoI18n.ready.then(() => {
        const root = document.getElementById("safari-gate");
        if (root && !root.hidden) applyText(root);
      });
    }

    const refreshGateCopy = () => {
      const root = document.getElementById("safari-gate");
      if (root && !root.hidden) applyText(root);
    };
    window.addEventListener("shouhao:lang", refreshGateCopy);
    document.addEventListener("change", (e) => {
      if (e.target && e.target.matches?.("[data-lang-select]")) {
        setTimeout(refreshGateCopy, 0);
      }
    });
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
