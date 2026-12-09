"use strict";
(() => {
  const FEATURED_LANGS = [
    { code: "fr", label: "🇫🇷 Français (Burkina / Afrique)" },
    { code: "en", label: "🇬🇧 English (Global)" },
    { code: "ar", label: "🇸🇦 العربية (Arabic)" },
    { code: "es", label: "🇪🇸 Español (Spanish)" },
    { code: "pt", label: "🇵🇹 Português (Portuguese)" },
    { code: "ha", label: "🇳🇬 Hausa" },
    { code: "yo", label: "🇳🇬 Yorùbá" },
    { code: "ig", label: "🇳🇬 Igbo" },
    { code: "sw", label: "🌍 Kiswahili" },
    { code: "zh-CN", label: "🇨🇳 中文 (Chinese)" },
    { code: "hi", label: "🇮🇳 हिन्दी (Hindi)" },
    { code: "ru", label: "🇷🇺 Русский (Russian)" }
  ];

  function applyGoogleLanguage(langCode) {
    if (!langCode) return;
    localStorage.setItem("vigil_chosen_lang", langCode);
    localStorage.setItem("vigil_lang", langCode);
    const cookieVal = `/auto/${langCode}`;
    document.cookie = `googtrans=${cookieVal}; path=/`;
    document.cookie = `googtrans=${cookieVal}; domain=.${location.hostname}; path=/`;

    const combo = document.querySelector(".goog-te-combo");
    if (combo) {
      combo.value = langCode;
      combo.dispatchEvent(new Event("change"));
    } else {
      location.reload();
    }
  }

  window.googleTranslateElementInit = function () {
    if (window.google && google.translate) {
      new google.translate.TranslateElement(
        { pageLanguage: "en", autoDisplay: false },
        "vigil_google_translate_host"
      );
      const saved = localStorage.getItem("vigil_chosen_lang");
      if (saved && saved !== "en") {
        setTimeout(() => {
          const combo = document.querySelector(".goog-te-combo");
          if (combo && combo.value !== saved) {
            combo.value = saved;
            combo.dispatchEvent(new Event("change"));
          }
        }, 700);
      }
    }
  };

  function injectGoogleScript() {
    if (!document.getElementById("vigil_google_translate_host")) {
      const host = document.createElement("div");
      host.id = "vigil_google_translate_host";
      host.style.cssText = "position:fixed;bottom:12px;left:12px;z-index:9998;background:#0b1220;padding:6px 10px;border-radius:10px;border:1px solid #D5A752;";
      document.body.appendChild(host);
    }
    if (!document.getElementById("vigil-gt-script")) {
      const s = document.createElement("script");
      s.id = "vigil-gt-script";
      s.src = "https://translate.google." + "com/translate_a/element.js?cb=googleTranslateElementInit";
      s.async = true;
      document.body.appendChild(s);
    }
  }

  function showArrivalLanguageModal(forceOpen = false) {
    if (!forceOpen && localStorage.getItem("vigil_chosen_lang")) return;
    let modal = document.getElementById("vigil-arrival-lang-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "vigil-arrival-lang-modal";
      modal.style.cssText = "position:fixed;inset:0;background:rgba(11,18,32,0.86);z-index:10050;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }

    const buttonsHtml = FEATURED_LANGS.map(
      (l) => `<button type="button" data-pick-lang="${l.code}" style="padding:10px 12px;border-radius:10px;background:#1e293b;color:#ffffff;border:1px solid rgba(244,202,118,0.5);font-weight:700;font-size:13px;cursor:pointer;text-align:left;">${l.label}</button>`
    ).join("");

    modal.innerHTML = `
      <div class="notranslate" style="background:#0f172a;color:#ffffff;max-width:560px;width:100%;max-height:90vh;overflow-y:auto;border-radius:18px;padding:24px;border:2px solid #D5A752;box-shadow:0 24px 60px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
          <span style="background:#0f766e;color:#ffffff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;">🌐 VIGIL GLOBAL · 130+ LANGUAGES</span>
          <button type="button" id="vigil-skip-lang" style="background:#1e293b;color:#ffffff;border:1px solid #64748b;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">✕ Continue</button>
        </div>
        <h2 style="margin:0 0 6px;font-size:20px;color:#ffffff;">Choose Your Language / Choisissez votre langue</h2>
        <p style="margin:0 0 14px;font-size:14px;color:#f1f5f9;">Select your language to automatically translate the entire VIGIL Global platform:</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:8px;margin-bottom:14px;">
          ${buttonsHtml}
        </div>
        <p style="margin:0;font-size:12px;color:#F4CA76;">Need another world language? Use the <strong>Select Language</strong> menu in the bottom-left corner anytime for all 130+ languages.</p>
      </div>
    `;
    modal.style.display = "flex";

    modal.querySelectorAll("[data-pick-lang]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const code = btn.getAttribute("data-pick-lang");
        modal.style.display = "none";
        applyGoogleLanguage(code);
      });
    });
    document.getElementById("vigil-skip-lang").onclick = () => {
      localStorage.setItem("vigil_chosen_lang", "en");
      modal.style.display = "none";
    };
  }

  function addFloatingLangButton() {
    if (document.getElementById("vigil-open-lang-btn")) return;
    const btn = document.createElement("button");
    btn.id = "vigil-open-lang-btn";
    btn.className = "notranslate";
    btn.type = "button";
    btn.textContent = "🌐 Change Language (130+)";
    btn.style.cssText = "position:fixed;bottom:14px;right:14px;z-index:9999;padding:10px 14px;border-radius:999px;background:#0f766e;color:#ffffff;border:1.5px solid #F4CA76;font-weight:700;font-size:13px;cursor:pointer;box-shadow:0 8px 20px rgba(0,0,0,0.4);";
    btn.onclick = () => showArrivalLanguageModal(true);
    document.body.appendChild(btn);
  }

  document.addEventListener("DOMContentLoaded", () => {
    injectGoogleScript();
    addFloatingLangButton();
    setTimeout(() => showArrivalLanguageModal(false), 350);
  });
})();
