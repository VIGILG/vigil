"use strict";
(() => {
  const REFLECTION_KEY = "vigil.editorialReflections";

  function loadReflections() {
    try { return JSON.parse(localStorage.getItem(REFLECTION_KEY) || "{}"); } catch (_) { return {}; }
  }
  function saveReflections(data) {
    localStorage.setItem(REFLECTION_KEY, JSON.stringify(data));
  }

  async function mountEditorialSection() {
    const main = document.getElementById("news-main") || document.querySelector("main");
    if (!main || document.getElementById("vigil-editorial-hub")) return;

    const section = document.createElement("section");
    section.id = "vigil-editorial-hub";
    section.style.cssText = "margin:24px 0;padding:22px;background:#ffffff;border:1px solid #d1fae5;border-radius:16px;box-shadow:0 8px 24px rgba(15,23,42,.06);";
    section.innerHTML = `
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:10px;margin-bottom:14px;">
        <div>
          <p style="margin:0;font-size:12px;font-weight:700;letter-spacing:.08em;color:#0f766e;text-transform:uppercase;">SOLUTIONS, EDUCATION &amp; SHARED HUMANITY</p>
          <h2 style="margin:4px 0 0;font-size:22px;color:#0f172a;">VIGIL Global Editorial Desk — On-Site Briefs</h2>
        </div>
        <span style="font-size:12px;background:#ecfdf5;color:#065f46;padding:5px 10px;border-radius:999px;font-weight:600;">Read &amp; Reflect On-Site</span>
      </div>
      <p style="margin:0 0 16px;color:#475569;font-size:14px;">Original 3-part briefings transforming verified world news into practical education, systems understanding, and unifying community action.</p>
      <div id="vigil-editorial-grid" style="display:grid;gap:16px;"></div>
    `;

    const layout = main.querySelector(".news-layout");
    if (layout) main.insertBefore(section, layout);
    else main.appendChild(section);

    let articles = [];
    try {
      const resp = await fetch("data/synthesized_news.json", { cache: "no-store" });
      if (resp.ok) articles = await resp.json();
    } catch (_) {}

    const grid = document.getElementById("vigil-editorial-grid");
    if (!articles.length) {
      grid.innerHTML = `<p style="color:#64748b;">Editorial briefs loading soon.</p>`;
      return;
    }

    const reflections = loadReflections();
    grid.innerHTML = articles.map((a) => {
      const savedNotes = reflections[a.id] || [];
      const notesHtml = savedNotes.map((n) => `<li style="padding:6px 10px;background:#f8fafc;border-radius:8px;margin-top:6px;font-size:13px;"><strong>${n.name}:</strong> ${n.text}</li>`).join("");
      return `
        <article style="border:1px solid #e2e8f0;border-radius:12px;padding:18px;background:#fcfdfd;">
          <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin-bottom:8px;">
            <span style="background:#0f766e;color:#fff;font-size:11px;font-weight:700;padding:3px 9px;border-radius:999px;">${a.column || "Editorial"}</span>
            <span style="font-size:12px;color:#64748b;">${a.region || "Global"} · ${a.credit || ""}</span>
          </div>
          <h3 style="margin:0 0 12px;font-size:19px;color:#0f172a;">${a.title}</h3>
          <div style="display:grid;gap:10px;font-size:14px;line-height:1.6;color:#1e293b;">
            <div><strong>1. The Grounded Facts:</strong> ${a.grounded_facts}</div>
            <div><strong>2. The Deeper Pattern (Mindset &amp; Systems):</strong> ${a.deeper_pattern}</div>
            <div><strong>3. The Unifying Action (Education &amp; Future Security):</strong> ${a.unifying_action}</div>
          </div>
          <div style="margin-top:14px;padding:12px;background:#f0fdf4;border-left:4px solid #0f766e;border-radius:8px;">
            <p style="margin:0 0 8px;font-size:14px;color:#064e3b;"><strong>Community Reflection:</strong> ${a.reflection_question}</p>
            <form class="vigil-reflection-form" data-article-id="${a.id}" style="display:flex;flex-wrap:wrap;gap:8px;">
              <input type="text" name="author" placeholder="Your name or city (optional)" maxlength="50" style="padding:7px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;flex:1 1 150px;">
              <input type="text" name="note" placeholder="Share your constructive insight..." required maxlength="300" style="padding:7px 10px;border:1px solid #cbd5e1;border-radius:8px;font-size:13px;flex:3 1 240px;">
              <button type="submit" style="padding:7px 14px;background:#0f766e;color:#fff;border:0;border-radius:8px;font-weight:600;cursor:pointer;">Post Reflection</button>
            </form>
            <ul class="vigil-reflection-list" style="list-style:none;padding:0;margin:8px 0 0;">${notesHtml}</ul>
          </div>
        </article>
      `;
    }).join("");

    grid.querySelectorAll(".vigil-reflection-form").forEach((form) => {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const id = form.dataset.articleId;
        const name = (form.elements.author.value || "Global Reader").trim().replace(/</g, "&lt;");
        const text = form.elements.note.value.trim().replace(/</g, "&lt;");
        if (!text) return;
        const all = loadReflections();
        all[id] = all[id] || [];
        all[id].push({ name, text });
        saveReflections(all);
        const ul = form.parentElement.querySelector(".vigil-reflection-list");
        const li = document.createElement("li");
        li.style.cssText = "padding:6px 10px;background:#f8fafc;border-radius:8px;margin-top:6px;font-size:13px;";
        li.innerHTML = `<strong>${name}:</strong> ${text}`;
        ul.appendChild(li);
        form.reset();
      });
    });
  }

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mountEditorialSection) : mountEditorialSection();
})();
