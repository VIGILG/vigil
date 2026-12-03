"use strict";
(() => {
  const STORAGE_KEY = "vigil.lang";
  const RTL_LANGS = new Set(["ar", "he", "ur", "fa"]);

  const GROUPS = [
    ["International Languages", [
      ["en", "English"], ["fr", "Français (French)"], ["es", "Español (Spanish)"],
      ["ar", "العربية (Arabic)"], ["pt", "Português (Portuguese)"], ["zh-CN", "中文 (Chinese)"],
      ["hi", "हिन्दी (Hindi)"], ["ru", "Русский (Russian)"], ["de", "Deutsch (German)"],
      ["ja", "日本語 (Japanese)"], ["ko", "한국어 (Korean)"], ["it", "Italiano (Italian)"],
      ["tr", "Türkçe (Turkish)"], ["he", "עברית (Hebrew)"]
    ]],
    ["Burkina Faso / Mali / Niger / Côte d'Ivoire", [
      ["fr", "Français"], ["bm", "Bambara / Dioula"], ["ff", "Fulfulde / Pulaar"], ["ha", "Hausa"]
    ]],
    ["Nigeria / West Africa", [
      ["en", "English"], ["ha", "Hausa"], ["yo", "Yorùbá"], ["ig", "Igbo"],
      ["ak", "Twi / Akan (Ghana)"], ["ee", "Eʋegbe (Ghana / Togo)"], ["wo", "Wolof (Senegal)"]
    ]],
    ["East & Horn of Africa", [
      ["sw", "Kiswahili (Kenya / Tanzania / Uganda)"], ["am", "አማርኛ (Ethiopia)"],
      ["om", "Afaan Oromoo (Ethiopia)"], ["ti", "ትግርኛ (Eritrea)"], ["so", "Soomaali (Somalia)"],
      ["rw", "Kinyarwanda (Rwanda)"]
    ]],
    ["Southern & Central Africa", [
      ["zu", "isiZulu (South Africa)"], ["xh", "isiXhosa (South Africa)"],
      ["af", "Afrikaans (South Africa)"], ["sn", "ChiShona (Zimbabwe)"], ["ln", "Lingála (DR Congo)"]
    ]],
    ["Asia, Middle East & Europe", [
      ["id", "Bahasa Indonesia"], ["ms", "Bahasa Melayu"], ["bn", "বাংলা (Bangladesh / India)"],
      ["ur", "اردو (Pakistan)"], ["ta", "தமிழ் (Tamil)"], ["te", "తెలుగు (Telugu)"],
      ["vi", "Tiếng Việt (Vietnam)"], ["th", "ไทย (Thai)"], ["fa", "فارسی (Iran)"],
      ["uk", "Українська (Ukraine)"], ["pl", "Polski (Poland)"], ["nl", "Nederlands (Netherlands)"]
    ]]
  ];

  const ALL_ITEMS = GROUPS.flatMap(([g, items]) => items.map(([code, label]) => ({ group: g, code, label })));

  function detectInitialLang() {
    const pathMatch = location.pathname.match(/^\/([a-z]{2}(?:-[A-Z]{2})?)(?:\/|$)/);
    if (pathMatch && ALL_ITEMS.some((i) => i.code === pathMatch[1])) return pathMatch[1];
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && ALL_ITEMS.some((i) => i.code === saved)) return saved;
    return "en";
  }

  function setGoogTransCookie(code) {
    const val = code === "en" ? "" : `/en/${code}`;
    document.cookie = `googtrans=${val}; path=/`;
    if (location.hostname.includes(".")) {
      document.cookie = `googtrans=${val}; domain=.${location.hostname}; path=/`;
    }
  }

  function syncCleanUrl(code) {
    try {
      const shortCode = code.split("-")[0];
      const stripped = location.pathname.replace(/^\/[a-z]{2}(?:-[A-Z]{2})?(?=\/|$)/, "") || "/";
      const nextPath = shortCode === "en" ? stripped : `/${shortCode}${stripped === "/" ? "/" : stripped}`;
      if (nextPath !== location.pathname) history.replaceState(null, "", nextPath + location.search + location.hash);
    } catch (_) {}
  }

  function applyFullPageLanguage(code, reloadIfReset = false) {
    const item = ALL_ITEMS.find((i) => i.code === code) || ALL_ITEMS[0];
    localStorage.setItem(STORAGE_KEY, item.code);
    document.documentElement.lang = item.code;
    document.documentElement.dir = RTL_LANGS.has(item.code) ? "rtl" : "ltr";
    setGoogTransCookie(item.code);
    syncCleanUrl(item.code);

    const labelEl = document.getElementById("vigil-lang-current");
    if (labelEl) labelEl.textContent = item.label.split(" (")[0];

    const combo = document.querySelector(".goog-te-combo");
    if (combo) {
      if (item.code === "en" && reloadIfReset) {
        location.reload();
        return;
      }
      combo.value = item.code;
      combo.dispatchEvent(new Event("change"));
    } else if (item.code !== "en" && reloadIfReset) {
      location.reload();
    }
  }

  function mountHeaderSwitcher() {
    if (document.getElementById("vigil-lang-switcher")) return;

    const gtHidden = document.createElement("div");
    gtHidden.id = "vigil_gt_hidden";
    gtHidden.innerHTML = `<div id="google_translate_element"></div>`;
    document.body.appendChild(gtHidden);

    const wrap = document.createElement("div");
    wrap.id = "vigil-lang-switcher";
    wrap.className = "vigil-lang-switcher notranslate";
    wrap.setAttribute("translate", "no");

    const current = detectInitialLang();
    const initialItem = ALL_ITEMS.find((i) => i.code === current) || ALL_ITEMS[0];

    wrap.innerHTML = `
      <button type="button" class="vigil-lang-btn" id="vigil-lang-btn" aria-haspopup="listbox" aria-expanded="false" title="Select Language">
        <span aria-hidden="true">🌐</span>
        <span id="vigil-lang-current">${initialItem.label.split(" (")[0]}</span>
        <span aria-hidden="true">▾</span>
      </button>
      <div class="vigil-lang-menu" id="vigil-lang-menu" role="listbox" hidden>
        <input type="search" class="vigil-lang-search" id="vigil-lang-search" placeholder="Search country or language...">
        <div id="vigil-lang-list"></div>
      </div>
    `;

    const headerTarget =
      document.querySelector(".header-links") ||
      document.querySelector(".topbar-actions") ||
      document.querySelector("header nav") ||
      document.querySelector("header");

    if (headerTarget) {
      headerTarget.appendChild(wrap);
    } else {
      wrap.style.cssText = "position:fixed;top:12px;right:14px;z-index:9999;";
      document.body.appendChild(wrap);
    }

    const btn = document.getElementById("vigil-lang-btn");
    const menu = document.getElementById("vigil-lang-menu");
    const search = document.getElementById("vigil-lang-search");
    const list = document.getElementById("vigil-lang-list");

    function renderList(filter = "") {
      const q = filter.trim().toLowerCase();
      list.innerHTML = GROUPS.map(([g, items]) => {
        const filtered = items.filter(([c, l]) => !q || g.toLowerCase().includes(q) || l.toLowerCase().includes(q) || c.toLowerCase().includes(q));
        if (!filtered.length) return "";
        const btns = filtered.map(([c, l]) =>
          `<button type="button" class="vigil-lang-opt" role="option" data-code="${c}" aria-selected="${c === localStorage.getItem(STORAGE_KEY)}">${l}</button>`
        ).join("");
        return `<div class="vigil-lang-group">${g}</div>${btns}`;
      }).join("");
    }

    renderList();

    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const open = menu.hasAttribute("hidden");
      if (open) {
        menu.removeAttribute("hidden");
        btn.setAttribute("aria-expanded", "true");
        search.focus();
      } else {
        menu.setAttribute("hidden", "");
        btn.setAttribute("aria-expanded", "false");
      }
    });

    search.addEventListener("input", () => renderList(search.value));
    search.addEventListener("click", (e) => e.stopPropagation());

    list.addEventListener("click", (e) => {
      const opt = e.target.closest(".vigil-lang-opt");
      if (!opt) return;
      menu.setAttribute("hidden", "");
      btn.setAttribute("aria-expanded", "false");
      applyFullPageLanguage(opt.dataset.code, true);
    });

    document.addEventListener("click", () => {
      menu.setAttribute("hidden", "");
      btn.setAttribute("aria-expanded", "false");
    });

    setGoogTransCookie(current);
    document.documentElement.lang = current;
    document.documentElement.dir = RTL_LANGS.has(current) ? "rtl" : "ltr";
    syncCleanUrl(current);

    window.googleTranslateElementInit = () => {
      if (window.google && window.google.translate) {
        new window.google.translate.TranslateElement({ pageLanguage: "en", autoDisplay: false }, "google_translate_element");
        if (current !== "en") setTimeout(() => applyFullPageLanguage(current, false), 600);
      }
    };
    const s = document.createElement("script");
    s.src = "https://google.com";
    s.async = true;
    document.head.appendChild(s);
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mountHeaderSwitcher) : mountHeaderSwitcher();
})();