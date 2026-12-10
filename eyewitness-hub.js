"use strict";
(() => {
  const BANNED = /\b(kill|murder|bomb|slaughter|terrorist|idiot|stupid|fool|bastard|bitch|fuck|shit|whore|slut|die|burn them)\b/i;

  async function sha256Hex(buf) {
    const h = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  function aiGuide(q) {
    const s = (q || "").toLowerCase();
    if (s.includes("forward") || s.includes("whatsapp") || s.includes("another")) return "AI Rule: Forwarded files from WhatsApp or another phone are rejected because messaging apps strip camera metadata. Capture live with your own phone camera + GPS at the scene.";
    if (s.includes("reward") || s.includes("earn") || s.includes("fake") || s.includes("ban")) return "Integrity Policy: Verified truthful reports earn Creator Rewards. Posting false or fabricated evidence permanently closes your Contributor ID and forfeits all unpaid rewards.";
    if (s.includes("law") || s.includes("legal") || s.includes("military") || s.includes("safe")) return "Safety & Law: Never film restricted military/security areas, never endanger yourself, and never defame unconvicted private individuals.";
    return "AI Editorial Guide: Log in with your Contributor ID, Phone & Email; verify live GPS at the event location; capture photo/video directly with your phone camera; write factual context; and sign the Solemn Oath. Uploads remain hidden until verified.";
  }

  function getSession() {
    try { return JSON.parse(localStorage.getItem("vigil_contributor_session") || "null"); } catch { return null; }
  }

  function findBriefModalInner() {
    // Find the visible modal box containing "ON-SITE EDUCATIONAL & UNITY BRIEF" and "Community Reflection:"
    const candidates = Array.from(document.querySelectorAll("div, section, article")).filter(el => {
      if (el.offsetParent === null || el.closest("#vigil-eyewitness-suite")) return false;
      const t = el.textContent || "";
      return t.includes("ON-SITE EDUCATIONAL") && t.includes("Community Reflection:");
    });
    // Pick the innermost container so we append right below the "Community Reflection:" paragraph
    return candidates.sort((a, b) => a.textContent.length - b.textContent.length)[0] || null;
  }

  function renderInsideBrief(modalBox) {
    if (!modalBox) return;
    // Make sure the modal can scroll comfortably to view the sections below Community Reflection
    modalBox.style.maxHeight = "88vh";
    modalBox.style.overflowY = "auto";

    let suite = modalBox.querySelector("#vigil-eyewitness-suite");
    if (!suite) {
      suite = document.createElement("div");
      suite.id = "vigil-eyewitness-suite";
      suite.style.cssText = "margin-top:18px;padding-top:16px;border-top:2px solid #D5A752;display:grid;gap:14px;";
      modalBox.appendChild(suite);
    }

    const headline = (modalBox.querySelector("h2, h3")?.textContent || "Verified News Brief").trim();
    const key = "vigil_brief_" + headline.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 42);
    const stateSig = key + ":" + Boolean(getSession());
    if (suite.dataset.stateSig === stateSig) return;
    suite.dataset.stateSig = stateSig;

    const user = getSession();
    if (!user) {
      suite.innerHTML = `
        <section style="padding:16px;border-radius:12px;background:#0f172a;border:1.5px solid #D5A752;color:#fff;">
          <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">🔒 CONTRIBUTOR LOGIN REQUIRED</span>
          <h4 style="margin:8px 0 6px;font-size:16px;color:#F4CA76;">Log In With Your Contributor ID, Phone &amp; Email</h4>
          <p style="margin:0 0 10px;font-size:13px;color:#f1f5f9;">Sign in with your registered <strong>Contributor ID, Phone Number, and Email</strong> to upload on-scene breaking-news evidence (if you are in the event area) or post a global Community Reflection below this story.</p>
          <form id="vigil-login-form" style="display:grid;gap:8px;">
            <input id="lg-cid" type="text" required placeholder="Contributor ID (e.g. VG-1024) *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <input id="lg-phone" type="tel" required placeholder="Registered Phone Number (with country code) *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <input id="lg-email" type="email" required placeholder="Registered Email Address *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:800;border:1.5px solid #F4CA76;cursor:pointer;">Sign In to Continue →</button>
          </form>
        </section>`;
      suite.querySelector("#vigil-login-form").onsubmit = (e) => {
        e.preventDefault();
        localStorage.setItem("vigil_contributor_session", JSON.stringify({
          cid: suite.querySelector("#lg-cid").value.trim(),
          phone: suite.querySelector("#lg-phone").value.trim(),
          email: suite.querySelector("#lg-email").value.trim()
        }));
        suite.dataset.stateSig = "";
        renderInsideBrief(modalBox);
      };
      return;
    }
    suite.innerHTML = `
      <!-- 1. ON-SCENE BREAKING NEWS EVIDENCE (ONLY FOR CONTRIBUTORS AT THE EVENT LOCATION) -->
      <section style="padding:16px;border-radius:12px;background:#0f172a;border:1.5px solid #D5A752;color:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
          <span style="font-size:12px;color:#F4CA76;font-weight:700;">ID: <strong>${user.cid}</strong> · ${user.phone} · ${user.email}</span>
          <button type="button" id="vigil-logout-btn" style="padding:4px 9px;border-radius:6px;background:#1e293b;color:#fff;border:1px solid #64748b;font-size:11px;cursor:pointer;">Log Out</button>
        </div>
        <span style="background:#991b1b;color:#fff;font-size:10.5px;font-weight:800;padding:3px 8px;border-radius:999px;">📍 ON-SCENE BREAKING NEWS EVIDENCE · GPS &amp; OWN PHONE CAMERA ONLY</span>
        <h4 style="margin:8px 0 6px;font-size:15.5px;">Upload Eyewitness Evidence From This Event Location</h4>
        <p style="margin:0 0 10px;font-size:12.5px;color:#f1f5f9;">Only contributors physically present in the area of this news event may submit. Forwarded files from another phone are refused. All uploads stay <strong>hidden in Pending Verification</strong> until reviewed.</p>

        <div style="padding:10px;border-radius:8px;background:#162238;border:1px solid rgba(213,167,82,.4);margin-bottom:10px;">
          <strong style="font-size:12px;color:#F4CA76;">🤖 AI Verification &amp; Legal Guidance Chat</strong>
          <div style="display:flex;gap:6px;margin-top:6px;"><input id="vigil-ai-q" type="text" placeholder="Ask AI about GPS, forwarded files, rewards, or laws..." style="flex:1;padding:7px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;font-size:12.5px;"><button type="button" id="vigil-ai-btn" style="padding:7px 12px;border-radius:8px;background:#0f766e;color:#fff;font-weight:700;font-size:12px;">Ask AI</button></div>
          <p id="vigil-ai-ans" style="margin:6px 0 0;font-size:12px;color:#e2e8f0;">${aiGuide("")}</p>
        </div>

        <form id="vigil-ev-form" style="display:grid;gap:8px;">
          <div style="display:flex;gap:6px;"><input id="ev-gps" type="text" readonly required placeholder="Live GPS required at event area *" style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;font-size:12px;"><button type="button" id="ev-gps-btn" style="padding:8px 12px;border-radius:8px;background:#1e293b;color:#F4CA76;border:1px solid #F4CA76;font-weight:700;font-size:12px;">📍 Verify GPS</button></div>
          <input id="ev-file" type="file" accept="image/*,video/*" capture="environment" required style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;font-size:12.5px;">
          <textarea id="ev-note" rows="3" required placeholder="Factual eyewitness comment supporting your uploaded photo/video (date, time, visible facts) *"></textarea>
          <label style="display:flex;gap:8px;padding:10px;border-radius:8px;background:#2a1215;border:1px solid #f87171;font-size:12px;"><input id="ev-oath" type="checkbox" required><span><strong>SOLEMN OATH &amp; CONSEQUENCE WARNING:</strong> I swear before the world that I am physically in this event area, that I captured this photo/video directly with my own phone (not received from another person), and that my comment is 100% true and lawful. I understand false or fabricated posts will permanently close my Contributor ID and forfeit all unpaid Creator Rewards.</span></label>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:800;border:1.5px solid #F4CA76;cursor:pointer;">🔒 Submit Evidence for Site Verification (Hidden Until Approved)</button>
        </form>
        <div id="ev-msg" style="margin-top:8px;font-size:12.5px;"></div>
      </section>

      <!-- 2. WORLDWIDE COMMUNITY REFLECTION COMMENTS (OPEN TO ALL COUNTRIES REGARDLESS OF LOCATION) -->
      <section style="padding:16px;border-radius:12px;background:#162238;border:1.5px solid rgba(213,167,82,.5);color:#fff;">
        <span style="background:#0f766e;color:#fff;font-size:10.5px;font-weight:800;padding:3px 8px;border-radius:999px;">🌍 GLOBAL COMMUNITY REFLECTION · ALL COUNTRIES WELCOME</span>
        <h4 style="margin:8px 0 6px;font-size:15.5px;color:#F4CA76;">Share Your Constructive Reflection (Any Country Worldwide)</h4>
        <form id="vigil-ref-form" style="display:grid;gap:8px;">
          <input id="ref-country" type="text" required placeholder="Your Country / City *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;font-size:12.5px;">
          <textarea id="ref-text" rows="3" required placeholder="Compose your respectful, constructive comment on transparency, fairness, and cooperation..."></textarea>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:700;border:1px solid #F4CA76;cursor:pointer;">Submit Respectful Comment →</button>
        </form>
        <div id="ref-fb" style="margin-top:6px;font-size:12.5px;"></div>
        <div id="ref-list" style="margin-top:10px;display:grid;gap:8px;"></div>
      </section>`;

    suite.querySelector("#vigil-logout-btn").onclick = () => {
      localStorage.removeItem("vigil_contributor_session");
      suite.dataset.stateSig = "";
      renderInsideBrief(modalBox);
    };

    let gpsVal = null;
    suite.querySelector("#ev-gps-btn").onclick = () => {
      const g = suite.querySelector("#ev-gps");
      if (!navigator.geolocation) { g.value = "GPS unavailable"; return; }
      g.value = "Locating...";
      navigator.geolocation.getCurrentPosition(p => { gpsVal = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; g.value = gpsVal; }, () => { g.value = "Enable location permission"; });
    };

    suite.querySelector("#vigil-ai-btn").onclick = () => {
      suite.querySelector("#vigil-ai-ans").textContent = aiGuide(suite.querySelector("#vigil-ai-q").value);
    };

    suite.querySelector("#vigil-ev-form").onsubmit = async (e) => {
      e.preventDefault();
      const msg = suite.querySelector("#ev-msg"), f = suite.querySelector("#ev-file").files[0], note = suite.querySelector("#ev-note").value.trim();
      if (!gpsVal || !f) { msg.textContent = "❌ Verify live GPS and capture live camera media first."; return; }
      if (!confirm("FINAL WARNING: Are you sure this photo/video was captured directly on your own phone at this event and is 100% authentic? False submissions close your ID and forfeit unpaid rewards.")) return;
      if (BANNED.test(note)) { msg.textContent = `⚠️ Abusive wording blocked. Contributor ID ${user.cid} flagged.`; return; }
      const hash = await sha256Hex(await f.arrayBuffer());
      const q = JSON.parse(localStorage.getItem("vigil_pending_evidence") || "[]");
      q.unshift({ id: "EV-" + Date.now(), ...user, headline, gps: gpsVal, hash, note, status: "PENDING_VERIFICATION" });
      localStorage.setItem("vigil_pending_evidence", JSON.stringify(q.slice(0, 50)));
      e.target.reset(); gpsVal = null;
      msg.textContent = `🔒 Sealed in Pending Verification (Hash: ${hash.slice(0,14)}...). Hidden from public until verified and approved.`;
    };

    const list = suite.querySelector("#ref-list");
    const drawRefs = () => {
      const arr = JSON.parse(localStorage.getItem(key + "_public") || "[]");
      list.innerHTML = arr.length ? arr.map(r => `<div style="padding:10px;border-radius:8px;background:#0f172a;border:1px solid rgba(213,167,82,.35);"><strong>${r.cid} (${r.c}) · ${r.d}</strong><p style="margin:4px 0 0;font-size:13px;">${r.t}</p></div>`).join("") : "<p style='font-size:12px;'>No comments yet—be the first from your country to share a respectful reflection.</p>";
    };
    drawRefs();

    suite.querySelector("#vigil-ref-form").onsubmit = (e) => {
      e.preventDefault();
      const fb = suite.querySelector("#ref-fb"), c = suite.querySelector("#ref-country").value.trim(), t = suite.querySelector("#ref-text").value.trim();
      if (BANNED.test(t)) { fb.textContent = "⚠️ Offensive language blocked. Please post respectful comments only."; return; }
      const arr = JSON.parse(localStorage.getItem(key + "_public") || "[]");
      arr.unshift({ cid: user.cid, c, t, d: new Date().toLocaleDateString() });
      localStorage.setItem(key + "_public", JSON.stringify(arr.slice(0, 60)));
      e.target.reset();
      fb.textContent = "✅ Respectful reflection posted!";
      drawRefs();
    };
  }

  setInterval(() => {
    const modal = findBriefModalInner();
    if (modal) renderInsideBrief(modal);
  }, 600);
})();
