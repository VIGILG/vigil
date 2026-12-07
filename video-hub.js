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
