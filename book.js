"use strict";
(async () => {
  const data = await window.loadVigilBookData();
  const pages = [], chapterStarts = [];
  data.chapters.forEach((chap, cIdx) => {
    chapterStarts.push({ title: chap.title, pageIndex: pages.length });
    let batch = [], words = 0;
    chap.verses.forEach((v) => {
      const w = v.split(/\s+/).length;
      if (batch.length && words + w > data.wordsPerPage) {
        pages.push({ chapterIndex: cIdx, pillar: chap.pillar, chapterTitle: chap.title, verses: batch });
        batch = [v]; words = w;
      } else { batch.push(v); words += w; }
    });
    if (batch.length) pages.push({ chapterIndex: cIdx, pillar: chap.pillar, chapterTitle: chap.title, verses: batch });
  });

  const urlChap = new URLSearchParams(location.search).get("chapter");
  let isCover = urlChap === null;
  let cur = (!isCover && chapterStarts[Number(urlChap)]) ? chapterStarts[Number(urlChap)].pageIndex : 0;
  let activeLang = localStorage.getItem("vigil_book_lang") || "en";
  let lastAd = 0;
  const txCache = {};

  const coverEl = document.getElementById("book-cover-view");
  const spread = document.getElementById("open-book-spread");
  const left = document.getElementById("book-leaf-left");
  const right = document.getElementById("book-leaf-right");
  const toc = document.getElementById("book-toc-select");
  const langSel = document.getElementById("book-lang-select");
  const counter = document.getElementById("book-page-counter");
  const pctEl = document.getElementById("book-progress-percent");
  const fill = document.getElementById("book-progress-fill");
  const prev = document.getElementById("book-prev-btn");
  const next = document.getElementById("book-next-btn");

  const isSpread = () => window.innerWidth > 600 || spread.classList.contains("force-spread");
  const step = () => (isSpread() ? 2 : 1);

  async function tx(text, lang) {
    if (!text || lang === "en") return text;
    const key = `${lang}:${text}`;
    if (txCache[key]) return txCache[key];
    try {
      const url = "https://translate.googleapis." + `com/translate_a/single?client=gtx&sl=en&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(text)}`;
      const res = await fetch(url);
      const json = await res.json();
      const out = (json[0] || []).map(p => p[0]).join("") || text;
      txCache[key] = out;
      return out;
    } catch { return text; }
  }

  async function drawLeaf(el, idx) {
    const p = pages[idx];
    if (!p) {
      el.innerHTML = `<div><div class="leaf-pillar-tag">VISION SANCTUARY</div><h2 class="leaf-chapter-title">${await tx("Reflect, Practice & Share Peace", activeLang)}</h2><p class="leaf-verse">${await tx("You have reached the closing page of this edition. Use the Chapters menu above to revisit any pillar.", activeLang)}</p></div><div class="leaf-footer"><span>VIGIL Global</span><span>End</span></div>`;
      return;
    }
    const [pillar, title, ...verses] = await Promise.all([tx(p.pillar, activeLang), tx(p.chapterTitle, activeLang), ...p.verses.map(v => tx(v, activeLang))]);
    el.innerHTML = `<div dir="${activeLang === "ar" ? "rtl" : "ltr"}"><div class="leaf-pillar-tag">${pillar}</div><h2 class="leaf-chapter-title">${title}</h2>${verses.map(v => `<p class="leaf-verse">${v}</p>`).join("")}</div><div class="leaf-footer"><span>${idx % 2 === 0 ? "← Left Page (Back)" : "Right Page (Next) →"}</span><span>Page ${idx + 1} of ${pages.length}</span></div>`;
  }

  async function render(anim) {
    if (isCover) {
      coverEl.style.display = "block"; spread.style.display = "none";
      counter.textContent = `Front Cover · ${pages.length} Pages`; pctEl.textContent = "Cover"; fill.style.width = "0%";
      prev.disabled = true; next.disabled = false; return;
    }
    coverEl.style.display = "none"; spread.style.display = "grid";
    if (isSpread() && cur % 2 !== 0) cur = Math.max(0, cur - 1);
    if (anim) { spread.classList.add("turning"); setTimeout(() => spread.classList.remove("turning"), 220); }
    await Promise.all([drawLeaf(left, cur), isSpread() ? drawLeaf(right, cur + 1) : Promise.resolve()]);
    const end = Math.min(pages.length, cur + step());
    counter.textContent = isSpread() && end > cur + 1 ? `Pages ${cur + 1}–${end} of ${pages.length}` : `Page ${cur + 1} of ${pages.length}`;
    const pct = Math.round((end / pages.length) * 100);
    pctEl.textContent = `${pct}% Read`; fill.style.width = `${pct}%`;
    prev.disabled = false; next.disabled = cur + step() >= pages.length;
    toc.value = String(pages[cur]?.chapterIndex ?? 0);
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (Date.now() - lastAd > 15000) {
      lastAd = Date.now();
      const cfg = window.VIGIL_MONETIZATION || {}, slot = document.getElementById("vigil-ad-slot-1");
      if (slot && cfg.adScriptSrc) {
        slot.innerHTML = cfg.adContainerId ? `<div id="${cfg.adContainerId}"></div>` : "";
        const s = document.createElement("script"); s.src = cfg.adScriptSrc; s.async = true; slot.appendChild(s);
      }
    }
  }

  const goNext = () => { if (isCover) { isCover = false; cur = 0; render(true); } else if (cur + step() < pages.length) { cur += step(); render(true); } };
  const goPrev = () => { if (!isCover && cur === 0) { isCover = true; render(true); } else if (cur > 0) { cur = Math.max(0, cur - step()); render(true); } };

  chapterStarts.forEach((c, i) => { const o = document.createElement("option"); o.value = i; o.textContent = `${c.title} (Page ${c.pageIndex + 1})`; toc.appendChild(o); });
  toc.onchange = () => { isCover = false; cur = chapterStarts[Number(toc.value)]?.pageIndex ?? 0; render(true); };
  if (langSel) { langSel.value = activeLang; langSel.onchange = () => { activeLang = langSel.value; localStorage.setItem("vigil_book_lang", activeLang); render(false); }; }
  coverEl.onclick = goNext; left.onclick = goPrev; right.onclick = goNext; prev.onclick = goPrev; next.onclick = goNext;
  document.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") goNext(); if (e.key === "ArrowLeft") goPrev(); });
  window.addEventListener("resize", () => render(false));
  render(false);
})();
