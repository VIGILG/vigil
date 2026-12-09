"use strict";
window.VIGIL_MONETIZATION = {
  chariowSupportUrl: "https://vrwvjqmf.mychariow.store" + "/prd_m99m7ct6",
  selarSupportUrl: "",
  usdtTrc20Address: "TBesF3JHXDyVdEP94pNM488CfpbiKjZLRM",
  adScriptSrc: "https://bauval.org" + "/21/d51331583bb06c93a71f5b91cee723b6",
  adContainerId: "container-d51331583bb06c93a71f5b91cee723b6"
};

document.addEventListener("DOMContentLoaded", () => {
  const cfg = window.VIGIL_MONETIZATION || {};

  function openSupportModal() {
    let modal = document.getElementById("vigil-support-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "vigil-support-modal";
      modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.72);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }

    const nigeriaBlock = cfg.selarSupportUrl
      ? `<a href="${cfg.selarSupportUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 16px;background:#1e293b;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">Support via Nigeria Bank Transfer / USSD (Selar)</a>`
      : `<span style="font-size:13px;color:#64748b;">Nigeria local transfer portal (Selar) activating soon — Nigerian &amp; global cards can also use Option 1 above today.</span>`;

    modal.innerHTML = `
      <div style="background:#ffffff;color:#0f172a;max-width:560px;width:100%;max-height:90vh;overflow-y:auto;border-radius:16px;padding:24px;box-shadow:0 24px 48px rgba(0,0,0,.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;">SUPPORT VIGIL GLOBAL</span>
          <button type="button" id="vigil-close-support" style="background:#f1f5f9;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">✕ Close</button>
        </div>
        <h3 style="margin:0 0 8px;font-size:20px;">Stand With Civic Safety, Education &amp; World Unity</h3>
        <p style="margin:0 0 14px;font-size:14px;color:#475569;">Every contribution sustains our 24/7 servers, multilingual translation, and community safety tools. Your checkout is privacy-protected under <strong>VIGIL Global</strong>.</p>

        <div style="display:grid;gap:12px;">
          <div style="padding:14px;background:#f0fdf4;border:1px solid #bbf7d0;border-radius:12px;">
            <strong style="color:#065f46;">Option 1: Burkina Faso (Orange Money) &amp; Global Cards (Chariow)</strong>
            <p style="margin:6px 0 10px;font-size:13px;color:#334155;">Contribute in FCFA (Orange Money / Moov Money), USD, EUR, or Visa/Mastercard with instant supporter charter download.</p>
            <a href="${cfg.chariowSupportUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:10px 18px;background:#0f766e;color:#fff;border-radius:8px;font-weight:700;text-decoration:none;">Contribute via VIGIL Global Portal →</a>
          </div>

          <div style="padding:14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
            <strong>Option 2: Global Digital Dollar Support (USDT — TRC20 Network)</strong>
            <p style="margin:6px 0 8px;font-size:12px;word-break:break-all;font-family:monospace;background:#fff;padding:8px;border-radius:6px;border:1px solid #e2e8f0;">${cfg.usdtTrc20Address}</p>
            <button type="button" class="vigil-copy-btn" data-copy="${cfg.usdtTrc20Address}" style="padding:6px 12px;background:#1e293b;color:#fff;border:0;border-radius:6px;font-size:12px;font-weight:600;cursor:pointer;">Copy USDT (TRC20) Address</button>
          </div>

          <div style="padding:14px;background:#f8fafc;border:1px solid #cbd5e1;border-radius:12px;">
            <strong>Option 3: Nigeria Local Bank Transfer &amp; USSD (Selar)</strong>
            <div style="margin-top:8px;">${nigeriaBlock}</div>
          </div>
        </div>
      </div>
    `;
    modal.style.display = "flex";
    document.getElementById("vigil-close-support").onclick = () => { modal.style.display = "none"; };
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = "none"; };
    modal.querySelectorAll(".vigil-copy-btn").forEach((b) => {
      b.addEventListener("click", () => {
        navigator.clipboard?.writeText(b.dataset.copy);
        b.textContent = "Copied!";
        setTimeout(() => { b.textContent = "Copy USDT (TRC20) Address"; }, 1800);
      });
    });
  }

  document.querySelectorAll("[data-support-link], a[href='#support'], a[href='#support-vigil']").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      openSupportModal();
    });
  });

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
