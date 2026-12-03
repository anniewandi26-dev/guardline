(() => {
  // Default: IP → language. Manual dropdown choice persists across pages until reset to Auto.
  const STORE_MODE = "guardline_lang_mode"; // auto | manual
  const STORE_LANG = "guardline_lang";
  const store = window.localStorage;
  const bundle = window.SHOUHAO_I18N;
  if (!bundle || !bundle.strings) return;

  const languages = bundle.languages || [];
  const countryToLang = bundle.countryToLang || {};
  const strings = bundle.strings;
  const DEFAULT_LANG = bundle.defaultLang || "en";
  const codeSet = new Set(languages.map((l) => l.code));

  // Migrate / clear legacy keys that used to force sticky wrong languages.
  try {
    window.sessionStorage.removeItem("shouhao_lang_mode");
    window.sessionStorage.removeItem("shouhao_lang");
    window.localStorage.removeItem("shouhao_lang_mode");
    window.localStorage.removeItem("shouhao_lang");
  } catch (_) {
    /* ignore */
  }

  const isValid = (code) => codeSet.has(code);

  const getMeta = (code) =>
    languages.find((l) => l.code === code) || languages[0] || { code: DEFAULT_LANG, dir: "ltr" };

  const t = (key, vars = {}, lang = currentLang) => {
    const table = strings[lang] || strings[DEFAULT_LANG] || {};
    const fallback = strings[DEFAULT_LANG] || {};
    let text = table[key] ?? fallback[key] ?? key;
    Object.entries(vars).forEach(([k, v]) => {
      text = String(text).split(`{${k}}`).join(String(v));
    });
    return text;
  };

  let currentLang = DEFAULT_LANG;
  let currentMode = "auto";
  let readyResolve;
  const ready = new Promise((resolve) => {
    readyResolve = resolve;
  });

  const looksChinese = (value) => /[\u4e00-\u9fff]/.test(String(value ?? ""));

  const readPackPath = (pack, path) => {
    if (!pack || !path) return null;
    return path.split(".").reduce((acc, key) => {
      if (acc == null) return null;
      return acc[key];
    }, pack);
  };

  const contentAt = (lang, path) => {
    // Prefer tiny news meta overlay for date/region/source (always localized).
    if (path && path.startsWith("news.") && window.SHOUHAO_NEWS_META) {
      const parts = path.split(".");
      // news.{slug}.{field}
      if (parts.length === 3) {
        const [, slug, field] = parts;
        const meta =
          window.SHOUHAO_NEWS_META[lang]?.[slug] ||
          window.SHOUHAO_NEWS_META.en?.[slug];
        if (meta && meta[field] != null) return meta[field];
      }
    }
    const primary = window.SHOUHAO_CONTENT?.[lang];
    const english = window.SHOUHAO_CONTENT?.en;
    // Never fall back to zh-CN for non-Chinese UI — that caused Malay/Chinese mixups.
    const chinese = lang.startsWith("zh")
      ? window.SHOUHAO_CONTENT?.["zh-CN"]
      : null;
    let value = readPackPath(primary, path);
    if (value == null) value = readPackPath(english, path);
    if (value == null) value = readPackPath(chinese, path);
    // Safety: if a non-Chinese language pack still has Chinese leftovers, use English.
    if (
      value != null &&
      !String(lang).startsWith("zh") &&
      looksChinese(value)
    ) {
      const enVal = readPackPath(english, path);
      if (enVal != null && !looksChinese(enVal)) return enVal;
    }
    return value;
  };

  const contentPackLoads = new Map();

  const packUrl = (code) => {
    const v =
      document.querySelector('meta[name="guardline-asset-v"]')?.content || "1";
    const url = new URL(
      `content/packs/${encodeURIComponent(code)}.json`,
      document.baseURI || location.href
    );
    url.searchParams.set("v", v);
    return url.href;
  };

  const loadContentPack = (code) => {
    if (!code) return Promise.resolve();
    window.SHOUHAO_CONTENT = window.SHOUHAO_CONTENT || {};
    if (window.SHOUHAO_CONTENT[code]) return Promise.resolve();
    if (contentPackLoads.has(code)) return contentPackLoads.get(code);
    const job = fetch(packUrl(code), { cache: "force-cache" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) window.SHOUHAO_CONTENT[code] = data;
      })
      .catch(() => {
        /* keep English HTML fallback */
      })
      .finally(() => {
        contentPackLoads.delete(code);
      });
    contentPackLoads.set(code, job);
    return job;
  };

  const ensureContentPacks = async (lang) => {
    const need = new Set(["en"]);
    if (lang) need.add(lang);
    if (String(lang || "").startsWith("zh")) need.add("zh-CN");
    await Promise.all([...need].map((code) => loadContentPack(code)));
  };

  const applyContent = (lang) => {
    if (!window.SHOUHAO_CONTENT) return;

    document.querySelectorAll("[data-content]").forEach((el) => {
      const path = el.getAttribute("data-content");
      const value = contentAt(lang, path);
      if (value == null) return;
      const attr = el.getAttribute("data-content-attr");
      if (attr) {
        el.setAttribute(attr, String(value));
        return;
      }
      if (el.hasAttribute("data-content-html")) {
        // Keep copy only — strip outbound http(s) anchors from article/news HTML.
        el.innerHTML = String(value).replace(
          /<a\b[^>]*href\s*=\s*["']https?:\/\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi,
          "$1"
        );
      } else {
        el.textContent = String(value);
      }
    });

    document.querySelectorAll("[data-content-list]").forEach((list) => {
      const path = list.getAttribute("data-content-list");
      const items = contentAt(lang, path);
      if (!Array.isArray(items)) return;
      const nodes = [...list.children];
      nodes.forEach((li, i) => {
        if (items[i] != null) li.textContent = String(items[i]);
      });
    });

    document.querySelectorAll("[data-content-link-label]").forEach((a) => {
      const path = a.getAttribute("data-content-link-label");
      const value = contentAt(lang, path);
      if (value != null) a.textContent = String(value);
    });
  };

  const applyDom = (lang) => {
    const meta = getMeta(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = meta.dir || "ltr";

    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.getAttribute("data-i18n");
      if (!key) return;
      const vars = {};
      [...el.attributes].forEach((attr) => {
        if (attr.name.startsWith("data-i18n-var-")) {
          vars[attr.name.slice("data-i18n-var-".length)] = attr.value;
        }
      });
      const value = t(key, vars, lang);
      const attr = el.getAttribute("data-i18n-attr");
      if (attr) {
        el.setAttribute(attr, value);
      } else {
        el.textContent = value;
      }
    });

    document.querySelectorAll("[data-i18n-html]").forEach((el) => {
      const key = el.getAttribute("data-i18n-html");
      if (!key) return;
      el.innerHTML = t(key, {}, lang);
    });

    document.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.getAttribute("data-i18n-title");
      if (key) el.setAttribute("title", t(key, {}, lang));
    });

    applyContent(lang);

    const titleEl = document.querySelector("title[data-i18n]");
    if (titleEl) {
      document.title = t(titleEl.getAttribute("data-i18n"), {}, lang);
    } else {
      const pageTitleKey = document.body?.getAttribute("data-i18n-page-title");
      if (pageTitleKey) document.title = t(pageTitleKey, {}, lang);
      const contentTitle = document.querySelector("[data-page-title-content]");
      if (contentTitle) {
        const path = contentTitle.getAttribute("data-page-title-content");
        const value = contentAt(lang, path);
        if (value) document.title = `${value} · GuardLine`;
      }
    }

    const desc = document.querySelector('meta[name="description"][data-i18n]');
    if (desc) {
      desc.setAttribute("content", t(desc.getAttribute("data-i18n"), {}, lang));
    }
    const contentDesc = document.querySelector('meta[name="description"][data-content]');
    if (contentDesc) {
      const value = contentAt(lang, contentDesc.getAttribute("data-content"));
      if (value) contentDesc.setAttribute("content", String(value));
    }

    document.querySelectorAll("[data-lang-select]").forEach((sel) => {
      if (sel.tagName === "SELECT") {
        sel.value = lang;
        sel.setAttribute("aria-label", t("lang.label", {}, lang));
      }
    });

    document.querySelectorAll("[data-lang-current]").forEach((el) => {
      el.textContent = meta.native;
    });

    // Keep custom float switcher label in sync
    try {
      syncSwitcherLabel();
    } catch (_) {
      /* switcher may not exist yet during first boot */
    }

    window.dispatchEvent(
      new CustomEvent("shouhao:lang", { detail: { lang, mode: currentMode, t } })
    );
  };

  const setLang = (lang, mode) => {
    if (!isValid(lang)) lang = DEFAULT_LANG;
    const requested = lang;
    currentLang = lang;
    currentMode = mode === "manual" ? "manual" : "auto";
    try {
      if (currentMode === "manual") {
        store.setItem(STORE_MODE, "manual");
        store.setItem(STORE_LANG, currentLang);
      } else {
        store.setItem(STORE_MODE, "auto");
        store.removeItem(STORE_LANG);
      }
    } catch (_) {
      /* ignore */
    }
    // Paint UI strings immediately, then refresh article/news/tools after packs load.
    applyDom(currentLang);
    syncSwitcherLabel();
    ensureContentPacks(requested).then(() => {
      if (currentLang !== requested) return;
      applyDom(currentLang);
      syncSwitcherLabel();
    });
  };

  const readSavedManual = () => {
    try {
      if (store.getItem(STORE_MODE) !== "manual") return null;
      const saved = store.getItem(STORE_LANG);
      return isValid(saved) ? saved : null;
    } catch (_) {
      return null;
    }
  };

  const detectCountry = async () => {
    const controllers = [];
    const fetchJson = async (url, pick) => {
      const ctrl = new AbortController();
      controllers.push(ctrl);
      const timer = setTimeout(() => ctrl.abort(), 4500);
      try {
        const res = await fetch(url, { signal: ctrl.signal, cache: "no-store" });
        if (!res.ok) throw new Error("bad status");
        const data = await res.json();
        const code = pick(data);
        if (code && typeof code === "string") return code.toUpperCase();
        throw new Error("no country");
      } finally {
        clearTimeout(timer);
      }
    };

    const attempts = [
      () =>
        fetchJson("https://api.ip.sb/geoip", (d) => d.country_code || d.countryCode),
      () =>
        fetchJson("https://ipwho.is/", (d) => (d.success === false ? null : d.country_code)),
      () =>
        fetchJson("https://ipapi.co/json/", (d) => d.country_code || d.country),
      () =>
        fetchJson("https://get.geojs.io/v1/ip/country.json", (d) => d.country || d.country_code),
    ];

    for (const attempt of attempts) {
      try {
        const code = await attempt();
        if (code) {
          controllers.forEach((c) => c.abort());
          return code;
        }
      } catch (_) {
        /* try next */
      }
    }
    return null;
  };

  const langFromCountry = (country) => {
    if (!country) return DEFAULT_LANG;
    const mapped = countryToLang[country.toUpperCase()];
    return isValid(mapped) ? mapped : DEFAULT_LANG;
  };

  const resolveInitial = async () => {
    // Manual choice wins across the whole site until user picks Auto again.
    const savedManual = readSavedManual();
    if (savedManual) {
      setLang(savedManual, "manual");
      return;
    }

    document.documentElement.classList.add("i18n-detecting");
    const country = await detectCountry();
    document.documentElement.classList.remove("i18n-detecting");

    // User may have switched manually while geo lookup was in flight.
    if (currentMode === "manual" || readSavedManual()) return;

    const lang = langFromCountry(country);
    setLang(lang, "auto");
  };

  const QUICK_LANGS = ["zh-CN", "en", "ms", "zh-TW"];

  const syncSwitcherLabel = () => {
    const select = document.querySelector("[data-lang-select]");
    if (select) {
      // Show the active language in the header (not the word "Auto").
      // Auto remains available as the first dropdown option.
      const want = currentMode === "manual" ? currentLang : currentLang;
      if ([...select.options].some((o) => o.value === want)) {
        select.value = want;
      }
      const autoOpt = select.querySelector('option[value="__auto__"]');
      if (autoOpt) autoOpt.textContent = t("lang.auto", {}, currentLang);
    }
    const label = document.querySelector("[data-lang-label]");
    if (label) label.textContent = t("lang.label", {}, currentLang);
    document.querySelectorAll("[data-lang-quick]").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-lang-quick") === currentLang);
    });
  };

  const buildSwitcher = () => {
    // Drop leftover float / sheet UIs
    document
      .querySelectorAll(
        ".lang-switcher--float, .lang-switcher__sheet, [data-lang-menu], [data-lang-btn], [data-lang-quick-bar], .lang-quick, .lang-switcher--dock"
      )
      .forEach((el) => el.remove());

    // Enter splash keeps logo-first; language still follows IP / saved manual.
    if (document.body?.classList.contains("enter-body")) {
      document
        .querySelectorAll("[data-lang-switcher], .lang-switcher--header")
        .forEach((el) => el.remove());
      return null;
    }

    let wrap = document.querySelector("[data-lang-switcher]");
    if (wrap) {
      syncSwitcherLabel();
      return wrap;
    }

    const headerInner = document.querySelector(".site-header__inner");
    if (!headerInner) return null;

    wrap = document.createElement("div");
    wrap.className = "lang-switcher lang-switcher--header";
    wrap.setAttribute("data-lang-switcher", "");

    const label = document.createElement("label");
    label.className = "lang-switcher__label";
    label.setAttribute("for", "guardline-lang-select");
    label.setAttribute("data-lang-label", "");
    label.textContent = t("lang.label", {}, currentLang);

    const select = document.createElement("select");
    select.id = "guardline-lang-select";
    select.className = "lang-switcher__select";
    select.setAttribute("data-lang-select", "");
    select.setAttribute("aria-label", t("lang.label", {}, currentLang));

    const autoOpt = document.createElement("option");
    autoOpt.value = "__auto__";
    autoOpt.textContent = t("lang.auto", {}, currentLang);
    select.appendChild(autoOpt);

    languages.forEach((lang) => {
      const opt = document.createElement("option");
      opt.value = lang.code;
      opt.textContent = lang.native;
      select.appendChild(opt);
    });

    select.addEventListener("change", async () => {
      if (select.value === "__auto__") {
        try {
          store.setItem(STORE_MODE, "auto");
          store.removeItem(STORE_LANG);
        } catch (_) {
          /* ignore */
        }
        currentMode = "auto";
        document.documentElement.classList.add("i18n-detecting");
        const country = await detectCountry();
        document.documentElement.classList.remove("i18n-detecting");
        setLang(langFromCountry(country), "auto");
      } else {
        setLang(select.value, "manual");
      }
      syncSwitcherLabel();
    });

    wrap.appendChild(label);
    wrap.appendChild(select);

    // Place between brand and hamburger — the marked header slot.
    const toggle = headerInner.querySelector("[data-nav-toggle]");
    if (toggle) headerInner.insertBefore(wrap, toggle);
    else headerInner.appendChild(wrap);

    syncSwitcherLabel();
    return wrap;
  };

  const remountSwitcher = () => {
    document
      .querySelectorAll(
        "[data-lang-switcher],.lang-switcher__sheet,[data-lang-btn],[data-lang-menu]"
      )
      .forEach((el) => el.remove());
    buildSwitcher();
    syncSwitcherLabel();
  };

  window.ShouhaoI18n = {
    t: (key, vars) => t(key, vars, currentLang),
    getLang: () => currentLang,
    getMode: () => currentMode,
    setLang,
    ready,
    applyDom: () => applyDom(currentLang),
    remountSwitcher,
  };

  const boot = async () => {
    const savedManual = readSavedManual();
    // Paint saved manual language immediately, otherwise English then IP.
    setLang(savedManual || DEFAULT_LANG, savedManual ? "manual" : "auto");
    buildSwitcher();
    await resolveInitial();
    applyDom(currentLang);
    readyResolve({ lang: currentLang, mode: currentMode });
  };

  // Lightweight news meta may finish after first paint.
  const refreshWhenMetaReady = () => {
    if (window.SHOUHAO_NEWS_META) applyDom(currentLang);
  };
  window.addEventListener("load", refreshWhenMetaReady);
  document.addEventListener("DOMContentLoaded", () => {
    document
      .querySelectorAll('script[src*="news-meta"]')
      .forEach((s) => s.addEventListener("load", refreshWhenMetaReady));
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
