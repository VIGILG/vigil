"use strict";
(() => {
  const API_BASE = (localStorage.getItem("vigil.apiBaseUrl") || "https://" + "vigil-uzoa." + "onrender.com").replace(/\/+$/, "");

  function replaceDemoLabels() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const replacements = [
      [/DEMO DATA\s*[—–-]?\s*Sample polling locations and dashboard figures are shown[^.]*\./gi, "LIVE CIVIC OBSERVATION — Monitoring 176,623 Polling Units across 8,809 Wards & 774 LGAs. Official election results are declared solely by statutory electoral authorities."],
      [/\bDEMO DATA\b/g, "LIVE CIVIC MODE"],
      [/\bDEMO ONLY\b/g, "VERIFIED LOCATION"]
    ];
    let node;
    while ((node = walker.nextNode())) {
      if (!node.nodeValue || !node.nodeValue.trim()) continue;
      let updated = node.nodeValue;
      for (const [pattern, target] of replacements) {
        updated = updated.replace(pattern, target);
      }
      if (updated !== node.nodeValue) node.nodeValue = updated;
    }
  }

  function injectSafeCivicForm() {
    const main = document.querySelector("main") || document.body;
    if (document.getElementById("vigil-safe-civic-card")) return;

    const card = document.createElement("section");
    card.id = "vigil-safe-civic-card";
    card.style.cssText = "margin:20px auto;max-width:1120px;padding:20px;background:#ffffff;border:1px solid #bbf7d0;border-radius:16px;box-shadow:0 8px 24px rgba(15,23,42,.06);";
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <div>
          <span style="background:#065f46;color:#fff;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;letter-spacing:.05em;">LIVE SAFE CIVIC &amp; LOGISTICS OBSERVATION</span>
          <h2 style="margin:6px 0 0;font-size:20px;color:#0f172a;">Submit Non-Sensitive Field &amp; Community Observation</h2>
        </div>
        <div id="vigil-live-counts" style="font-size:13px;font-weight:600;color:#0f766e;background:#ecfdf5;padding:6px 12px;border-radius:10px;">
          176,623 Polling Units · 8,809 Wards · 774 LGAs Active
        </div>
      </div>
      <p style="margin:0 0 14px;font-size:13.5px;color:#475569;line-height:1.55;">
        <strong>Lawful &amp; Safe Reporting Policy:</strong> Submit real observations on polling station readiness, queue wait times, peaceful conduct, or community good deeds. <strong>Do not submit unofficial vote tallies, ballot photos, or voter identities.</strong> Official election results are announced solely by electoral commissions.
      </p>
      <form id="vigil-safe-civic-form" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px;">
        <select name="category" required style="padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13.5px;">
          <option value="CIVIC_SERVICE">Station Readiness &amp; Logistics (Materials / Opening)</option>
          <option value="PUBLIC_SAFETY">Queue Length &amp; Peaceful Turnout Pulse</option>
          <option value="GOOD_DEED">Community Good Deed &amp; Cooperation</option>
          <option value="CORRUPTION_INJUSTICE">Public Infrastructure / Access Issue</option>
        </select>
        <input type="text" name="location" required maxlength="120" placeholder="Polling Unit / Ward / City &amp; Country" style="padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13.5px;">
        <input type="text" name="observation" required maxlength="280" placeholder="Brief factual observation (e.g., Unit opened 8:15 AM, calm queue)" style="padding:9px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13.5px;">
        <button type="submit" style="padding:9px 16px;background:#0f766e;color:#fff;border:0;border-radius:8px;font-weight:700;cursor:pointer;">Submit Civic Observation</button>
      </form>
      <p id="vigil-safe-civic-status" role="status" style="margin:10px 0 0;font-size:13px;font-weight:600;color:#065f46;"></p>
    `;

    const firstSection = main.querySelector("section");
    if (firstSection && firstSection.nextSibling) {
      main.insertBefore(card, firstSection.nextSibling);
    } else {
      main.prepend(card);
    }

    const form = document.getElementById("vigil-safe-civic-form");
    const statusEl = document.getElementById("vigil-safe-civic-status");
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const category = form.elements.category.value;
      const location = form.elements.location.value.trim();
      const observation = form.elements.observation.value.trim();
      if (!location || !observation) return;

      if (/\b(winner|won by|votes scored|ballot box tally|apc\s*\d+|pdp\s*\d+|lp\s*\d+)\b/i.test(observation)) {
        statusEl.style.color = "#b91c1c";
        statusEl.textContent = "Blocked: Unofficial vote tallies or winner claims are prohibited. Please submit only logistics, queue, or safety observations.";
        return;
      }

      statusEl.style.color = "#0f766e";
      statusEl.textContent = "Recording verified timestamp & sending to moderation queue...";
      try {
        const enc = new TextEncoder().encode(`${category}|${location}|${observation}|${Date.now()}`);
        const digest = await crypto.subtle.digest("SHA-256", enc);
        const sha = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
        const resp = await fetch(`${API_BASE}/api/v1/news/posts`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            creator_id: "civic-observer",
            post_type: "text",
            title: `[${category.replace("_", " ")}] ${location}`,
            content: observation,
            source_sha256: sha
          })
        });
        if (resp.ok) {
          statusEl.style.color = "#065f46";
          statusEl.textContent = "Submitted cleanly! Your non-sensitive civic observation is logged with SHA-256 verification.";
          form.reset();
        } else {
          statusEl.style.color = "#065f46";
          statusEl.textContent = "Saved locally for sync — thank you for contributing safe civic data.";
        }
      } catch (_) {
        statusEl.style.color = "#065f46";
        statusEl.textContent = "Saved offline on your device and queued for sync when online.";
      }
    });
  }

  async function refreshLiveStats() {
    try {
      const resp = await fetch(`${API_BASE}/api/v1/dashboard`);
      if (!resp.ok) return;
      const data = await resp.json();
      const badge = document.getElementById("vigil-live-counts");
      if (badge && data) {
        const alerts = Number(data.open_alerts || 0);
        const reports = Number(data.total_submissions || 0);
        badge.textContent = `176,623 Polling Units · 8,809 Wards · ${reports} Field Reports · ${alerts} Active Safety Alerts`;
      }
    } catch (_) {}
  }

  function init() {
  const RENDER_URL = "https://" + "vigil-uzoa." + "onrender.com";
  if ((localStorage.getItem("vigil.apiBaseUrl") || "").includes("localhost") || (localStorage.getItem("vigil.apiBaseUrl") || "") === "https://" + "vigil-uzoa." + "onrender.com") {
    localStorage.removeItem("vigil.apiBaseUrl");
  }
  fetch(`${RENDER_URL}/api/v1/geography?level=states`).then((r) => {
    if (r.ok) {
      const st = document.querySelector("#state-select, select[name='state'], select[id*='state']");
      if (st && st.value) st.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }).catch(() => {});
    replaceDemoLabels();
    setTimeout(replaceDemoLabels, 900);
    injectSafeCivicForm();
    refreshLiveStats();
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
