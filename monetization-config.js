"use strict";
window.VIGIL_MONETIZATION = {
  chariowSupportUrl: "https://vrwvjqmf." + "mychariow.store" + "/prd_m99m7ct6",
  selarSupportUrl: "",
  usdtTrc20Address: "TBesF3JHXDyVdEP94pNM488CfpbiKjZLRM",
  adScriptSrc: "https://bauval.org" + "/21/d51331583bb06c93a71f5b91cee723b6",
  adContainerId: "container-d51331583bb06c93a71f5b91cee723b6"
};

const VIGIL_SUPPORT_I18N = {
  fr: {
    badge: "SOUTENIR VIGIL GLOBAL",
    close: "✕ Fermer",
    title: "Soutenez la sécurité civique, l'éducation et l'unité mondiale",
    intro: "Chaque contribution soutient nos serveurs 24h/24, la traduction multilingue et nos outils de sécurité communautaire. Votre paiement est protégé sous le nom <strong>VIGIL Global</strong>.",
    opt1Title: "Option 1 : Burkina Faso (Orange Money / Moov) & Cartes Internationales (Chariow)",
    opt1Desc: "Contribuez en FCFA (Orange Money / Moov Money), USD, EUR ou Visa/Mastercard avec téléchargement immédiat de la Charte du Soutien.",
    opt1Btn: "Contribuer via le Portail VIGIL Global →",
    opt2Title: "Option 2 : Soutien Global en Dollar Numérique (USDT — Réseau TRC20)",
    opt2Copy: "Copier l'adresse USDT (TRC20)",
    copied: "Copié !",
    opt3Title: "Option 3 : Virement Bancaire Local Nigeria & USSD (Selar)",
    opt3Soon: "Portail local Nigeria (Selar) bientôt actif — les cartes nigérianes et internationales peuvent utiliser l'Option 1 aujourd'hui.",
    opt3Btn: "Soutenir via Virement Bancaire / USSD (Selar)"
  },
  en: {
    badge: "SUPPORT VIGIL GLOBAL",
    close: "✕ Close",
    title: "Stand With Civic Safety, Education & World Unity",
    intro: "Every contribution sustains our 24/7 servers, multilingual translation, and community safety tools. Your checkout is privacy-protected under <strong>VIGIL Global</strong>.",
    opt1Title: "Option 1: Burkina Faso (Orange Money) & Global Cards (Chariow)",
    opt1Desc: "Contribute in FCFA (Orange Money / Moov Money), USD, EUR, or Visa/Mastercard with instant supporter charter download.",
    opt1Btn: "Contribute via VIGIL Global Portal →",
    opt2Title: "Option 2: Global Digital Dollar Support (USDT — TRC20 Network)",
    opt2Copy: "Copy USDT (TRC20) Address",
    copied: "Copied!",
    opt3Title: "Option 3: Nigeria Local Bank Transfer & USSD (Selar)",
    opt3Soon: "Nigeria local transfer portal (Selar) activating soon — Nigerian & global cards can also use Option 1 above today.",
    opt3Btn: "Support via Nigeria Bank Transfer / USSD (Selar)"
  },
  es: {
    badge: "APOYAR A VIGIL GLOBAL",
    close: "✕ Cerrar",
    title: "Apoye la Seguridad Cívica, la Educación y la Unidad Mundial",
    intro: "Cada contribución mantiene nuestros servidores 24/7, la traducción multilingüe y las herramientas de seguridad comunitaria bajo <strong>VIGIL Global</strong>.",
    opt1Title: "Opción 1: Tarjetas Internacionales y África Occidental (Chariow)",
    opt1Desc: "Contribuya en USD, EUR, FCFA o Visa/Mastercard con descarga inmediata de la Carta de Apoyo.",
    opt1Btn: "Contribuir en el Portal VIGIL Global →",
    opt2Title: "Opción 2: Apoyo Global en Dólar Digital (USDT — Red TRC20)",
    opt2Copy: "Copiar dirección USDT (TRC20)",
    copied: "¡Copiado!",
    opt3Title: "Opción 3: Transferencia Local Nigeria (Selar)",
    opt3Soon: "Portal local de Nigeria (Selar) disponible pronto — puede usar la Opción 1 hoy.",
    opt3Btn: "Apoyar vía Selar"
  },
  ar: {
    badge: "ادعم VIGIL GLOBAL",
    close: "✕ إغلاق",
    title: "ساند السلامة المدنية والتعليم والوحدة العالمية",
    intro: "كل مساهمة تدعم خوادمنا على مدار الساعة والترجمة متعددة اللغات وأدوات السلامة المجتمعية تحت اسم <strong>VIGIL Global</strong>.",
    opt1Title: "الخيار 1: البطاقات الدولية وغرب أفريقيا (Chariow)",
    opt1Desc: "ساهم بالدولار أو اليورو أو الفرنك الأفريقي أو بطاقة فيزا/ماستركارد مع تنزيل فوري لميثاق الداعمين.",
    opt1Btn: "المساهمة عبر بوابة VIGIL Global ←",
    opt2Title: "الخيار 2: الدعم العالمي بالدولار الرقمي (USDT — شبكة TRC20)",
    opt2Copy: "نسخ عنوان USDT (TRC20)",
    copied: "تم النسخ!",
    opt3Title: "الخيار 3: التحويل البنكي المحلي في نيجيريا (Selar)",
    opt3Soon: "بوابة نيجيريا المحلية ستتفعل قريباً — يمكنك استخدام الخيار 1 اليوم.",
    opt3Btn: "الدعم عبر Selar"
  }
};

