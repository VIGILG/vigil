"use strict";
(() => {
  // Replace the YouTube video ID below anytime with your own Welcome / Explainer YouTube video ID!
  const WELCOME_VIDEO_EMBED_URL = "https://youtube-nocookie.com";
  const CUSTOM_VIDEO_KEY = "vigil.welcomeVideoUrl";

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

    const savedUrl = localStorage.getItem(CUSTOM_VIDEO_KEY) || "";
    const activeEmbed = savedUrl ? toEmbedUrl(savedUrl) : "";

    const card = document.createElement("section");
    card.id = "vigil-welcome-video-card";
    card.style.cssText = "margin:20px 0;padding:20px;background:#ffffff;border:1px solid #cbd5e1;border-radius:16px;box-shadow:0 8px 24px rgba(15,23,42,.06);";
    card.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;">
        <div>
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.08em;color:#0f766e;text-transform:uppercase;">WELCOME &amp; EXPLAINER VIDEO</p>
          <h2 style="margin:4px 0 0;font-size:20px;color:#0f172a;">How VIGIL Global Works — Citizen Journalism, Safety &amp; World Unity</h2>
        </div>
        <button type="button" id="vigil-set-welcome-video" style="padding:6px 12px;border-radius:8px;border:1px solid #0f766e;background:#f0fdf4;color:#0f766e;font-size:12px;font-weight:600;cursor:pointer;">Set Welcome Video Link</button>
      </div>
      <p style="margin:0 0 12px;font-size:14px;color:#475569;">Watch our welcome overview to learn how citizens worldwide capture verified reports, protect communities, and build global harmony.</p>
      <div id="vigil-welcome-player-slot">${activeEmbed ? buildPlayerHtml(savedUrl, "Welcome to VIGIL Global") : `<div style="padding:18px;border-radius:12px;background:#f8fafc;border:1px dashed #94a3b8;text-align:center;color:#475569;font-size:14px;">Click <strong>Set Welcome Video Link</strong> above to paste your YouTube, Vimeo, or MP4 welcome video link, or set <code>WELCOME_VIDEO_EMBED_URL</code> in <code>video-hub.js</code> so every visitor sees it immediately.</div>`}</div>
    `;

    target.insertBefore(card, target.firstChild);

    document.getElementById("vigil-set-welcome-video").addEventListener("click", () => {
      const next = prompt("Paste your YouTube, Vimeo, or direct .mp4 Welcome/Explainer video URL:", savedUrl || "https://youtube.com");
      if (next === null) return;
      const trimmed = next.trim();
      if (!trimmed) {
        localStorage.removeItem(CUSTOM_VIDEO_KEY);
        location.reload();
        return;
      }
      if (!toEmbedUrl(trimmed)) {
        alert("Please enter a valid YouTube, Vimeo, or .mp4 video link.");
        return;
      }
      localStorage.setItem(CUSTOM_VIDEO_KEY, trimmed);
      document.getElementById("vigil-welcome-player-slot").innerHTML = buildPlayerHtml(trimmed, "Welcome to VIGIL Global");
    });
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
