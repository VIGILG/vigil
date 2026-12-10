"use strict";
window.loadVigilBookData = async function () {
  const res = await fetch("data/sanctuary_library.json");
  const lib = await res.json();
  return {
    bookTitle: "VISION SANCTUARY · FOUR SACRED PILLARS",
    wordsPerPage: 165,
    chapters: (lib.pillars || []).map((p, idx) => ({
      id: p.id || `chapter-${idx + 1}`,
      pillar: p.badge || `PILLAR ${idx + 1}`,
      title: p.chapterTitle || p.title,
      verses: (p.chapterText || "").split(/\r?\n\s*\r?\n/).map(v => v.trim()).filter(Boolean)
    }))
  };
};
