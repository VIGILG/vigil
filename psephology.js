"use strict";

const PSEPHOLOGY_API_BASE = (() => {
  const saved = localStorage.getItem("vigil.apiBaseUrl");
  return saved ? saved.replace(/\/+$/, "") : "https://vigil-uzoa.onrender.com";
})();
const PSEPHOLOGY_API_ROOT = `${PSEPHOLOGY_API_BASE}/api/v1`;
const $ = (selector) => document.querySelector(selector);

function node(tag, className, text) {
  const result = document.createElement(tag);
  if (className) result.className = className;
  if (text !== undefined) result.textContent = text;
  return result;
}

async function api(path, options = {}) {
  const response = await fetch(`${PSEPHOLOGY_API_ROOT}${path}`, {
    ...options,
    headers: { ...(options.headers || {}) },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `Server returned HTTP ${response.status}`);
  }
  return data;
}

function setStatus(connected, message) {
  const status = $("#pseph-api-status");
  status.textContent = message;
  status.classList.toggle("is-offline", !connected);
}

function fillSelect(select, items, placeholder, valueOf = (item) => item.code, labelOf = (item) => item.name) {
  select.replaceChildren();
  const empty = node("option", "", placeholder);
  empty.value = "";
  select.append(empty);
  for (const item of items) {
    const option = node("option", "", labelOf(item));
    option.value = valueOf(item);
    select.append(option);
  }
}

async function loadStates() {
  const result = await api("/geography");
  const states = (result.states || []).filter((state) => !state.is_demo);
  for (const id of ["#survey-state", "#model-state"]) {
    fillSelect($(id), states, id === "#model-state" ? "All locations" : "Do not include a location");
  }
}

async function loadLgas(stateCode, select, placeholder) {
  if (!stateCode) {
    fillSelect(select, [], placeholder);
    select.disabled = true;
    return;
  }
  const result = await api(`/geography?state_code=${encodeURIComponent(stateCode)}`);
  fillSelect(select, result.lgas || [], placeholder);
  select.disabled = false;
}

function renderBars(container, shares) {
  container.replaceChildren();
  const entries = Object.entries(shares || {}).sort((left, right) => right[1] - left[1]);
  if (!entries.length) {
    container.append(node("p", "chart-empty", "No voter responses in this scope yet."));
    return;
  }
  for (const [label, rawValue] of entries) {
    const value = Number(rawValue?.share_percent ?? rawValue);
    const row = node("div", "share-row");
    const heading = node("div", "share-row-heading");
    heading.append(node("strong", "", label), node("span", "", `${Number.isFinite(value) ? value.toFixed(2) : "0.00"}%`));
    const track = node("div", "share-track");
    track.setAttribute("role", "img");
    track.setAttribute("aria-label", `${label}: ${value.toFixed(2)} percent`);
    const fill = node("span", "share-fill");
    fill.style.width = `${Math.max(0, Math.min(100, value))}%`;
    track.append(fill);
    row.append(heading, track);
    container.append(row);
  }
}

async function loadSummary() {
  const status = $("#model-status");
  status.textContent = "Loading aggregate summary…";
  const stateCode = $("#model-state").value;
  const lgaCode = $("#model-lga").value;
  const params = new URLSearchParams();
  if (stateCode) params.set("state_code", stateCode);
  if (lgaCode) params.set("lga_code", lgaCode);
  try {
    const query = params.toString();
    const result = await api(`/psephology/summary${query ? `?${query}` : ""}`);
    $("#model-total").textContent = Number(result.response_count || 0).toLocaleString();
    $("#model-voters").textContent = Number(result.voter_response_count || 0).toLocaleString();
    $("#model-observers").textContent = Number(result.observer_response_count || 0).toLocaleString();
    renderBars($("#raw-share-chart"), result.raw_shares_percent);
    renderBars($("#turnout-share-chart"), result.turnout_adjusted_projection?.shares || {});
    $("#model-description").textContent = result.model || "Model assumptions were not provided.";
    $("#model-limitations").textContent = result.limitations || "";
    $("#model-weights").textContent = `Illustrative turnout weights: ${JSON.stringify(result.turnout_adjusted_projection?.assumed_turnout_weights || {})}`;
    status.textContent = "Summary refreshed. Responses are voluntary and self-selected; this is not a representative sample.";
    setStatus(true, "Psephology API connected");
  } catch (error) {
    $("#model-total").textContent = "—";
    $("#model-voters").textContent = "—";
    $("#model-observers").textContent = "—";
    renderBars($("#raw-share-chart"), {});
    renderBars($("#turnout-share-chart"), {});
    status.textContent = `Summary unavailable: ${error.message}`;
    setStatus(false, "Offline · no live summary");
  }
}

