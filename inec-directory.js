"use strict";
(() => {
  const stateCache = {};
  let statesMeta = [];

  async function loadStates() {
    if (statesMeta.length) return statesMeta;
    const res = await fetch("data/nigeria_states.json");
    const json = await res.json();
    statesMeta = json.states || [];
    return statesMeta;
  }

  async function loadStateRows(sc) {
    if (!sc) return [];
    if (stateCache[sc]) return stateCache[sc];
    const res = await fetch(`data/pu_states/${encodeURIComponent(sc)}.json`);
    const rows = await res.json();
    stateCache[sc] = rows;
    return rows;
  }

  function fillSelect(sel, items, placeholder) {
    if (!sel) return;
    sel.innerHTML = `<option value="">${placeholder}</option>` +
      items.map(i => `<option value="${i.code}" data-rv="${i.rv ?? ""}">${i.name}</option>`).join("");
    sel.disabled = items.length === 0;
  }

  document.addEventListener("DOMContentLoaded", async () => {
    const stateSel = document.getElementById("state-select") || document.querySelector("select[id*='state']");
    const lgaSel = document.getElementById("lga-select") || document.querySelector("select[id*='lga']");
    const wardSel = document.getElementById("ward-select") || document.querySelector("select[id*='ward']");
    const puSel = document.getElementById("pu-select") || document.getElementById("polling-unit-select") || document.querySelector("select[id*='polling'], select[id*='pu']");
    const regEl = document.getElementById("registered-count");
    const demoNote = document.getElementById("demo-location-note");
    if (!stateSel || !lgaSel || !wardSel || !puSel) return;

    const states = await loadStates();
    if (!states.length) return;
    if (demoNote) demoNote.hidden = true;

    fillSelect(stateSel, states.map(s => ({ code: s.code, name: `${s.name} (${s.pu_count.toLocaleString()} PUs)` })), "Select State / FCT...");

    stateSel.addEventListener("change", async () => {
      const rows = await loadStateRows(stateSel.value);
      const map = new Map();
      rows.forEach(r => { if (!map.has(r.lc)) map.set(r.lc, { code: r.lc, name: r.ln }); });
      fillSelect(lgaSel, Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)), "Select LGA...");
      fillSelect(wardSel, [], "Select Ward...");
      fillSelect(puSel, [], "Select Polling Unit...");
      const st = states.find(s => s.code === stateSel.value);
      if (regEl && st) {
        regEl.textContent = st.total_voters > 0
          ? `Official INEC Aggregate Registered Voters in ${st.name}: ${st.total_voters.toLocaleString()} (${st.pu_count.toLocaleString()} Polling Units)`
          : `${st.name}: ${st.pu_count.toLocaleString()} Official INEC Polling Units loaded. Select LGA, Ward & Polling Unit.`;
      }
    });

    lgaSel.addEventListener("change", async () => {
      const rows = (await loadStateRows(stateSel.value)).filter(r => r.lc === lgaSel.value);
      const map = new Map();
      rows.forEach(r => { if (!map.has(r.wc)) map.set(r.wc, { code: r.wc, name: r.wn }); });
      fillSelect(wardSel, Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name)), "Select Ward...");
      fillSelect(puSel, [], "Select Polling Unit...");
    });

    wardSel.addEventListener("change", async () => {
      const rows = (await loadStateRows(stateSel.value)).filter(r => r.lc === lgaSel.value && r.wc === wardSel.value);
      fillSelect(puSel, rows.map(r => ({ code: r.pc, name: `${r.pc} — ${r.pn}`, rv: r.rv })), "Select Polling Unit...");
    });

    puSel.addEventListener("change", () => {
      const opt = puSel.options[puSel.selectedIndex];
      const rv = Number(opt?.dataset?.rv || 0);
      if (regEl && puSel.value) {
        regEl.textContent = rv > 0
          ? `Official INEC Aggregate Registered Voters: ${rv.toLocaleString()} (Source: INEC Official Release)`
          : `Official INEC Polling Unit Verified (${puSel.value}) · Aggregate voter count pending official INEC statistical update (inecnigeria.org).`;
      }
    });
  });
})();