function detectPreferredLang() {
  const saved = (localStorage.getItem("vigil_lang") || document.documentElement.lang || navigator.language || "fr").toLowerCase();
  const code = saved.split("-")[0];
  return VIGIL_SUPPORT_I18N[code] ? code : "fr";
}

document.addEventListener("DOMContentLoaded", () => {
  const cfg = window.VIGIL_MONETIZATION || {};

  function openSupportModal(forcedLang) {
    const lang = forcedLang || detectPreferredLang();
    const t = VIGIL_SUPPORT_I18N[lang] || VIGIL_SUPPORT_I18N.fr;
    let modal = document.getElementById("vigil-support-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "vigil-support-modal";
      modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.72);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }

    const nigeriaBlock = cfg.selarSupportUrl
      ? `<a href="${cfg.selarSupportUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 16px;background:#1e293b;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">${t.opt3Btn}</a>`
      : `<span style="font-size:13px;color:#64748b;">${t.opt3Soon}</span>`;

    modal.innerHTML = `
      <div dir="${lang === "ar" ? "rtl" : "ltr"}" style="background:#ffffff;color:#0f172a;max-width:560px;width:100%;max-height:90vh;overflow-y:auto;border-radius:16px;padding:24px;box-shadow:0 24px 48px rgba(0,0,0,.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;">${t.badge}</span>
          <div style="display:flex;align-items:center;gap:8px;">
            <select id="vigil-support-lang" aria-label="Language" style="padding:5px 8px;border-radius:8px;border:1px solid #cbd5e1;font-size:12px;font-weight:600;background:#f8fafc;">
              <option value="fr" ${lang === "fr" ? "selected" : ""}>🇫🇷 Français (Burkina / Afrique)</option>
              <option value="en" ${lang === "en" ? "selected" : ""}>🇬🇧 English (Global)</option>
              <option value="es" ${lang === "es" ? "selected" : ""}>🇪🇸 Español</option>
              <option value="ar" ${lang === "ar" ? "selected" : ""}>🇸🇦 العربية</option>
            </select>
            <button type="button" id="vigil-close-support" style="background:#f1f5f9;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">${t.close}</button>
          </div>
        </div>
        <h3 style="margin:0 0 8px;font-size:20px;">${t.title}</h3>
        <p style="margin:0 0 14px;font-size:14px;color:#475569;">${t.intro}</p>

        <div style="display:grid;gap:12px;">
          <div style="padding:14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;">
            <strong style="color:#065f46;">${t.opt1Title}</strong>
            <p style="margin:6px 0 10px;font-size:13px;color:#334155;">${t.opt1Desc}</p>
            <a href="${cfg.chariowSupportUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">${t.opt1Btn}</a>
          </div>

          <div style="padding:14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
            <strong>${t.opt2Title}</strong>
            <p style="margin:6px 0 8px;font-size:12px;word-break:break-all;font-family:monospace;background:#fff;padding:8px;border-radius:6px;border:1px solid #e2e8f0;">${cfg.usdtTrc20Address}</p>
            <button type="button" class="vigil-copy-btn" data-copy="${cfg.usdtTrc20Address}" style="padding:6px 12px;background:#1e293b;color:#fff;border:0;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">${t.opt2Copy}</button>
          </div>

          <div style="padding:14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
            <strong>${t.opt3Title}</strong>
            <div style="margin-top:8px;">${nigeriaBlock}</div>
          </div>
        </div>
      </div>
    `;
    modal.style.display = "flex";
    document.getElementById("vigil-support-lang").onchange = (e) => {
      localStorage.setItem("vigil_lang", e.target.value);
      openSupportModal(e.target.value);
    };
    document.getElementById("vigil-close-support").onclick = () => { modal.style.display = "none"; };
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = "none"; };
    modal.querySelectorAll(".vigil-copy-btn").forEach((b) => {
      b.addEventListener("click", () => {
        navigator.clipboard?.writeText(b.dataset.copy);
        b.textContent = t.copied;
        setTimeout(() => { b.textContent = t.opt2Copy; }, 1800);
      });
    });
  }

  document.querySelectorAll("[data-support-link], a[href='#support'], a[href='#support-vigil']").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      openSupportModal();
    });
  });

    // Auto-inject Sponsored Space + Support VIGIL Global card on any page that doesn't already have #vigil-ad-slot-1
  if (!document.getElementById("vigil-ad-slot-1")) {
    const host = document.querySelector("main") || document.body;
    const footerWrap = document.createElement("section");
    footerWrap.id = "vigil-global-monetization-footer";
    footerWrap.style.cssText = "margin:28px auto;max-width:1100px;padding:20px;border-radius:16px;background:#1e293b;border:1.5px solid rgba(213,167,82,0.45);color:#ffffff;";
    footerWrap.innerHTML = `
      <div style="margin-bottom:18px;">
        <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:.08em;color:#F4CA76;text-transform:uppercase;">SPONSORED SPACE</p>
        <div id="vigil-ad-slot-1" style="min-height:90px;border-radius:12px;overflow:hidden;"></div>
      </div>
      <div style="padding:18px;border-radius:12px;background:#0f172a;border:1px solid rgba(213,167,82,0.4);display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap;">
        <div>
          <h3 style="margin:0 0 6px;font-size:18px;color:#ffffff;">Support VIGIL Global</h3>
          <p style="margin:0;font-size:14px;color:#f1f5f9;">VIGIL Global is free for citizens, observers, and communities worldwide. Voluntary contributions sustain our servers, translation, and safety tools.</p>
        </div>
        <a href="#support-vigil" data-support-link="1" style="padding:12px 20px;border-radius:10px;background:#0f766e;color:#ffffff !important;font-weight:700;text-decoration:none;border:1px solid #F4CA76;white-space:nowrap;">Support This Mission</a>
      </div>
    `;
    host.appendChild(footerWrap);
    footerWrap.querySelector("[data-support-link]").addEventListener("click", (e) => {
      e.preventDefault();
      openSupportModal();
    });
  }

  if (cfg.adScriptSrc) {
    const slot = document.getElementById("vigil-ad-slot-1");
    if (slot) {
      slot.innerHTML = cfg.adContainerId ? `<div id="${cfg.adContainerId}"></div>` : "";
      const s = document.createElement("script");
      s.src = cfg.adScriptSrc;
      s.async = true;
      s.setAttribute("fetchpriority", "high");
      s.setAttribute("data-cfasync", "false");
      slot.appendChild(s);
    }
  }
});
