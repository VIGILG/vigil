"use strict";
window.VIGIL_MONETIZATION = {
  supportUrl: "",
  supportLabel: "Support VIGIL Global Mission",
  adScriptSrc: "https://bauval.org" + "/21/d51331583bb06c93a71f5b91cee723b6",
  adContainerId: "container-d51331583bb06c93a71f5b91cee723b6"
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
      s.setAttribute("fetchpriority", "high");
      s.setAttribute("data-cfasync", "false");
      slot.appendChild(s);
    }
  }
});
