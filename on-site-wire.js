"use strict";
(() => {
  async function populateAll249Countries() {
    try {
      const resp = await fetch("countries.json");
      if (!resp.ok) return;
      const countries = await resp.json();
      document.querySelectorAll("select").forEach((sel) => {
        const idAndLabel = `${sel.id} ${sel.name} ${sel.getAttribute("aria-label") || ""}`.toLowerCase();
        if (!idAndLabel.includes("country")) return;
        const existingValues = new Set([...sel.options].map((o) => o.value));
        if (existingValues.size >= 200) return;
        const firstOpt = sel.options[0] && !sel.options[0].value ? sel.options[0].outerHTML : `<option value="">All Countries (249 Worldwide)</option>`;
        const sorted = [...countries].sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        sel.innerHTML = firstOpt + sorted.map((c) => `<option value="${c.code}">${c.name} (${c.code})</option>`).join("");
      });
    } catch (_) {}
  }

  function showOnSiteBrief(publisher, headline, timestamp, summaryText) {
    let modal = document.getElementById("vigil-onsite-wire-modal");
    if (!modal) {
      modal = document.createElement("div");
      modal.id = "vigil-onsite-wire-modal";
      modal.style.cssText = "position:fixed;inset:0;background:rgba(15,23,42,.68);z-index:10000;display:flex;align-items:center;justify-content:center;padding:16px;";
      document.body.appendChild(modal);
    }
    const cleanSummary = (summaryText || headline).trim();
    modal.innerHTML = `
      <div style="background:#ffffff;color:#0f172a;max-width:680px;width:100%;max-height:88vh;overflow-y:auto;border-radius:16px;padding:24px;box-shadow:0 24px 48px rgba(0,0,0,.28);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px;">
          <span style="background:#0f766e;color:#fff;font-size:12px;font-weight:700;padding:4px 10px;border-radius:999px;">ON-SITE EDUCATIONAL &amp; UNITY BRIEF</span>
          <button type="button" id="vigil-close-wire-modal" style="background:#f1f5f9;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer;">✕ Close</button>
        </div>
        <h3 style="margin:0 0 8px;font-size:20px;line-height:1.35;">${headline}</h3>
        <p style="margin:0 0 14px;font-size:13px;color:#475569;"><strong>Source Attribution:</strong> According to <strong>${publisher}</strong> (published <strong>${timestamp}</strong>)</p>
        <div style="display:grid;gap:12px;font-size:14px;line-height:1.65;color:#1e293b;">
          <div style="padding:12px;background:#f8fafc;border-radius:10px;">
            <strong>1. Educational Summary (What Happened):</strong><br>
            According to ${publisher} (${timestamp}), ${cleanSummary}. Understanding verified developments accurately helps citizens separate facts from rumor and make informed, peaceful decisions.
          </div>
          <div style="padding:12px;background:#f0fdf4;border-left:4px solid #0f766e;border-radius:10px;">
            <strong>2. How This Supports World Unity &amp; Future Security:</strong><br>
            Every local or international event affects our shared human family. Rather than reacting with division or fear, communities around the world can use this information to strengthen transparency, accountability, mutual respect, and cooperative problem-solving across every border.
          </div>
        </div>
        <p style="margin:14px 0 0;font-size:13px;color:#065f46;font-weight:600;">Community Reflection: How can citizens and leaders apply transparency, fairness, and cooperation to situations like this in your community?</p>
      </div>
    `;
    modal.style.display = "flex";
    document.getElementById("vigil-close-wire-modal").onclick = () => { modal.style.display = "none"; };
    modal.onclick = (e) => { if (e.target === modal) modal.style.display = "none"; };
  }

  function interceptExternalWireLinks() {
    document.addEventListener("click", (e) => {
      const link = e.target.closest("a[href^='http']");
      if (!link) return;
      const url = link.getAttribute("href") || "";
      if (url.includes("vigil-global.vercel.app") || url.includes("://onrender.com")) return;
      const card = link.closest("article, li, .feed-item, .rss-item, .publisher-item, div");
      if (!card) return;
      const insideNewsSection = card.closest("#publisher-feed-list, #verified-feeds-list, .publisher-feeds, #news-main");
      if (!insideNewsSection) return;

      e.preventDefault();
      const rawLines = card.innerText.split("\n").map((s) => s.trim()).filter(Boolean);
      const publisher = rawLines[0] || "Verified News Wire";
      const headline = link.textContent.trim() || rawLines[1] || "Global News Brief";
      const timestamp = rawLines.find((s) => /\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2}|GMT|UTC|AM|PM/i.test(s)) || new Date().toLocaleString();
      const summary = rawLines.filter((s) => s !== publisher && s !== headline && s !== timestamp).join(" ");
      showOnSiteBrief(publisher, headline, timestamp, summary);
    }, true);
  }

  function init() {
    populateAll249Countries();
    setTimeout(populateAll249Countries, 900);
    interceptExternalWireLinks();
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