async function submitSurvey(event) {
  event.preventDefault();
  const submit = $("#submit-survey");
  const status = $("#survey-status");
  if (!$("#survey-consent").checked) {
    status.textContent = "Confirm the voluntary survey notice before submitting.";
    return;
  }
  const stateCode = $("#survey-state").value;
  const lgaCode = $("#survey-lga").value;
  if (Boolean(stateCode) !== Boolean(lgaCode)) {
    status.textContent = "To include a location, select both a state and LGA; otherwise leave both empty.";
    return;
  }
  let preference = $("#survey-preference").value;
  if (preference === "OTH" && $("#survey-other-preference").value.trim()) {
    preference = $("#survey-other-preference").value.trim();
  }
  const payload = {
    preference,
    consent_confirmed: true,
    location_consent_confirmed: $("#survey-location-consent").checked,
    voter_status: $("#survey-voter-status").value,
    state_code: stateCode || null,
    lga_code: lgaCode || null,
  };
  submit.disabled = true;
  status.textContent = "Submitting anonymous response…";
  try {
    const result = await api("/psephology/poll", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    status.textContent = result.notice || "Response recorded.";
    $("#psephology-survey").reset();
    $("#survey-other-preference").disabled = true;
    fillSelect($("#survey-lga"), [], "Choose a state first");
    $("#survey-lga").disabled = true;
    $("#survey-location-consent-wrap").hidden = true;
    $("#survey-location-consent").checked = false;
    $("#survey-location-consent").required = false;
    await loadSummary();
  } catch (error) {
    status.textContent = `Response was not recorded: ${error.message}`;
  } finally {
    submit.disabled = false;
  }
}

function bindEvents() {
  $("#survey-state").addEventListener("change", async (event) => {
    const locationConsent = $("#survey-location-consent");
    $("#survey-location-consent-wrap").hidden = !event.target.value;
    locationConsent.checked = false;
    locationConsent.required = Boolean(event.target.value);
    try {
      await loadLgas(event.target.value, $("#survey-lga"), "Choose an LGA");
    } catch (error) {
      $("#survey-status").textContent = `Could not load LGAs: ${error.message}`;
    }
  });
  $("#model-state").addEventListener("change", async (event) => {
    try {
      await loadLgas(event.target.value, $("#model-lga"), "All LGAs");
      await loadSummary();
    } catch (error) {
      $("#model-status").textContent = `Could not load LGAs: ${error.message}`;
    }
  });
  $("#model-lga").addEventListener("change", loadSummary);
  $("#survey-preference").addEventListener("change", (event) => {
    const other = $("#survey-other-preference");
    other.disabled = event.target.value !== "OTH";
    other.required = false;
    if (other.disabled) other.value = "";
  });
  $("#psephology-survey").addEventListener("submit", submitSurvey);
  $("#refresh-model").addEventListener("click", loadSummary);
}

async function init() {
  bindEvents();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Psephology offline shell could not be installed.", error);
    });
  }
  try {
    await loadStates();
    setStatus(true, "Psephology API connected");
  } catch (error) {
    setStatus(false, `Offline · ${error.message}`);
    $("#model-status").textContent = "State list unavailable until the API is reachable.";
  }
  await loadSummary();
}

init().catch((error) => {
  $("#model-status").textContent = `Psephology page could not start: ${error.message}`;
  setStatus(false, "Startup error");
});
