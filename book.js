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

  const urlChap = Number(new URLSearchParams(location.search).get('chapter')); let cur = (!isNaN(urlChap) && chapterStarts[urlChap]) ? chapterStarts[urlChap].pageIndex : 0, lastAd = 0;
  const spread = document.getElementById("open-book-spread");
  const left = document.getElementById("book-leaf-left");
  const right = document.getElementById("book-leaf-right");
  const toc = document.getElementById("book-toc-select");
  const counter = document.getElementById("book-page-counter");
  const pctEl = document.getElementById("book-progress-percent");
  const fill = document.getElementById("book-progress-fill");
  const prev = document.getElementById("book-prev-btn");
  const next = document.getElementById("book-next-btn");
  const isWide = () => window.innerWidth > 860;
  const step = () => (isWide() ? 2 : 1);

  function drawLeaf(el, idx) {
    const p = pages[idx];
    if (!p) {
      el.innerHTML = `<div><div class="leaf-pillar-tag">VISION SANCTUARY · END</div><h2 class="leaf-chapter-title">Reflect &amp; Share Peace</h2><p class="leaf-verse">You have reached the end of this edition of the Book of Living Words. Select any chapter above to continue reading.</p></div><div class="leaf-footer"><span>VIGIL Global</span><span>End</span></div>`;
      return;
    }
    el.innerHTML = `<div><div class="leaf-pillar-tag">${p.pillar}</div><h2 class="leaf-chapter-title">${p.chapterTitle}</h2>${p.verses.map(v => `<p class="leaf-verse">${v}</p>`).join("")}</div><div class="leaf-footer"><span>${idx % 2 === 0 ? "← Click left page to go back" : "Click right page to go forward →"}</span><span>Page ${idx + 1} of ${pages.length}</span></div>`;
  }

  function render(anim) {
    if (isWide() && cur % 2 !== 0) cur = Math.max(0, cur - 1);
    if (anim) { spread.classList.add("turning"); setTimeout(() => spread.classList.remove("turning"), 240); }
    drawLeaf(left, cur);
    if (isWide()) { right.classList.remove("is-mobile-hidden"); drawLeaf(right, cur + 1); }
    else right.classList.add("is-mobile-hidden");
    const end = Math.min(pages.length, cur + step());
    counter.textContent = isWide() && end > cur + 1 ? `Pages ${cur + 1}–${end} of ${pages.length}` : `Page ${cur + 1} of ${pages.length}`;
    const pct = Math.round((end / pages.length) * 100);
    pctEl.textContent = `${pct}% Read`; fill.style.width = `${pct}%`;
    prev.disabled = cur === 0; next.disabled = cur + step() >= pages.length;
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

  const goNext = () => { if (cur + step() < pages.length) { cur += step(); render(true); } };
  const goPrev = () => { if (cur > 0) { cur = Math.max(0, cur - step()); render(true); } };

  chapterStarts.forEach((c, i) => { const o = document.createElement("option"); o.value = i; o.textContent = `${c.title} (Page ${c.pageIndex + 1})`; toc.appendChild(o); });
  toc.onchange = () => { cur = chapterStarts[Number(toc.value)]?.pageIndex ?? 0; render(true); };
  left.onclick = (e) => { if (isWide()) goPrev(); else (e.clientX - left.getBoundingClientRect().left < left.offsetWidth * 0.35 ? goPrev() : goNext()); };
  right.onclick = goNext; prev.onclick = goPrev; next.onclick = goNext;
  document.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") goNext(); if (e.key === "ArrowLeft") goPrev(); });
  window.addEventListener("resize", () => render(false));
  render(false);
})();
