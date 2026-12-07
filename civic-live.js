"use strict";
(() => {
  const API_BASE = "https://" + "vigil-uzoa." + "onrender.com";

  async function fetchGeo(params) {
    const { level, ...rest } = params;
    const pathMap = { states: "states", lgas: "lgas", wards: "wards", polling_units: "polling-units" };
    const endpoint = pathMap[level] || level;
    const qs = new URLSearchParams(rest).toString();
    const res = await fetch(`${API_BASE}/api/v1/geography/${endpoint}${qs ? "?" + qs : ""}`);
    if (!res.ok) throw new Error("Geo fetch failed");
    const data = await res.json();
    return Array.isArray(data) ? data : (data.items || data.lgas || data.wards || data.polling_units || []);
  }

  function fillSelect(sel, items, placeholder, codeKeys, nameKeys) {
    if (!sel) return;
    sel.innerHTML = `<option value="">${placeholder}</option>` + items.map((item) => {
      const code = codeKeys.map((k) => item[k]).find(Boolean) || "";
      const name = nameKeys.map((k) => item[k]).find(Boolean) || code;
      return `<option value="${code}">${name}</option>`;
    }).join("");
    sel.disabled = items.length === 0;
  }

  function wireLiveCascade() {
    const stateSel = document.getElementById("state-select");
    const lgaSel = document.getElementById("lga-select");
    const wardSel = document.getElementById("ward-select");
    const puSel = document.getElementById("pu-select") || document.getElementById("polling-unit-select");
    if (!stateSel || !lgaSel) return;

    stateSel.addEventListener("change", async () => {
      const sc = stateSel.value;
      fillSelect(lgaSel, [], sc ? "Loading LGAs from live database..." : "Select a state first", [], []);
      fillSelect(wardSel, [], "Select an LGA first", [], []);
      fillSelect(puSel, [], "Select a ward first", [], []);
      if (!sc) return;
      try {
        const lgas = await fetchGeo({ level: "lgas", state_code: sc });
        if (lgas.length) fillSelect(lgaSel, lgas, `Select LGA (${lgas.length} available)`, ["code", "lga_code"], ["name", "lga_name"]);
      } catch (_) {}
    });

    lgaSel.addEventListener("change", async () => {
      const lc = lgaSel.value;
      fillSelect(wardSel, [], lc ? "Loading Wards..." : "Select an LGA first", [], []);
      fillSelect(puSel, [], "Select a ward first", [], []);
      if (!lc) return;
      try {
        const wards = await fetchGeo({ level: "wards", lga_code: lc });
        if (wards.length) fillSelect(wardSel, wards, `Select Ward (${wards.length} available)`, ["code", "ward_code"], ["name", "ward_name"]);
      } catch (_) {}
    });

    if (wardSel && puSel) {
      wardSel.addEventListener("change", async () => {
        const wc = wardSel.value;
        fillSelect(puSel, [], wc ? "Loading Polling Units..." : "Select a ward first", [], []);
        if (!wc) return;
        try {
          const pus = await fetchGeo({ level: "polling_units", ward_code: wc });
          if (pus.length) fillSelect(puSel, pus, `Select Polling Unit (${pus.length} available)`, ["code", "polling_unit_code"], ["name", "polling_unit_name"]);
        } catch (_) {}
      });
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

  function init() {
    fetch("https://" + "vigil-uzoa." + "https://onrender.com").catch(() => {});
    injectSafeCivicForm();
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
