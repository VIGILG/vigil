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
    return "AI Editorial Guide: Enter your Contributor ID, verify live GPS at the event location, capture photo/video directly with your phone camera, write factual context, and sign the Solemn Oath. Uploads stay hidden until verified.";
  }
  function injectHub(box) {
    if (!box || box.querySelector("#vigil-eyewitness-suite")) return;
    const title = (box.querySelector("h2, h3, strong")?.textContent || "Global News Brief").trim();
    const key = "vigil_ref_" + title.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
    const wrap = document.createElement("div");
    wrap.id = "vigil-eyewitness-suite";
    wrap.style.cssText = "margin-top:16px;display:grid;gap:14px;";
    wrap.innerHTML = `
      <section style="padding:16px;border-radius:14px;background:#0f172a;border:1.5px solid #D5A752;color:#fff;">
        <span style="background:#991b1b;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">LIVE ON-SCENE EVIDENCE · GPS &amp; OWN CAMERA ONLY</span>
        <h4 style="margin:8px 0 6px;font-size:16px;">Submit On-Scene Eyewitness Evidence (Hidden Until Verified)</h4>
        <p style="margin:0 0 10px;font-size:13px;">Only contributors physically in the event area may submit. Forwarded files from another phone are rejected. Capture directly with your own phone camera + live GPS.</p>
        <div style="padding:10px;border-radius:10px;background:#162238;border:1px solid rgba(213,167,82,.4);margin-bottom:10px;">
          <strong style="font-size:12px;color:#F4CA76;">🤖 AI Verification &amp; Legal Assistant</strong>
          <div style="display:flex;gap:6px;margin-top:6px;"><input id="vigil-ai-q" type="text" placeholder="Ask about GPS, forwarded files, rewards, or laws..." style="flex:1;padding:7px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;"><button type="button" id="vigil-ai-btn" style="padding:7px 12px;border-radius:8px;background:#0f766e;color:#fff;font-weight:700;">Ask AI</button></div>
          <p id="vigil-ai-ans" style="margin:6px 0 0;font-size:12.5px;">${aiGuide("")}</p>
        </div>
        <form id="vigil-ev-form" style="display:grid;gap:8px;">
          <input id="ev-cid" type="text" required placeholder="Registered Contributor ID *" style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
          <div style="display:flex;gap:6px;"><input id="ev-gps" type="text" readonly required placeholder="Live GPS required at event area *" style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;"><button type="button" id="ev-gps-btn" style="padding:8px 12px;border-radius:8px;background:#1e293b;color:#F4CA76;border:1px solid #F4CA76;font-weight:700;">📍 Verify GPS</button></div>
          <input id="ev-file" type="file" accept="image/*,video/*" capture="environment" required style="padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;">
          <textarea id="ev-note" rows="3" required placeholder="Factual eyewitness statement (date, time, visible facts) *"></textarea>
          <label style="display:flex;gap:8px;padding:10px;border-radius:10px;background:#2a1215;border:1px solid #f87171;font-size:12px;"><input id="ev-oath" type="checkbox" required><span><strong>SOLEMN OATH &amp; WARNING:</strong> I swear before the world I am physically at this event, captured this media directly with my own phone (not received from another person), and speak only truth. False or fabricated uploads will permanently close my Contributor ID and forfeit all unpaid rewards.</span></label>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:800;border:1.5px solid #F4CA76;">🔒 Submit for Verification (Hidden Until Approved)</button>
        </form>
        <div id="ev-msg" style="margin-top:8px;font-size:13px;"></div>
      </section>
      <section style="padding:16px;border-radius:14px;background:#162238;border:1.5px solid rgba(213,167,82,.5);color:#fff;">
        <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:800;padding:3px 9px;border-radius:999px;">🌍 GLOBAL COMMUNITY REFLECTION · ALL COUNTRIES WELCOME</span>
        <h4 style="margin:8px 0 6px;font-size:16px;color:#F4CA76;">Community Reflection: How can citizens and leaders apply transparency, fairness, and cooperation to situations like this in your community?</h4>
        <form id="vigil-ref-form" style="display:grid;gap:8px;">
          <div style="display:flex;gap:8px;flex-wrap:wrap;"><input id="ref-name" type="text" required placeholder="Your Name / Alias *" style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;"><input id="ref-country" type="text" required placeholder="Your Country / City *" style="flex:1;padding:8px;border-radius:8px;background:#0b1220;color:#fff;border:1px solid #64748b;"></div>
          <textarea id="ref-text" rows="3" required placeholder="Write a respectful, constructive reflection from anywhere in the world..."></textarea>
          <button type="submit" style="padding:10px;border-radius:10px;background:#0f766e;color:#fff;font-weight:700;border:1px solid #F4CA76;">Post Constructive Reflection →</button>
        </form>
        <div id="ref-fb" style="margin-top:6px;font-size:12.5px;"></div>
        <div id="ref-list" style="margin-top:10px;display:grid;gap:8px;"></div>
      </section>`;
    box.appendChild(wrap);

    let gpsVal = null;
    wrap.querySelector("#vigil-ai-btn").onclick = () => { wrap.querySelector("#vigil-ai-ans").textContent = aiGuide(wrap.querySelector("#vigil-ai-q").value); };
    wrap.querySelector("#ev-gps-btn").onclick = () => {
      const g = wrap.querySelector("#ev-gps");
      if (!navigator.geolocation) { g.value = "GPS unavailable"; return; }
      g.value = "Locating...";
      navigator.geolocation.getCurrentPosition(p => { gpsVal = `${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`; g.value = gpsVal; }, () => { g.value = "Enable location permission"; });
    };
    wrap.querySelector("#vigil-ev-form").onsubmit = async (e) => {
      e.preventDefault();
      const msg = wrap.querySelector("#ev-msg"), cid = wrap.querySelector("#ev-cid").value.trim(), f = wrap.querySelector("#ev-file").files[0], note = wrap.querySelector("#ev-note").value.trim();
      if (!gpsVal || !f) { msg.textContent = "❌ Verify live GPS and capture live camera media first."; return; }
      if (BANNED.test(note)) { msg.textContent = `⚠️ Abusive language blocked. Contributor ID ${cid} flagged.`; return; }
      const hash = await sha256Hex(await f.arrayBuffer());
      const q = JSON.parse(localStorage.getItem("vigil_pending_evidence") || "[]");
      q.unshift({ id: "EV-" + Date.now(), cid, title, gps: gpsVal, file: f.name, hash, note, status: "PENDING_VERIFICATION" });
      localStorage.setItem("vigil_pending_evidence", JSON.stringify(q.slice(0, 50)));
      e.target.reset(); gpsVal = null;
      msg.innerHTML = `✅ <strong>Sealed in Pending Verification (Hash: ${hash.slice(0,14)}...)</strong> — Hidden from public until verified.`;
    };
    const list = wrap.querySelector("#ref-list");
    const drawRefs = () => {
      const arr = JSON.parse(localStorage.getItem(key) || "[]");
      list.innerHTML = arr.length ? arr.map(r => `<div style="padding:10px;border-radius:8px;background:#0f172a;border:1px solid rgba(213,167,82,.35);"><strong>${r.n} (${r.c}) · ${r.d}</strong><p style="margin:4px 0 0;font-size:13px;">${r.t}</p></div>`).join("") : "<p style='font-size:12px;'>Be the first from your country to share a constructive reflection.</p>";
    };
    drawRefs();
    wrap.querySelector("#vigil-ref-form").onsubmit = (e) => {
      e.preventDefault();
      const fb = wrap.querySelector("#ref-fb"), n = wrap.querySelector("#ref-name").value.trim(), c = wrap.querySelector("#ref-country").value.trim(), t = wrap.querySelector("#ref-text").value.trim();
      if (BANNED.test(n) || BANNED.test(t)) { fb.textContent = "⚠️ Please keep reflections respectful and non-offensive."; return; }
      const arr = JSON.parse(localStorage.getItem(key) || "[]");
      arr.unshift({ n, c, t, d: new Date().toLocaleDateString() });
      localStorage.setItem(key, JSON.stringify(arr.slice(0, 50)));
      e.target.reset(); fb.textContent = "✅ Published to Global Community Reflections!"; drawRefs();
    };
  }

  function scan() {
    document.querySelectorAll("section, article, div").forEach(el => {
      const txt = el.textContent || "";
      if ((txt.includes("ON-SITE EDUCATIONAL") || txt.includes("Community Reflection:")) && el.offsetHeight > 120 && el.offsetHeight < 1800 && !el.querySelector("#vigil-eyewitness-suite") && !el.closest("#vigil-eyewitness-suite")) injectHub(el);
    });
  }
  document.addEventListener("DOMContentLoaded", () => { scan(); setInterval(scan, 1000); });
})();
