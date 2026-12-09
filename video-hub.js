"use strict";
(() => {
  // Paste your official YouTube, Vimeo, or .mp4 Welcome Video URL between the quotes below when ready:
  const WELCOME_VIDEO_URL = "";

  function toEmbedUrl(rawUrl) {
    if (!rawUrl) return "";
    const u = rawUrl.trim();
    const ytMatch = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([A-Za-z0-9_-]{6,})/);
    if (ytMatch) return `https://youtube-nocookie.com{ytMatch[1]}?rel=0`;
    const vimeoMatch = u.match(/vimeo\.com\/(\d+)/);
    if (vimeoMatch) return `https://vimeo.com{vimeoMatch[1]}`;
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(u)) return u;
    return "";
  }

  function buildPlayerHtml(url, title = "VIGIL Global Video") {
    const embed = toEmbedUrl(url);
    if (!embed) return "";
    if (/\.(mp4|webm|ogg)(\?.*)?$/i.test(embed)) {
      return `<video controls preload="metadata" playsinline style="width:100%;max-height:420px;border-radius:12px;background:#000;"><source src="${embed}">Your browser does not support video playback.</video>`;
    }
    return `<div style="position:relative;padding-bottom:56.25%;height:0;overflow:hidden;border-radius:12px;background:#0f172a;"><iframe src="${embed}" title="${title}" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"></iframe></div>`;
  }

  function mountWelcomeVideo() {
    const target = document.getElementById("news-main") || document.querySelector("main");
    if (!target || document.getElementById("vigil-welcome-video-card")) return;

    const playerHtml = buildPlayerHtml(WELCOME_VIDEO_URL, "Welcome to VIGIL Global");
    const card = document.createElement("section");
    card.id = "vigil-welcome-video-card";
    card.style.cssText = "margin:20px 0;padding:20px;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;box-shadow:0 8px 24px rgba(15,23,42,.06);";
    card.innerHTML = `
      <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.08em;color:#0f766e;text-transform:uppercase;">WELCOME &amp; EXPLAINER BRIEFING</p>
      <h2 style="margin:4px 0 8px;font-size:20px;color:#0f172a;">How VIGIL Global Works — Citizen Journalism, Safety &amp; World Unity</h2>
      <p style="margin:0 0 12px;font-size:14px;color:#475569;">Learn how citizens across every nation document verified good deeds, promote transparency, protect communities, and build a peaceful shared future.</p>
      ${playerHtml || `<div style="padding:16px;border-radius:12px;background:#f0fdf4;border:1px solid #bbf7d0;color:#065f46;font-size:14px;"><strong>Official Welcome Video Coming Soon:</strong> Explore our live civic console, global editorial briefs, and citizen-journalism hub below.</div>`}
    `;
    target.insertBefore(card, target.firstChild);
    const emblemBar = document.createElement("section");
    emblemBar.id = "vigil-golden-emblems-bar";
    emblemBar.style.cssText = "margin:16px 0;padding:18px;background:#0f172a;color:#f8fafc;border:1.5px solid #D5A752;border-radius:16px;box-shadow:0 10px 26px rgba(15,23,42,.18);";
    emblemBar.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:14px;">
        <div>
          <span style="font-size:11px;font-weight:700;letter-spacing:.08em;color:#F4CA76;text-transform:uppercase;">VISION SANCTUARY · FOUR SACRED PILLARS</span>
          <h3 style="margin:4px 0 0;font-size:18px;color:#ffffff;">Explore the Sanctuary &amp; Book of Living Words</h3>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
          <input id="vigil-quick-search" type="search" placeholder="Search Sanctuary, News, Polls..." style="padding:7px 12px;border-radius:8px;border:1px solid #475569;background:#1e293b;color:#fff;font-size:13px;min-width:190px;" />
          <a href="sanctuary.html" style="padding:8px 14px;border-radius:8px;background:#D5A752;color:#0f172a;font-weight:700;font-size:13px;text-decoration:none;">Open Vision Sanctuary →</a>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:12px;">
        <a href="sanctuary.html#earth-spirit" style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid rgba(213,167,82,.4);color:#fff;text-decoration:none;">
          <svg viewBox="0 0 64 64" width="44" height="44" fill="none" style="flex-shrink:0;"><circle cx="32" cy="32" r="22" stroke="rgba(244,202,118,0.45)" stroke-width="1.2"/><circle cx="24" cy="32" r="14" stroke="#D5A752" stroke-width="1.5"/><circle cx="40" cy="32" r="14" stroke="#D5A752" stroke-width="1.5"/><path d="M8 46 Q20 41 32 46 T56 46" stroke="rgba(244,202,118,0.5)" stroke-width="1.2" stroke-linecap="round"/><circle cx="32" cy="32" r="2.5" fill="#F4CA76"/></svg>
          <div><strong style="color:#F4CA76;font-size:13px;">1. Seed · Earth &amp; Spirit</strong><div style="font-size:12px;color:#cbd5e1;">Living Cosmos &amp; Nature Lens</div></div>
        </a>
        <a href="sanctuary.html#conscious-tech" style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid rgba(213,167,82,.4);color:#fff;text-decoration:none;">
          <svg viewBox="0 0 64 64" width="44" height="44" fill="none" style="flex-shrink:0;"><polygon points="32,10 51,21 51,43 32,54 13,43 13,21" stroke="rgba(244,202,118,0.45)" stroke-width="1.2"/><polygon points="32,16 46,32 32,48 18,32" stroke="#D5A752" stroke-width="1.5"/><line x1="13" y1="21" x2="51" y2="43" stroke="rgba(244,202,118,0.35)" stroke-width="1"/><line x1="51" y1="21" x2="13" y2="43" stroke="rgba(244,202,118,0.35)" stroke-width="1"/><circle cx="32" cy="32" r="2.5" fill="#F4CA76"/></svg>
          <div><strong style="color:#F4CA76;font-size:13px;">2. Lattice · Conscious Tech</strong><div style="font-size:12px;color:#cbd5e1;">Science &amp; Enlightened Lab</div></div>
        </a>
        <a href="sanctuary.html#guardian-commons" style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid rgba(213,167,82,.4);color:#fff;text-decoration:none;">
          <svg viewBox="0 0 64 64" width="44" height="44" fill="none" style="flex-shrink:0;"><line x1="10" y1="44" x2="54" y2="44" stroke="rgba(244,202,118,0.45)" stroke-width="1.2"/><path d="M32 12 L44 44 M32 12 L20 44" stroke="rgba(244,202,118,0.45)" stroke-width="1.2"/><circle cx="32" cy="24" r="9" stroke="#D5A752" stroke-width="1.5"/><circle cx="32" cy="24" r="15" stroke="rgba(244,202,118,0.45)" stroke-width="1" stroke-dasharray="2 3"/><path d="M14 50 Q23 47 32 50 T50 50" stroke="#D5A752" stroke-width="1.4" stroke-linecap="round"/><circle cx="32" cy="24" r="2.8" fill="#F4CA76"/></svg>
          <div><strong style="color:#F4CA76;font-size:13px;">3. Beacon · Guardian Spirit</strong><div style="font-size:12px;color:#cbd5e1;">Protector Eye &amp; Integrity</div></div>
        </a>
        <a href="sanctuary.html#watch-reflect" style="display:flex;align-items:center;gap:12px;padding:12px;border-radius:12px;background:#1e293b;border:1px solid rgba(213,167,82,.4);color:#fff;text-decoration:none;">
          <svg viewBox="0 0 64 64" width="44" height="44" fill="none" style="flex-shrink:0;"><circle cx="32" cy="32" r="23" stroke="rgba(244,202,118,0.45)" stroke-width="1.2"/><circle cx="32" cy="32" r="15" stroke="#D5A752" stroke-width="1.4"/><circle cx="32" cy="32" r="7" stroke="#D5A752" stroke-width="1.4"/><path d="M32 9 V55 M9 32 H55 M16 16 L48 48 M48 16 L16 48" stroke="rgba(244,202,118,0.35)" stroke-width="1"/><circle cx="32" cy="32" r="2.5" fill="#F4CA76"/></svg>
          <div><strong style="color:#F4CA76;font-size:13px;">4. Mandala · Watch &amp; Reflect</strong><div style="font-size:12px;color:#cbd5e1;">Book of Living Words</div></div>
        </a>
      </div>
    `;
    target.insertBefore(emblemBar, target.firstChild);
    const qInput = document.getElementById("vigil-quick-search");
    if (qInput) {
      qInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") {
          const val = qInput.value.trim().toLowerCase();
          if (val.includes("news") || val.includes("journal")) location.href = "news.html";
          else if (val.includes("poll") || val.includes("forecast") || val.includes("election")) location.href = "psephology.html";
          else location.href = "sanctuary.html";
        }
      });
    }
  }

  function enhanceNewsVideos() {
    document.querySelectorAll("a[href]").forEach((a) => {
      if (a.dataset.vigilVideoEnhanced) return;
      const html = buildPlayerHtml(a.href, a.textContent.trim());
      if (!html) return;
      a.dataset.vigilVideoEnhanced = "1";
      const box = document.createElement("div");
      box.style.marginTop = "10px";
      box.innerHTML = html;
      a.parentElement.appendChild(box);
    });
  }

  function init() {
    mountWelcomeVideo();
    enhanceNewsVideos();
    setInterval(enhanceNewsVideos, 1500);
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", init) : init();
})();
