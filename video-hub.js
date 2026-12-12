"use strict";
(() => {
  function mountCivicTrustBanner() {
    const target = document.getElementById("news-main") || document.querySelector("main");
    if (!target || document.getElementById("vigil-civic-mission-card")) return;

    const card = document.createElement("section");
    card.id = "vigil-civic-mission-card";
    card.style.cssText = "margin:16px 0;padding:20px;background:#162238;border:1.5px solid rgba(213,167,82,0.45);border-radius:16px;color:#ffffff;";
    card.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
        <span style="background:#0f766e;color:#ffffff;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;letter-spacing:.05em;">CIVIC-TECH &amp; INCIDENT VERIFICATION PROTOTYPE</span>
        <span style="background:#0b1220;color:#F4CA76;border:1px solid #D5A752;font-size:11.5px;font-weight:700;padding:4px 10px;border-radius:999px;">★ 10% Public Community &amp; Education Pledge</span>
      </div>
      <h2 style="margin:0 0 8px;font-size:19px;color:#ffffff;">About &amp; Mission: Stopping Recycled Fake Videos &amp; Verifying Ground Truth</h2>
      <p style="margin:0 0 12px;font-size:14px;color:#f1f5f9;line-height:1.65;">During elections and security emergencies, recycled or manipulated social media videos spread panic and misinformation. <strong>VIGIL Global</strong> is a lightweight civic-tech verification prototype that counters false media using <strong>timestamped, GPS-verified, direct-camera citizen reports</strong> sealed with SHA-256 cryptographic hashes—helping communities, observers, and institutions separate verified facts from rumor.</p>
      <div style="padding:12px 14px;border-radius:10px;background:#0f172a;border:1px solid rgba(213,167,82,0.35);font-size:13px;color:#e2e8f0;line-height:1.6;">
        <strong style="color:#F4CA76;">Transparent Impact &amp; Sustainability Model:</strong> On approved citizen reports, <strong>50%</strong> of net verified revenue goes to the eyewitness contributor, <strong>10%</strong> is pledged to public community development and civic education, and <strong>40%</strong> funds platform hosting, verification, taxes, and founder operations (90% operations / 10% community pledge on core platform tools).
      </div>
    `;
    target.insertBefore(card, target.firstChild);
  }

  document.readyState === "loading"
    ? document.addEventListener("DOMContentLoaded", mountCivicTrustBanner)
    : mountCivicTrustBanner();
})();
