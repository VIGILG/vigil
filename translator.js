"use strict";
(() => {
  const K = "vigil.uiLanguage";
  const D = {
    en: { "nav.console": "Observer console", "nav.news": "News & Community", "nav.psephology": "Forecasting & Psephology", "btn.sos": "Emergency SOS", "btn.submit": "Submit Report" },
    fr: { "nav.console": "Console observateur", "nav.news": "Actualités & Communauté", "nav.psephology": "Prévisions & Pséphologie", "btn.sos": "SOS Urgence", "btn.submit": "Envoyer le rapport" },
    ha: { "nav.console": "Dandalin Masu Sa Ido", "nav.news": "Labarai da Al'umma", "nav.psephology": "Hasashen Zabe", "btn.sos": "Kiran Gaggawa (SOS)", "btn.submit": "Aika Rahoto" },
    yo: { "nav.console": "Pẹpẹ Olùṣọ́ Ìbò", "nav.news": "Ìròyìn àti Àwùjọ", "nav.psephology": "Ìwádìí àti Àsọtẹ́lẹ̀ Ìbò", "btn.sos": "Ìpè Pàjáwìrì (SOS)", "btn.submit": "Fìròyìn Ránṣẹ́" },
    ig: { "nav.console": "Ebe Nlekọta Ntuli Aka", "nav.news": "Akụkọ na Obodo", "nav.psephology": "Amụma Ntuli Aka", "btn.sos": "Enyemaka Mberede (SOS)", "btn.submit": "Zipu Mkpesa" },
    pcm: { "nav.console": "Observer Control Room", "nav.news": "Tori & People Matter", "nav.psephology": "Election Forecast Lab", "btn.sos": "Emergency SOS Alert", "btn.submit": "Send Report" },
    mos: { "nav.console": "Gesg-n-bãngr zĩiga", "nav.news": "Kibay la Zãma", "nav.psephology": "Vote bãngr la gesgo", "btn.sos": "SOS Yãg-yãga", "btn.submit": "Tʋm kibare" },
    bm: { "nav.console": "Kɔlɔsili Kɛnɛ", "nav.news": "Kibaruyaw ni Jamakulu", "nav.psephology": "Kalata Jateminɛ", "btn.sos": "Gɛlɛya Dɛmɛ (SOS)", "btn.submit": "Kibaru Ci" },
    ff: { "nav.console": "Dudal Ƴeewtooɓe", "nav.news": "Kabaruuji e Renndo", "nav.psephology": "Hiisa Woote", "btn.sos": "Ballal Jaawngal (SOS)", "btn.submit": "Neldu Ciimtol" },
    sw: { "nav.console": "Kituo cha Waangalizi", "nav.news": "Habari na Jamii", "nav.psephology": "Utabiri wa Uchaguzi", "btn.sos": "Dharura (SOS)", "btn.submit": "Tuma Ripoti" },
    ar: { "nav.console": "وحدة مراقبة الانتخابات", "nav.news": "الأخبار والمجتمع", "nav.psephology": "دراسة الانتخابات والتوقعات", "btn.sos": "نداء طوارئ SOS", "btn.submit": "إرسال تقرير" },
    es: { "nav.console": "Consola de Observación", "nav.news": "Noticias y Comunidad", "nav.psephology": "Pronóstico y Psefología", "btn.sos": "Emergencia SOS", "btn.submit": "Enviar Informe" },
    pt: { "nav.console": "Painel do Observador", "nav.news": "Notícias e Comunidade", "nav.psephology": "Previsão e Psefologia", "btn.sos": "Emergência SOS", "btn.submit": "Enviar Relatório" },
    zh: { "nav.console": "观察员控制台", "nav.news": "新闻与全球社区", "nav.psephology": "选举预测与选举学", "btn.sos": "紧急求救 SOS", "btn.submit": "提交报告" },
    hi: { "nav.console": "पर्यवेक्षक कंसोल", "nav.news": "समाचार और समुदाय", "nav.psephology": "चुनाव पूर्वानुमान", "btn.sos": "आपातकालीन SOS", "btn.submit": "रिपोर्ट सबमिट करें" },
    ru: { "nav.console": "Панель наблюдателя", "nav.news": "Новости и сообщество", "nav.psephology": "Прогнозирование выборов", "btn.sos": "Экстренный SOS", "btn.submit": "Отправить отчет" },
    de: { "nav.console": "Beobachterkonsole", "nav.news": "Nachrichten & Gemeinschaft", "nav.psephology": "Wahlprognose", "btn.sos": "Notfall-SOS", "btn.submit": "Bericht senden" }
  };

  const COUNTRY_LANG_GROUPS = [
    ["International / Global", [["en", "English (International)"], ["fr", "Français (French)"], ["ar", "العربية (Arabic)"], ["es", "Español (Spanish)"], ["pt", "Português (Portuguese)"], ["zh", "中文 (Chinese)"], ["hi", "हिन्दी (Hindi)"], ["ru", "Русский (Russian)"], ["de", "Deutsch (German)"]]],
    ["Algeria / Egypt / Morocco / Sudan", [["ar", "العربية (Arabic)"], ["fr", "Français (French)"]]],
    ["Argentina / Chile / Colombia / Mexico / Spain", [["es", "Español (Spanish)"]]],
    ["Benin / Togo", [["fr", "Français (French)"], ["yo", "Yorùbá"], ["ee", "Eʋegbe (Ewe)"]]],
    ["Brazil / Mozambique / Angola / Portugal", [["pt", "Português (Portuguese)"]]],
    ["Burkina Faso", [["fr", "Français (French)"], ["mos", "Mooré"], ["bm", "Dioula / Jula"], ["ff", "Fulfulde"]]],
    ["Cameroon / Chad / Niger", [["fr", "Français (French)"], ["en", "English"], ["ha", "Hausa"], ["ff", "Fulfulde"], ["ar", "العربية (Arabic)"]]],
    ["China / Singapore / Taiwan", [["zh", "中文 (Mandarin Chinese)"], ["en", "English"]]],
    ["Côte d'Ivoire / Guinea / Mali / Senegal", [["fr", "Français (French)"], ["bm", "Dioula / Bambara"], ["ff", "Pulaar / Fulfulde"], ["wo", "Wolof"]]],
    ["DR Congo / Rwanda / Burundi", [["fr", "Français (French)"], ["sw", "Kiswahili"], ["rw", "Kinyarwanda"]]],
    ["Ethiopia / Eritrea", [["am", "አማርኛ (Amharic)"], ["om", "Afaan Oromoo"], ["ti", "ትግርኛ (Tigrinya)"], ["en", "English"]]],
    ["France / Belgium / Switzerland / Canada", [["fr", "Français (French)"], ["en", "English"], ["de", "Deutsch (German)"]]],
    ["Germany / Austria", [["de", "Deutsch (German)"], ["en", "English"]]],
    ["Ghana", [["en", "English"], ["ak", "Twi / Akan"], ["ee", "Ewe"], ["ha", "Hausa"]]],
    ["India / Nepal", [["hi", "हिन्दी (Hindi)"], ["en", "English"], ["bn", "বাংলা (Bengali)"], ["ta", "தமிழ் (Tamil)"], ["te", "తెలుగు (Telugu)"]]],
    ["Indonesia / Malaysia", [["id", "Bahasa Indonesia"], ["ms", "Bahasa Melayu"], ["en", "English"]]],
    ["Kenya / Tanzania / Uganda", [["sw", "Kiswahili (Swahili)"], ["en", "English"]]],
    ["Nigeria", [["en", "English"], ["ha", "Hausa"], ["yo", "Yorùbá"], ["ig", "Igbo"], ["pcm", "Nigerian Pidgin"], ["ff", "Fulfulde"]]],
    ["Pakistan / Bangladesh", [["ur", "اردو (Urdu)"], ["bn", "বাংলা (Bengali)"], ["en", "English"]]],
    ["Russia / Kazakhstan / Ukraine", [["ru", "Русский (Russian)"], ["uk", "Українська (Ukrainian)"]]],
    ["Saudi Arabia / UAE / Qatar / Iraq", [["ar", "العربية (Arabic)"], ["en", "English"]]],
    ["South Africa / Zimbabwe / Zambia", [["en", "English"], ["zu", "isiZulu"], ["xh", "isiXhosa"], ["af", "Afrikaans"], ["sn", "ChiShona"]]],
    ["United Kingdom / United States / Australia", [["en", "English"], ["es", "Español (Spanish)"]]]
  ];

  function triggerGoogleTranslate(langCode) {
    const combo = document.querySelector(".goog-te-combo");
    if (!combo) return;
    if (combo.value !== langCode) {
      combo.value = langCode;
      combo.dispatchEvent(new Event("change"));
    }
  }

  function applyLanguage(code) {
    const dict = D[code] || D.en;
    document.documentElement.lang = code;
    document.documentElement.dir = (code === "ar" || code === "ur") ? "rtl" : "ltr";
    document.querySelectorAll("[data-i18n]").forEach((el) => {
      const k = el.getAttribute("data-i18n");
      if (dict[k]) el.textContent = dict[k];
    });
    localStorage.setItem(K, code);
    triggerGoogleTranslate(code);
  }

  function mount() {
    if (document.getElementById("vigil-translator-bar")) return;
    const bar = document.createElement("aside");
    bar.id = "vigil-translator-bar";
    bar.className = "vigil-translator-bar";

    const groupsHtml = COUNTRY_LANG_GROUPS.map(([country, langs]) => {
      const opts = langs.map(([c, label]) => `<option value="${c}">${country} — ${label}</option>`).join("");
      return `<optgroup label="${country}">${opts}</optgroup>`;
    }).join("");

    bar.innerHTML = `
      <div class="vigil-translator-inner">
        <label for="vigil-country-lang"><strong>Country &amp; Local / International Language (A–Z):</strong></label>
        <select id="vigil-country-lang" class="vigil-translator-select">${groupsHtml}</select>
        <span>|</span>
        <div class="vigil-inline-gt-wrap">
          <span><strong>All 130+ World Languages:</strong></span>
          <div id="vigil_google_translate_element" class="vigil-gt-box"></div>
        </div>
      </div>
    `;
    document.body.insertBefore(bar, document.body.firstChild);

    const sel = document.getElementById("vigil-country-lang");
    const saved = localStorage.getItem(K) || "en";
    if ([...sel.options].some((o) => o.value === saved)) sel.value = saved;
    applyLanguage(sel.value);
    sel.addEventListener("change", () => applyLanguage(sel.value));

    window.googleTranslateElementInit = () => {
      if (window.google && window.google.translate) {
        new window.google.translate.TranslateElement({ pageLanguage: "en", autoDisplay: false }, "vigil_google_translate_element");
        setTimeout(() => triggerGoogleTranslate(sel.value), 800);
      }
    };
    const g = document.createElement("script");
    g.src = "https://google.com";
    g.async = true;
    document.head.appendChild(g);
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mount) : mount();
})();