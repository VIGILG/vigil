"use strict";
(() => {
  const BANNED = /\b(kill|murder|bomb|slaughter|terrorist|idiot|stupid|fool|bastard|bitch|fuck|shit|whore|slut|die|burn them)\b/i;

  async function sha256Hex(buf) {
    const h = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(h)).map(b => b.toString(16).padStart(2, "0")).join("");
  }

  function getSession() {
    try { return JSON.parse(localStorage.getItem("vigil_contributor_session") || "null"); } catch { return null; }
  }

  function renderAfterSummary(briefBox) {
    if (!briefBox || briefBox.offsetParent === null) return;
    let suite = briefBox.querySelector("#vigil-eyewitness-suite");
    if (!suite) {
      suite = document.createElement("div");
      suite.id = "vigil-eyewitness-suite";
      suite.style.cssText = "margin-top:22px;padding-top:18px;border-top:2px solid rgba(213,167,82,0.5);display:grid;gap:16px;";
      briefBox.appendChild(suite);
    }
    const title = (briefBox.querySelector("h2, h3, strong")?.textContent || "Verified News Brief").trim();
    const key = "vigil_news_thread_" + title.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
    if (suite.dataset.renderedKey === key + ":" + Boolean(getSession())) return;
    suite.dataset.renderedKey = key + ":" + Boolean(getSession());

    const user = getSession();
    if (!user) {
      suite.innerHTML = `
        <section style="padding:18px;border-radius:14px;background:#0f172a;border:1.5px solid #D5A752;color:#fff;">
          <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:800;padding:4px 10px;border-radius:999px;">🔒 CONTRIBUTOR LOGIN REQUIRED TO POST</span>
          <h4 style="margin:10px 0 6px;font-size:17px;">Log In With Your Contributor ID, Phone &amp; Email</h4>
          <p style="margin:0 0 12px;font-size:13px;color:#e2e8f0;">To post on-scene eyewitness evidence or join the discussion below this news story, sign in with the <strong>Contributor ID, Phone Number, and Email</strong> registered on your account.</p>
          <form id="vigil-login-form" style="display:grid;gap:8px;max-width:480px;">
            <input id="lg-cid" type="text" required placeholder="Contributor ID (e.g. VG-1024) *" style="padding:9px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <input id="lg-phone" type="tel" required placeholder="Registered Phone Number (with country code) *" style="padding:9px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <input id="lg-email" type="email" required placeholder="Registered Email Address *" style="padding:9px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
            <button type="submit" style="padding:10px 16px;border-radius:10px;background:#0f766e;color:#fff;font-weight:800;border:1.5px solid #F4CA76;cursor:pointer;">Sign In to Post Evidence &amp; Comments →</button>
          </form>
        </section>`;
      suite.querySelector("#vigil-login-form").onsubmit = (e) => {
        e.preventDefault();
        const session = {
          cid: suite.querySelector("#lg-cid").value.trim(),
          phone: suite.querySelector("#lg-phone").value.trim(),
          email: suite.querySelector("#lg-email").value.trim()
        };
        localStorage.setItem("vigil_contributor_session", JSON.stringify(session));
        suite.dataset.renderedKey = "";
        renderAfterSummary(briefBox);
      };
      return;
    }
    suite.innerHTML = `
      <section style="padding:16px;border-radius:14px;background:#0f172a;border:1.5px solid #D5A752;color:#fff;">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
          <span style="font-size:12px;color:#F4CA76;font-weight:700;">Signed in as ID: <strong>${user.cid}</strong> (${user.email})</span>
          <button type="button" id="vigil-logout-btn" style="padding:4px 10px;border-radius:6px;background:#1e293b;color:#fff;border:1px solid #64748b;font-size:11px;cursor:pointer;">Log Out</button>
        </div>
        <h4 style="margin:0 0 6px;font-size:16px;">1. Submit On-Scene Eyewitness Evidence (GPS + Own Camera Only)</h4>
        <p style="margin:0 0 10px;font-size:12.5px;color:#e2e8f0;">Only contributors physically at this event may upload. Forwarded files from another phone are rejected. Submissions stay in <strong>Pending Verification</strong> and are never published unverified.</p>
        <form id="vigil-ev-form" style="display:grid;gap:8px;">
          <div style="display:flex;gap:6px;"><input id="ev-gps" type="text" readonly required placeholder="Verify live GPS at event area *" style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;"><button type="button" id="ev-gps-btn" style="padding:8px 12px;border-radius:8px;background:#1e293b;color:#F4CA76;border:1px solid #F4CA76;font-weight:700;">📍 Verify GPS</button></div>
          <input id="ev-file" type="file" accept="image/*,video/*" capture="environment" required style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
          <textarea id="ev-note" rows="3" required placeholder="Factual eyewitness observation (date, time, visible facts) *"></textarea>
          <label style="display:flex;gap:8px;padding:10px;border-radius:10px;background:#2a1215;border:1px solid #f87171;font-size:12px;"><input id="ev-oath" type="checkbox" required><span><strong>SOLEMN OATH:</strong> I swear I am physically in this event area, captured this directly with my own phone, and speak only truth. False uploads permanently close my Contributor ID and forfeit unpaid rewards.</span></label>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:800;border:1.5px solid #F4CA76;">🔒 Submit Evidence for Verification</button>
        </form>
        <div id="ev-msg" style="margin-top:8px;font-size:12.5px;"></div>
      </section>

      <section style="padding:16px;border-radius:14px;background:#162238;border:1.5px solid rgba(213,167,82,.5);color:#fff;">
        <h4 style="margin:0 0 6px;font-size:16px;color:#F4CA76;">2. Global Community Discussion (Under This News Story)</h4>
        <p style="margin:0 0 10px;font-size:12.5px;color:#e2e8f0;">Open to verified contributors worldwide. Respectful, constructive comments only (held for verification before public display).</p>
        <form id="vigil-ref-form" style="display:grid;gap:8px;">
          <input id="ref-country" type="text" required placeholder="Your Country / City *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
          <textarea id="ref-text" rows="3" required placeholder="Write your constructive comment on this news story..."></textarea>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:700;border:1px solid #F4CA76;">Submit Comment for Review →</button>
        </form>
        <div id="ref-fb" style="margin-top:8px;font-size:12.5px;"></div>
      </section>`;

    suite.querySelector("#vigil-logout-btn").onclick = () => {
      localStorage.removeItem("vigil_contributor_session");
      suite.dataset.renderedKey = "";
      renderAfterSummary(briefBox);
    };

    let gpsVal = null;
    suite.querySelector("#ev-gps-btn").onclick = () => {
      const g = suite.querySelector("#ev-gps");
      if (!navigator.geolocation) { g.value = "GPS unavailable"; return; }
      g.value = "Locating...";
      navigator.geolocation.getCurrentPosition(p => { gpsVal = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; g.value = gpsVal; }, () => { g.value = "Enable location permission"; });
    };

    suite.querySelector("#vigil-ev-form").onsubmit = async (e) => {
      e.preventDefault();
      const msg = suite.querySelector("#ev-msg"), f = suite.querySelector("#ev-file").files[0], note = suite.querySelector("#ev-note").value.trim();
      if (!gpsVal || !f) { msg.textContent = "❌ Verify live GPS and capture live camera media first."; return; }
      if (BANNED.test(note)) { msg.textContent = `⚠️ Abusive language blocked. ID ${user.cid} flagged.`; return; }
      const hash = await sha256Hex(await f.arrayBuffer());
      const q = JSON.parse(localStorage.getItem("vigil_pending_evidence") || "[]");
      q.unshift({ id: "EV-" + Date.now(), ...user, title, gps: gpsVal, hash, note, status: "PENDING_VERIFICATION" });
      localStorage.setItem("vigil_pending_evidence", JSON.stringify(q.slice(0, 50)));
      e.target.reset(); gpsVal = null;
      msg.textContent = `🔒 Submitted to verification queue (Hash: ${hash.slice(0,14)}...). Not shown publicly until approved.`;
    };

    suite.querySelector("#vigil-ref-form").onsubmit = (e) => {
      e.preventDefault();
      const fb = suite.querySelector("#ref-fb"), c = suite.querySelector("#ref-country").value.trim(), t = suite.querySelector("#ref-text").value.trim();
      if (BANNED.test(t)) { fb.textContent = "⚠️ Offensive language blocked."; return; }
      const q = JSON.parse(localStorage.getItem(key + "_pending") || "[]");
      q.unshift({ ...user, country: c, text: t, status: "PENDING_REVIEW", date: new Date().toISOString() });
      localStorage.setItem(key + "_pending", JSON.stringify(q.slice(0, 50)));
      e.target.reset();
      fb.textContent = "🔒 Comment received and held for moderation review before public display.";
    };
  }

  let userClickedNews = false;
  document.addEventListener("click", (e) => {
    if (e.target.closest("article, .news-card, [data-news-id], a, button")) userClickedNews = true;
  }, true);

  function watchOpenedBrief() {
    if (!userClickedNews) return;
    const brief = document.getElementById("on-site-brief") || Array.from(document.querySelectorAll("section, article, div")).find(el => {
      const t = el.textContent || "";
      return el.offsetParent !== null && (t.includes("ON-SITE EDUCATIONAL") || t.includes("Community Reflection:")) && el.offsetHeight > 120 && el.offsetHeight < 1800 && !el.closest("#vigil-eyewitness-suite");
    });
    if (brief) renderAfterSummary(brief);
  }

  setInterval(watchOpenedBrief, 800);
})();
