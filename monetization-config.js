"use strict";
window.VIGIL_MONETIZATION = {
  // Paste your sister's Paystack/Flutterwave/Selar link or Ko-fi link between the quotes below:
  supportUrl: "",
  supportLabel: "Support VIGIL Global Mission",
  // Paste your Adsterra or Monetag <script src="..."></script> URL between the quotes below:
  adScriptSrc: "",
  adContainerId: ""
};

document.addEventListener("DOMContentLoaded", () => {
  const cfg = window.VIGIL_MONETIZATION || {};
  document.querySelectorAll("[data-support-link], a[href='#support-vigil']").forEach((el) => {
    if (cfg.supportUrl) {
      el.href = cfg.supportUrl;
      el.target = "_blank";
      el.rel = "noopener noreferrer";
    } else {
      el.addEventListener("click", (e) => {
        e.preventDefault();
        alert("Official Support Portal link is being finalized. Thank you for standing with VIGIL Global!");
      });
    }
  });

  if (cfg.adScriptSrc) {
    const slot = document.getElementById("vigil-ad-slot-1");
    if (slot) {
      slot.innerHTML = cfg.adContainerId ? `<div id="${cfg.adContainerId}"></div>` : "";
      const s = document.createElement("script");
      s.src = cfg.adScriptSrc;
      s.async = true;
      s.setAttribute("data-cfasync", "false");
      slot.appendChild(s);
    }
  }
});
