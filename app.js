"use strict";

const APP_CONFIG = {
  apiBaseUrl: (() => {
    const saved = localStorage.getItem("vigil.apiBaseUrl");
    if (saved) return saved.replace(/\/+$/, "");
    if (location.hostname === "localhost" || location.hostname === "127.0.0.1") {
      return "https://vigil-uzoa.onrender.com";
    }
    if (location.origin && location.origin !== "null") return location.origin;
    return "https://vigil-uzoa.onrender.com";
  })(),
};

const API_PREFIX = "/api/v1";
const DATABASE_NAME = "vigil-observer";
const DATABASE_VERSION = 1;
const PARTY_CODES = ["APC", "LP", "PDP", "NDC", "ADC", "APM", "PRP", "SDP", "OTH"];
const PARTY_INPUTS = PARTY_CODES.map((party) => `#party-${party.toLowerCase()}`);
const THREAT_LABELS = {
  kidnapping_abduction: "Kidnapping / Abduction",
  bandit_armed_gang: "Bandit / Armed Gang Sighting",
  highway_ambush_roadblock: "Highway Ambush / Roadblock",
  ballot_snatching: "Ballot Snatching",
  voter_intimidation: "Voter Intimidation",
  violent_attack: "Violent Attack",
  vote_buying: "Vote Buying",
};
const DEMO_GEOGRAPHY = [
  { state_code: "NG-LA", state_name: "Lagos", lga_code: "DEMO-LGA-01", lga_name: "DEMO ONLY — Sample LGA North", ward_code: "DEMO-WARD-01", ward_name: "DEMO ONLY — Sample Ward A", polling_unit_code: "DEMO-PU-0001", polling_unit_name: "DEMO ONLY — Sample Polling Unit 1", registered_voters: 1000, is_demo: 1 },
  { state_code: "NG-LA", state_name: "Lagos", lga_code: "DEMO-LGA-01", lga_name: "DEMO ONLY — Sample LGA North", ward_code: "DEMO-WARD-02", ward_name: "DEMO ONLY — Sample Ward B", polling_unit_code: "DEMO-PU-0002", polling_unit_name: "DEMO ONLY — Sample Polling Unit 2", registered_voters: 1000, is_demo: 1 },
  { state_code: "NG-FC", state_name: "Federal Capital Territory", lga_code: "DEMO-LGA-02", lga_name: "DEMO ONLY — Sample FCT Area", ward_code: "DEMO-WARD-03", ward_name: "DEMO ONLY — Sample Ward C", polling_unit_code: "DEMO-PU-0003", polling_unit_name: "DEMO ONLY — Sample Polling Unit 3", registered_voters: 1000, is_demo: 1 },
];
const STATES = [
  ["NG-AB","Abia"],["NG-AD","Adamawa"],["NG-AK","Akwa Ibom"],["NG-AN","Anambra"],["NG-BA","Bauchi"],["NG-BY","Bayelsa"],["NG-BE","Benue"],["NG-BO","Borno"],["NG-CR","Cross River"],["NG-DE","Delta"],["NG-EB","Ebonyi"],["NG-ED","Edo"],["NG-EK","Ekiti"],["NG-EN","Enugu"],["NG-FC","Federal Capital Territory"],["NG-GO","Gombe"],["NG-IM","Imo"],["NG-JI","Jigawa"],["NG-KD","Kaduna"],["NG-KN","Kano"],["NG-KT","Katsina"],["NG-KE","Kebbi"],["NG-KO","Kogi"],["NG-KW","Kwara"],["NG-LA","Lagos"],["NG-NA","Nasarawa"],["NG-NI","Niger"],["NG-OG","Ogun"],["NG-ON","Ondo"],["NG-OS","Osun"],["NG-OY","Oyo"],["NG-PL","Plateau"],["NG-RI","Rivers"],["NG-SO","Sokoto"],["NG-TA","Taraba"],["NG-YO","Yobe"],["NG-ZA","Zamfara"],
].map(([code, name]) => ({ code, name, is_demo: 0 }));

const state = {
  geography: [],
  apiOnline: false,
  photo: null,
  photoHash: null,
  gps: null,
  pendingCount: 0,
  observerId: getOrCreateObserverId(),
  currentTab: "submit",
  latestSosShareText: "",
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));
const DB_STORES = ["queue"];

function getOrCreateObserverId() {
  const sessionId = sessionStorage.getItem("vigil.sessionObserverId");
  if (sessionId) return sessionId;
  let id = localStorage.getItem("vigil.observerId");
  if (!id) {
    id = `device-${crypto.randomUUID().replaceAll("-", "").slice(0, 20)}`;
    localStorage.setItem("vigil.observerId", id);
  }
  return id;
}

async function verifyPin(pin, stored) {
  if (!/^[0-9]{6,12}$/.test(pin)) return false;
  const salt = Uint8Array.from(stored.salt.match(/.{2}/g) || [], (byte) => Number.parseInt(byte, 16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
    key,
    256,
  );
  return await digestHex(bits) === stored.hash;
}

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("queue")) {
        db.createObjectStore("queue", { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Could not open offline database"));
  });
}

async function queueAction(mode, action) {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(DB_STORES, mode);
    const result = action(transaction.objectStore("queue"));
    transaction.oncomplete = () => { db.close(); resolve(result); };
    transaction.onerror = () => { db.close(); reject(transaction.error || new Error("Offline storage failed")); };
    transaction.onabort = () => { db.close(); reject(transaction.error || new Error("Offline storage transaction aborted")); };
  });
}

async function putQueueItem(item) {
  await queueAction("readwrite", (store) => store.put(item));
}

async function getQueueItems() {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction("queue", "readonly");
    const request = transaction.objectStore("queue").getAll();
    request.onsuccess = () => { db.close(); resolve(request.result || []); };
    request.onerror = () => { db.close(); reject(request.error || new Error("Could not read offline queue")); };
  });
}

async function deleteQueueItem(id) {
  await queueAction("readwrite", (store) => store.delete(id));
}

async function digestHex(value) {
  let bytes;
  if (value instanceof Blob) bytes = await value.arrayBuffer();
  else if (value instanceof ArrayBuffer) bytes = value;
  else if (ArrayBuffer.isView(value)) bytes = value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
  else bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

function crc16CcittFalse(text) {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(text)) {
    crc ^= byte << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc;
}

function base64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

async function encodeSms(logicalPayload) {
  const payload = new TextEncoder().encode(logicalPayload);
  if (payload.length > 1152) throw new Error("SMS payload exceeds the 12-segment size limit.");
  const messageId = (await digestHex(payload)).slice(0, 12);
  const chunks = [];
  for (let index = 0; index < payload.length; index += 96) {
    chunks.push(payload.slice(index, index + 96));
  }
  const type = logicalPayload.startsWith("R|") ? "R" : "S";
  return chunks.map((chunk, part) => {
    const encoded = base64Url(chunk);
    const crc = crc16CcittFalse(encoded).toString(16).toUpperCase().padStart(4, "0");
    const frame = `${type}|${messageId}|${String(part).padStart(2, "0")}/${String(chunks.length).padStart(2, "0")}|${crc}|${encoded}`;
    if (frame.length > 160) throw new Error("Generated SMS segment exceeds 160 characters.");
    return frame;
  });
}

function withLogicalCrc(prefix) {
  return `${prefix}|${crc16CcittFalse(prefix).toString(16).toUpperCase().padStart(4, "0")}`;
}

function setConnectionStatus(online, text) {
  state.apiOnline = online;
  $("#connection-indicator").classList.toggle("is-online", online);
  $("#connection-indicator").classList.toggle("is-offline", !online);
  $("#connection-label").textContent = text;
}

function apiUrl(path) {
  return `${APP_CONFIG.apiBaseUrl.replace(/\/+$/, "")}${path}`;
}

function tokenHeaders() {
  const token = sessionStorage.getItem("vigil.observerToken");
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function apiFetch(path, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(apiUrl(path), {
      ...options,
      headers: { ...tokenHeaders(), ...(options.headers || {}) },
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.detail || `Server returned HTTP ${response.status}`);
    }
    return response;
  } finally {
    clearTimeout(timeout);
  }
}

function makeOption(value, label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function setSelect(select, items, placeholder, labelKey = "name") {
  select.replaceChildren(makeOption("", placeholder));
  for (const item of items) {
    const suffix = Number(item.is_demo) === 1 ? " · DEMO ONLY" : "";
    const option = makeOption(item.code, `${item[labelKey]}${suffix}`);
    if (item.registered_voters !== undefined) option.dataset.registeredVoters = String(item.registered_voters);
    select.append(option);
  }
  select.disabled = items.length === 0;
}

function demoRows(level, parentCode = "") {
  const rows = DEMO_GEOGRAPHY;
  if (level === "states") return STATES;
  if (level === "lgas") return rows.filter((row) => row.state_code === parentCode).map((row) => ({ code: row.lga_code, name: row.lga_name, is_demo: 1 })).filter((item, index, list) => list.findIndex((entry) => entry.code === item.code) === index);
  if (level === "wards") return rows.filter((row) => row.lga_code === parentCode).map((row) => ({ code: row.ward_code, name: row.ward_name, is_demo: 1 })).filter((item, index, list) => list.findIndex((entry) => entry.code === item.code) === index);
  return rows.filter((row) => row.ward_code === parentCode).map((row) => ({ code: row.polling_unit_code, name: row.polling_unit_name, registered_voters: row.registered_voters, is_demo: 1 }));
}

async function fetchGeography(params = {}) {
  const search = new URLSearchParams(params);
  const query = search.toString();
  try {
    const response = await apiFetch(`${API_PREFIX}/geography${query ? `?${query}` : ""}`);
    const data = await response.json();
    if (!state.geography.length) state.geography = data.states || [];
    return data;
  } catch {
    setConnectionStatus(false, "Offline · local demo data");
    $("#demo-banner").hidden = false;
    return {
      states: state.geography.length ? state.geography : STATES,
      lgas: params.state_code ? demoRows("lgas", params.state_code) : [],
      wards: params.lga_code ? demoRows("wards", params.lga_code) : [],
      polling_units: params.ward_code ? demoRows("polling_units", params.ward_code) : [],
    };
  }
}

async function loadStates() {
  const data = await fetchGeography();
  state.geography = data.states || STATES;
  setSelect($("#state-select"), state.geography, "Choose a state or FCT");
}

async function onStateChange() {
  const stateCode = $("#state-select").value;
  setSelect($("#lga-select"), [], "Select a state first");
  setSelect($("#ward-select"), [], "Select an LGA first");
  setSelect($("#pu-select"), [], "Select a ward first");
  clearPuInfo();
  if (!stateCode) return;
  const data = await fetchGeography({ state_code: stateCode });
  setSelect($("#lga-select"), data.lgas || [], "Choose an LGA");
}

async function onLgaChange() {
  const lgaCode = $("#lga-select").value;
  setSelect($("#ward-select"), [], "Select an LGA first");
  setSelect($("#pu-select"), [], "Select a ward first");
  clearPuInfo();
  if (!lgaCode) return;
  const data = await fetchGeography({ lga_code: lgaCode });
  setSelect($("#ward-select"), data.wards || [], "Choose a ward");
}

async function onWardChange() {
  const wardCode = $("#ward-select").value;
  setSelect($("#pu-select"), [], "Select a ward first");
  clearPuInfo();
  if (!wardCode) return;
  const data = await fetchGeography({ ward_code: wardCode });
  setSelect($("#pu-select"), data.polling_units || [], "Choose a polling unit");
}

function clearPuInfo() {
  $("#registered-count").textContent = "Select a polling unit to load its registered-voter limit.";
  $("#demo-location-note").hidden = true;
  $("#submit-result").disabled = true;
  validateMath();
}

async function onPuChange() {
  const puCode = $("#pu-select").value;
  if (!puCode) {
    clearPuInfo();
    return;
  }
  let rows = [];
  try {
    const data = await (await apiFetch(`${API_PREFIX}/geography?ward_code=${encodeURIComponent($("#ward-select").value)}`)).json();
    rows = data.polling_units || [];
  } catch {
    rows = demoRows("polling_units", $("#ward-select").value);
  }
  const selected = rows.find((row) => row.code === puCode);
  if (!selected) {
    clearPuInfo();
    $("#registered-count").textContent = "Could not load this polling unit. Refresh geography and try again.";
    return;
  }
  $("#registered-count").textContent = `Registered voters in dataset: ${Number(selected.registered_voters).toLocaleString()}`;
  $("#demo-location-note").hidden = Number(selected.is_demo) !== 1;
  if (Number(selected.is_demo) === 1) $("#demo-banner").hidden = false;
  validateMath();
}

function readCount(selector) {
  const value = $(selector).value.trim();
  if (value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function currentPuRegistered() {
  const code = $("#pu-select").value;
  const demo = demoRows("polling_units", $("#ward-select").value).find((row) => row.polling_unit_code === code);
  if (demo) return demo.registered_voters;
  const option = $("#pu-select").selectedOptions[0];
  return Number(option?.dataset.registeredVoters || 0) || null;
}

function validateMath() {
  const accredited = readCount("#accredited");
  const valid = readCount("#valid-votes");
  const rejected = readCount("#rejected-votes");
  const registered = currentPuRegistered();
  const party = PARTY_INPUTS.map(readCount);
  const message = $("#math-status");
  let error = "";
  if (!$("#pu-select").value || !registered) error = "Choose a polling unit before entering a report.";
  else if ([accredited, valid, rejected, ...party].some((value) => value === null)) error = "Enter non-negative whole numbers in all vote fields.";
  else if (accredited > registered) error = "Hard stop: accredited voters exceed registered voters for this unit.";
  else if (valid + rejected > accredited) error = "Hard stop: valid plus rejected votes exceed accredited voters.";
  else if (party.reduce((sum, value) => sum + value, 0) !== valid) error = "Hard stop: party totals must equal valid votes.";
  else if ($("#location-consent").checked && !state.gps) error = "Location sharing is selected; capture GPS or uncheck location sharing.";
  message.textContent = error || "Counts are mathematically consistent. This does not verify the source or authenticity.";
  message.classList.toggle("is-valid", !error);
  message.classList.toggle("is-invalid", Boolean(error));
  const canSubmit = !error && $("#demo-consent").checked;
  $("#submit-result").disabled = !canSubmit;
  return { valid: !error, registered, accredited, validVotes: valid, rejected, party };
}

function captureLocation(callback) {
  if (!navigator.geolocation) {
    callback(new Error("Location services are unavailable in this browser."));
    return;
  }
  navigator.geolocation.getCurrentPosition(
    (position) => callback(null, {
      latitude: Number(position.coords.latitude.toFixed(6)),
      longitude: Number(position.coords.longitude.toFixed(6)),
      accuracy_m: Math.round(position.coords.accuracy),
      captured_at: new Date().toISOString(),
    }),
    (error) => callback(new Error(error.message || "Location permission was not granted.")),
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 },
  );
}

function selectedLocation() {
  return {
    state_code: $("#state-select").value,
    lga_code: $("#lga-select").value,
    ward_code: $("#ward-select").value,
    polling_unit_code: $("#pu-select").value,
  };
}

async function buildResultRecord(math) {
  const submissionId = crypto.randomUUID().replaceAll("-", "");
  const body = {
    submission_id: submissionId,
    election_id: "DEMO-ELECTION",
    polling_unit_code: $("#pu-select").value,
    observer_id: state.observerId,
    registered_voters: math.registered,
    accredited_voters: math.accredited,
    valid_votes: math.validVotes,
    rejected_votes: math.rejected,
    tallies: Object.fromEntries(PARTY_CODES.map((party, index) => [party, math.party[index]])),
    photo_sha256: state.photoHash,
    latitude: $("#location-consent").checked && state.gps ? state.gps.latitude : null,
    longitude: $("#location-consent").checked && state.gps ? state.gps.longitude : null,
    captured_at: new Date().toISOString(),
  };
  const recordHash = await digestHex(stableStringify(body));
  return { ...body, record_sha256: recordHash };
}

async function encodeResultSms(record) {
  const counts = [
    record.registered_voters,
    record.accredited_voters,
    record.valid_votes,
    record.rejected_votes,
  ];
  const tally = Object.entries(record.tallies)
    .filter(([, value]) => value > 0)
    .map(([code, value]) => `${code}:${value}`)
    .join(",") || "-";
  const prefix = [
    "R", "1", record.submission_id, record.election_id,
    record.polling_unit_code, record.observer_id, ...counts, tally,
  ].join("|");
  return encodeSms(withLogicalCrc(prefix));
}

async function postResult(record) {
  const payload = {
    submission_id: record.submission_id,
    election_id: record.election_id,
    polling_unit_code: record.polling_unit_code,
    observer_id: record.observer_id,
    accredited_voters: record.accredited_voters,
    valid_votes: record.valid_votes,
    rejected_votes: record.rejected_votes,
    tallies: record.tallies,
    photo_sha256: record.photo_sha256,
    latitude: record.latitude,
    longitude: record.longitude,
    captured_at: record.captured_at,
    record_sha256: record.record_sha256,
  };
  const response = await apiFetch(`${API_PREFIX}/results`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return response.json();
}

async function refreshQueueBadge() {
  try {
    const items = await getQueueItems();
    state.pendingCount = items.filter((item) => item.status !== "synced").length;
    $("#queue-badge").textContent = `${state.pendingCount} pending sync`;
    $("#sos-nav-count").textContent = String(items.filter((item) => item.type === "sos").length);
  } catch (error) {
    showRuntime(`Offline storage error: ${error.message}`);
  }
}

function showRuntime(message) {
  const banner = $("#runtime-banner");
  banner.textContent = message;
  banner.hidden = false;
}

function setSmsControls(prefix, frames, readableSms = null) {
  const joined = frames.join("\n");
  const textAreaId = prefix === "result" ? "result-sms-output" : "sos-sms-output";
  $(`#${textAreaId}`).value = joined;
  const copyButton = $(`#copy-${prefix}-sms`);
  const openButton = $(`#open-${prefix}-sms`);
  let nextPart = 0;
  const currentFrame = () => frames[nextPart % frames.length];
  const updateControls = () => {
    copyButton.textContent = `Copy part ${(nextPart % frames.length) + 1}/${frames.length}`;
    const partLabel = `${(nextPart % frames.length) + 1}/${frames.length}`;
    openButton.textContent = readableSms
      ? nextPart === 0 ? `Open alert SMS · code ${partLabel}` : `Open code SMS · ${partLabel}`
      : `Open SMS app ${partLabel}`;
    const smsBody = readableSms
      ? nextPart === 0
        ? `${readableSms}\nMachine code part ${partLabel}: ${currentFrame()}`
        : `Machine code part ${partLabel}: ${currentFrame()}`
      : currentFrame();
    openButton.href = `sms:?body=${encodeURIComponent(smsBody)}`;
  };
  updateControls();
  copyButton.onclick = async () => {
    try {
      await navigator.clipboard.writeText(currentFrame());
      showRuntime(`SMS part ${(nextPart % frames.length) + 1} of ${frames.length} copied. Send each part as a separate SMS.`);
      nextPart += 1;
      updateControls();
    } catch {
      $(`#${textAreaId}`).focus();
      $(`#${textAreaId}`).setSelectionRange(0, currentFrame().length);
      showRuntime("Copy unavailable. The current SMS part is selected for manual copying.");
    }
  };
  openButton.onclick = (event) => {
    event.preventDefault();
    const partLabel = `${(nextPart % frames.length) + 1}/${frames.length}`;
    const body = readableSms
      ? nextPart === 0
        ? `${readableSms}\nMachine code part ${partLabel}: ${currentFrame()}`
        : `Machine code part ${partLabel}: ${currentFrame()}`
      : currentFrame();
    const smsUrl = `sms:?body=${encodeURIComponent(body)}`;
    nextPart += 1;
    updateControls();
    location.href = smsUrl;
  };
}

async function submitResult(event) {
  event.preventDefault();
  const math = validateMath();
  if (!math.valid || !$("#demo-consent").checked) return;
  if ($("#location-consent").checked && !state.gps) {
    showRuntime("Location sharing is selected but no location was captured. Allow location access or uncheck location sharing.");
    return;
  }
  $("#submit-result").disabled = true;
  try {
    const record = await buildResultRecord(math);
    const frames = await encodeResultSms(record);
    const item = {
      id: record.submission_id,
      type: "result",
      status: "pending",
      created_at: record.captured_at,
      record,
      photo: state.photo,
      sms: frames,
    };
    await putQueueItem(item);
    $("#sms-panel").hidden = false;
    $("#result-queue-status").textContent = "pending / unverified";
    $("#sync-detail").textContent = "Saved locally first. Attempting an optional server sync; server acceptance remains unverified.";
    setSmsControls("result", frames);
    await refreshQueueBadge();
    try {
      const response = await postResult(record);
      item.server_status = response.status;
      item.trust_status = response.trust_status || "UNVERIFIED_PUBLIC";
      if (["received_unverified", "duplicate", "flagged", "disputed"].includes(response.status)) {
        item.status = "synced";
        await putQueueItem(item);
        const flagged = ["flagged", "disputed"].includes(response.status);
        $("#result-queue-status").textContent = flagged
          ? "flagged for review"
          : "server received · not verified";
        $("#sync-detail").textContent = flagged
          ? `Server accepted the report as ${response.status} for review. It is not independently verified.`
          : `Server received the report as ${item.trust_status}. It is not independently verified.`;
      } else {
        $("#sync-detail").textContent = `Server response: ${response.status || "flagged"}; retained locally for review.`;
      }
    } catch (error) {
      $("#sync-detail").textContent = `Server unavailable (${error.message}). Report remains in the local sync queue.`;
      $("#result-queue-status").textContent = "pending · stored locally";
      setConnectionStatus(false, "Offline · queued locally");
    }
    await refreshQueueBadge();
    await loadDashboard();
  } catch (error) {
    showRuntime(`Could not save report: ${error.message}`);
  } finally {
    validateMath();
  }
}

function severityName(value) {
  return ["", "Low", "Guarded", "Serious", "High", "Critical"][Number(value)];
}

function requestSosLocation(shouldInclude) {
  return new Promise((resolve) => {
    if (!shouldInclude) return resolve(null);
    captureLocation((error, locationData) => {
      if (error) {
        showRuntime(`Location not included: ${error.message}`);
        resolve(null);
      } else {
        resolve(locationData);
      }
    });
  });
}

async function createSos() {
  const severity = Number($("#severity").value);
  const locationData = await requestSosLocation($("#sos-location-consent").checked);
  const alertId = crypto.randomUUID().replaceAll("-", "");
  const timestamp = Date.now();
  const threatType = $("#threat-type").value;
  const threatLabel = $("#threat-type").selectedOptions[0]?.textContent || threatType.replaceAll("_", " ");
  const puCode = $("#pu-select").value || "GENERAL-GPS";
  const logical = withLogicalCrc([
    "S", "2", alertId, state.observerId,
    locationData ? Math.round(locationData.latitude * 1_000_000) : -90000001,
    locationData ? Math.round(locationData.longitude * 1_000_000) : -180000001,
    threatType,
    severity >= 5 ? "critical" : severity >= 4 ? "high" : severity >= 3 ? "medium" : "low",
    timestamp,
  ].join("|"));
  const frames = await encodeSms(logical);
  const item = {
    id: alertId,
    type: "sos",
    status: "pending",
    auth_status: "UNVERIFIED_LOCAL",
    created_at: new Date(timestamp).toISOString(),
    threat_type: threatType,
    severity,
    location: locationData,
    pu_code: puCode,
    sms: frames,
  };
  await putQueueItem(item);
  $("#sos-result").hidden = false;
  $("#sos-trust").textContent = `${item.auth_status} · pending review`;
  const coordinates = locationData
    ? `${locationData.latitude.toFixed(6)},${locationData.longitude.toFixed(6)}`
    : null;
  const mapUrl = coordinates ? `https://maps.google.com/?q=${coordinates}` : null;
  $("#sos-detail").textContent = "Saved on this device. This app does not dispatch emergency services.";
  $("#sos-map-detail").replaceChildren();
  if (coordinates && mapUrl) {
    const locationText = document.createTextNode(`GPS ${coordinates} · `);
    const mapLink = document.createElement("a");
    mapLink.href = mapUrl;
    mapLink.target = "_blank";
    mapLink.rel = "noopener noreferrer";
    mapLink.textContent = "Open map";
    $("#sos-map-detail").append(locationText, mapLink);
  } else {
    $("#sos-map-detail").textContent = "GPS location was not shared.";
  }
  const humanMessage = [
    `VIGIL SAFETY ALERT: ${threatLabel}.`,
    `Location: ${coordinates || "not shared"}.`,
    mapUrl ? `Map: ${mapUrl}` : "",
    `Context: ${puCode}. Severity: ${severity}/5. Alert: ${alertId}.`,
  ].filter(Boolean).join("\n");
  state.latestSosShareText = `${humanMessage}\nMachine code: ${frames.join(" ")}`;
  setSmsControls("sos", frames, humanMessage);
  await refreshQueueBadge();
  try {
    const response = await apiFetch(`${API_PREFIX}/security/sos-alert`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        alert_id: alertId,
        observer_id: state.observerId,
        latitude: locationData?.latitude ?? null,
        longitude: locationData?.longitude ?? null,
        severity,
        captured_at_ms: timestamp,
        threat_type: threatType,
        pu_code: puCode,
      }),
    });
    const result = await response.json();
    item.server_status = result.status;
    item.auth_status = result.auth_status || item.auth_status;
    item.status = "synced";
    await putQueueItem(item);
    $("#sos-trust").textContent = `${item.auth_status} · ${result.status}`;
    $("#sos-detail").textContent = `Server response received (${result.status}); dispatch is not configured. This is not an emergency service.`;
  } catch (error) {
    $("#sos-detail").textContent = `Server unavailable (${error.message}). Alert remains local and is not dispatched.`;
    setConnectionStatus(false, "Offline · alert saved locally");
  }
}

function safeText(value) {
  return String(value ?? "");
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

const DEMO_DASHBOARD = {
  totals: { submission_count: 7, polling_units_reporting: 3, accredited_voters: 842, valid_votes: 791, rejected_votes: 16 },
  party_totals: { APC: 318, LP: 206, PDP: 224, NDC: 0, ADC: 0, APM: 0, PRP: 0, SDP: 0, OTH: 43 },
  flagged_anomalies: [
    { kind: "overvote", severity: "high", description: "DEMO ONLY — sample vote-count warning", polling_unit_code: "DEMO-PU-0002", created_at: new Date().toISOString() },
  ],
  active_threat_alerts: [
    { kind: "sos", severity: "warning", description: "DEMO ONLY — sample alert; no real event", threat_type: "highway_ambush_roadblock", latitude: 6.524, longitude: 3.379, recipient_count: 2, distance_band_km: [8, 15], auth_status: "UNVERIFIED_PUBLIC", created_at: new Date().toISOString() },
  ],
};

function renderAlertList(container, list, emptyText, danger = false) {
  container.replaceChildren();
  if (!list.length) {
    const empty = document.createElement("p");
    empty.className = "empty-list";
    empty.textContent = emptyText;
    container.append(empty);
    return;
  }
  for (const alert of list) {
    const row = document.createElement("div");
    row.className = `alert-row${danger ? " is-danger" : ""}`;
    const dot = document.createElement("span");
    dot.className = "alert-dot";
    const content = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${THREAT_LABELS[alert.threat_type] || safeText(alert.threat_type || alert.kind).replaceAll("_", " ")} · ${safeText(alert.severity)}`;
    const description = document.createElement("p");
    const rawDescription = safeText(alert.description);
    const threatPrefix = `${safeText(alert.threat_type)}; `;
    const alertDescription = rawDescription.startsWith(threatPrefix)
      ? rawDescription.slice(threatPrefix.length)
      : rawDescription;
    description.textContent = `${alertDescription}${alert.polling_unit_code ? ` · ${safeText(alert.polling_unit_code)}` : ""}${alert.auth_status ? ` · ${safeText(alert.auth_status)}` : ""}`;
    content.append(title, description);
    if (alert.kind === "sos") {
      const location = document.createElement("p");
      if (Number.isFinite(alert.latitude) && Number.isFinite(alert.longitude)) {
        const map = document.createElement("a");
        map.href = `https://maps.google.com/?q=${alert.latitude},${alert.longitude}`;
        map.target = "_blank";
        map.rel = "noopener noreferrer";
        map.textContent = `Approx. location ${Number(alert.latitude).toFixed(3)}, ${Number(alert.longitude).toFixed(3)} · Open map`;
        location.append(map);
      } else {
        location.textContent = "Location not shared.";
      }
      const distance = document.createElement("p");
      distance.textContent = alert.distance_band_km
        ? `${alert.recipient_count || 0} opted-in observer(s) queued within ${alert.distance_band_km[0]}–${alert.distance_band_km[1]} km of the reported location.`
        : "No opted-in responder distance match is available.";
      const advisory = document.createElement("strong");
      advisory.className = "avoid-area-advisory";
      advisory.textContent = "Avoid this area if safe. Confirm the warning with trusted local sources.";
      content.append(location, distance, advisory);
    }
    const time = document.createElement("time");
    time.textContent = alert.created_at ? new Date(alert.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
    row.append(dot, content, time);
    container.append(row);
  }
}

function renderDashboard(data, demo) {
  const totals = data.totals || {};
  $("#metric-reports").textContent = formatNumber(totals.submission_count);
  $("#metric-units").textContent = formatNumber(totals.polling_units_reporting);
  $("#metric-accredited").textContent = formatNumber(totals.accredited_voters);
  $("#metric-votes").textContent = formatNumber(Number(totals.valid_votes || 0) + Number(totals.rejected_votes || 0));
  $("#dashboard-source").textContent = demo ? "OFFLINE DEMO DATA — fictional figures" : "LIVE API DATA — includes unverified reports";
  $("#dashboard-notice").hidden = false;

  const partyGrid = $("#party-totals");
  partyGrid.replaceChildren();
  for (const party of PARTY_CODES) {
    const count = data.party_totals?.[party] || 0;
    const card = document.createElement("div");
    card.className = "party-total";
    const name = document.createElement("strong");
    name.textContent = party;
    const value = document.createElement("span");
    value.textContent = formatNumber(count);
    card.append(name, value);
    partyGrid.append(card);
  }

  renderAlertList($("#anomaly-list"), data.flagged_anomalies || [], "No flagged anomalies returned.", true);
  renderAlertList($("#threat-list"), data.active_threat_alerts || [], "No active security alerts returned.", true);
  $("#anomaly-count").textContent = String((data.flagged_anomalies || []).length);
  $("#threat-count").textContent = String((data.active_threat_alerts || []).length);
}

function getTrustedContacts() {
  const saved = localStorage.getItem("vigil.trustedContacts");
  if (!saved) return ["", "", ""];
  const contacts = JSON.parse(saved);
  if (!Array.isArray(contacts) || contacts.length > 3 || contacts.some((value) => typeof value !== "string")) {
    throw new Error("Saved trusted-contact data is invalid. Clear it in browser storage and save contacts again.");
  }
  return [...contacts, "", ""].slice(0, 3);
}

function renderTrustedContactActions(contacts) {
  const container = $("#saved-contact-actions");
  container.replaceChildren();
  contacts.filter(Boolean).forEach((number, index) => {
    const link = document.createElement("a");
    link.className = "button button-secondary";
    link.href = `tel:${number.replace(/[^\d+]/g, "")}`;
    link.textContent = `Call trusted contact ${index + 1}`;
    container.append(link);
  });
  if (!contacts.some(Boolean)) {
    const message = document.createElement("p");
    message.className = "modal-help";
    message.textContent = "No trusted contacts saved on this device.";
    container.append(message);
  }
}

function loadTrustedContacts() {
  const contacts = getTrustedContacts();
  contacts.forEach((number, index) => {
    $(`#trusted-contact-${index + 1}`).value = number;
  });
  renderTrustedContactActions(contacts);
}

function saveTrustedContacts() {
  const contacts = [1, 2, 3].map((index) => $(`#trusted-contact-${index}`).value.trim());
  const phonePattern = /^\+?[0-9][0-9 ()-]{5,22}$/;
  const invalid = contacts.find((number) => number && !phonePattern.test(number));
  if (invalid) {
    $("#settings-status").textContent = "Enter each contact as a phone number with digits and optional +, spaces, parentheses, or hyphens.";
    return;
  }
  localStorage.setItem("vigil.trustedContacts", JSON.stringify(contacts));
  renderTrustedContactActions(contacts);
  $("#settings-status").textContent = "Trusted contacts saved on this device only.";
}

async function shareSosAlert() {
  const text = state.latestSosShareText;
  if (!text) {
    showRuntime("Prepare an alert before sharing it.");
    return;
  }
  try {
    if (!navigator.share) throw new Error("System sharing is not available.");
    await navigator.share({ title: "VIGIL safety alert", text });
  } catch (error) {
    if (error.name === "AbortError") return;
    try {
      await navigator.clipboard.writeText(text);
      showRuntime("Alert details copied. Paste them into a message to trusted contacts or responders.");
    } catch (clipboardError) {
      showRuntime(`Could not share or copy alert: ${clipboardError.message}`);
    }
  }
}

async function loadDashboard() {
  try {
    const data = await (await apiFetch(`${API_PREFIX}/dashboard`)).json();
    renderDashboard(data, false);
    setConnectionStatus(true, "Connected · unverified data");
  } catch {
    renderDashboard(DEMO_DASHBOARD, true);
    setConnectionStatus(false, "Offline · demo dashboard");
  }
}

async function testApi() {
  $("#settings-status").textContent = "Testing connection…";
  const candidate = $("#api-url").value.trim().replace(/\/+$/, "");
  if (!candidate) {
    $("#settings-status").textContent = "Enter a backend URL.";
    return;
  }
  try {
    const response = await fetch(`${candidate}/health`, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    $("#settings-status").textContent = "Connection succeeded.";
  } catch (error) {
    $("#settings-status").textContent = `Not reachable: ${error.message}. Offline demo/queue mode remains available.`;
  }
}

function validateApiUrl(value) {
  const url = new URL(value);
  const localHttp = ["localhost", "127.0.0.1"].includes(url.hostname) && url.protocol === "http:";
  if (url.protocol !== "https:" && !localHttp) {
    throw new Error("Use HTTPS, except for localhost testing.");
  }
  if (url.username || url.password || url.search || url.hash) {
    throw new Error("URL cannot include credentials, query strings, or fragments.");
  }
  return url.origin;
}

async function saveSettings() {
  try {
    const candidate = validateApiUrl($("#api-url").value.trim());
    const token = $("#observer-token").value.trim();
    const enrolledId = $("#observer-id-input").value.trim();
    if (token && !enrolledId) throw new Error("Enter the observer ID associated with this session token.");
    APP_CONFIG.apiBaseUrl = candidate;
    localStorage.setItem("vigil.apiBaseUrl", candidate);
    if (token) {
      sessionStorage.setItem("vigil.observerToken", token);
      sessionStorage.setItem("vigil.sessionObserverId", enrolledId);
      state.observerId = enrolledId;
      $("#observer-display").textContent = enrolledId;
      $("#observer-trust").textContent = "SESSION TOKEN · NOT VERIFIED";
    } else {
      sessionStorage.removeItem("vigil.observerToken");
      sessionStorage.removeItem("vigil.sessionObserverId");
      state.observerId = getOrCreateObserverId();
      $("#observer-display").textContent = "Local observer";
      $("#observer-trust").textContent = "UNVERIFIED DEVICE";
    }
    $("#observer-token").value = "";
    $("#observer-id-input").value = "";
    $("#settings-status").textContent = "Settings saved for this browser session/device.";
    await loadStates();
    await loadDashboard();
  } catch (error) {
    $("#settings-status").textContent = error.message;
  }
}

async function hashPin(pin) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations: 150000, hash: "SHA-256" },
    key,
    256,
  );
  return {
    salt: Array.from(salt, (byte) => byte.toString(16).padStart(2, "0")).join(""),
    hash: await digestHex(bits),
  };
}

async function savePin() {
  const pin = $("#pin-input").value;
  const duressPin = $("#duress-pin-input").value;
  if (!/^[0-9]{6,12}$/.test(pin) || !/^[0-9]{6,12}$/.test(duressPin)) {
    $("#pin-status").textContent = "Both PINs must contain 6–12 digits.";
    return;
  }
  if (pin === duressPin) {
    $("#pin-status").textContent = "Choose two different PINs.";
    return;
  }
  const pinRecord = {
    private: await hashPin(pin),
    duress: await hashPin(duressPin),
  };
  localStorage.setItem("vigil.pinRecord", JSON.stringify(pinRecord));
  $("#duress-setup").textContent = "Lock VIGIL now";
  $("#pin-input").value = "";
  $("#duress-pin-input").value = "";
  $("#pin-status").textContent = "Privacy PIN set on this device.";
  setTimeout(() => $("#pin-dialog").close(), 500);
}

async function unlockPrivacyScreen() {
  const stored = JSON.parse(localStorage.getItem("vigil.pinRecord") || "null");
  const enteredPin = $("#unlock-pin").value;
  const privatePin = stored?.private || stored;
  if (privatePin && await verifyPin(enteredPin, privatePin)) {
    $("#privacy-screen").hidden = true;
    $("#privacy-screen").classList.remove("is-duress");
    $("#privacy-title").textContent = "VIGIL is locked";
    $("#privacy-message").textContent = "Local screen privacy only. Data remains on this device.";
    $("#unlock-controls").hidden = false;
    $("#unlock-pin").value = "";
    return;
  }
  if (stored?.duress && await verifyPin(enteredPin, stored.duress)) {
    $("#privacy-screen").classList.add("is-duress");
    $("#privacy-title").textContent = "Welcome";
    $("#privacy-message").textContent = "This browser is ready for first use.";
    $("#unlock-controls").hidden = true;
    $("#unlock-pin").value = "";
    return;
  }
  {
    $("#unlock-status").textContent = "Incorrect PIN.";
    $("#unlock-pin").value = "";
  }
}

async function syncPendingQueue() {
  if (!navigator.onLine || !state.apiOnline) return;
  const items = await getQueueItems();
  let updated = false;
  for (const item of items.filter((entry) => entry.type === "result" && entry.status !== "synced")) {
    try {
      const response = await postResult(item.record);
      if (["received_unverified", "duplicate", "flagged", "disputed"].includes(response.status)) {
        item.status = "synced";
        item.server_status = response.status;
        item.trust_status = response.trust_status || "UNVERIFIED_PUBLIC";
        await putQueueItem(item);
        updated = true;
      }
    } catch {
      break;
    }
  }
  await refreshQueueBadge();
}

function setTab(tab) {
  state.currentTab = tab;
  $$(".view-panel").forEach((panel) => {
    const active = panel.dataset.view === tab;
    panel.classList.toggle("is-visible", active);
    panel.hidden = !active;
  });
  $$("[data-tab]").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
  if (tab === "dashboard") loadDashboard();
}

function bindEvents() {
  $("#state-select").addEventListener("change", onStateChange);
  $("#lga-select").addEventListener("change", onLgaChange);
  $("#ward-select").addEventListener("change", onWardChange);
  $("#pu-select").addEventListener("change", onPuChange);
  ["#accredited", "#valid-votes", "#rejected-votes", ...PARTY_INPUTS, "#demo-consent"].forEach((selector) => {
    $(selector).addEventListener("input", validateMath);
    $(selector).addEventListener("change", validateMath);
  });
  $("#result-form").addEventListener("submit", submitResult);
  $("#result-photo").addEventListener("change", async (event) => {
    const file = event.target.files?.[0] || null;
    state.photo = file;
    state.photoHash = file ? await digestHex(file) : null;
    $("#photo-status").textContent = file ? `${file.name} · ${file.size.toLocaleString()} bytes · SHA-256 ${state.photoHash.slice(0, 16)}…` : "No photo selected.";
  });
  $("#capture-gps").addEventListener("click", () => {
    $("#gps-status").textContent = "Requesting location permission…";
    captureLocation((error, locationData) => {
      if (error) {
        state.gps = null;
        $("#gps-status").textContent = `Location unavailable: ${error.message}`;
      } else {
        state.gps = locationData;
        $("#gps-status").textContent = `Captured · ±${locationData.accuracy_m} m. Included only if the consent box is checked.`;
      }
    });
  });
  $("#location-consent").addEventListener("change", () => {
    if ($("#location-consent").checked && !state.gps) {
      $("#gps-status").textContent = "Requesting location permission…";
      captureLocation((error, locationData) => {
        if (error) {
          state.gps = null;
          $("#gps-status").textContent = `Location unavailable: ${error.message}`;
          showRuntime("Location was not captured. Allow location access or uncheck location sharing.");
        } else {
          state.gps = locationData;
          $("#gps-status").textContent = `Captured · ±${locationData.accuracy_m} m. Included only with consent.`;
        }
        validateMath();
      });
    }
    validateMath();
  });
  $("#severity").addEventListener("input", () => {
    $("#severity-value").textContent = `${$("#severity").value} — ${severityName($("#severity").value)}`;
  });
  $("#panic-button").addEventListener("click", () => $("#confirm-sos-dialog").showModal());
  $("#share-sos-alert").addEventListener("click", shareSosAlert);
  $("#cancel-sos").addEventListener("click", () => $("#confirm-sos-dialog").close());
  $("#confirm-sos").addEventListener("click", async () => {
    $("#confirm-sos-dialog").close();
    try { await createSos(); } catch (error) { showRuntime(`Could not save alert: ${error.message}`); }
  });
  $$("[data-tab]").forEach((button) => button.addEventListener("click", () => setTab(button.dataset.tab)));
  $("#settings-open").addEventListener("click", () => {
    $("#api-url").value = APP_CONFIG.apiBaseUrl;
    try {
      loadTrustedContacts();
    } catch (error) {
      $("#settings-status").textContent = error.message;
    }
    $("#settings-dialog").showModal();
  });
  $("#save-contacts").addEventListener("click", saveTrustedContacts);
  $("#test-api").addEventListener("click", testApi);
  $("#save-settings").addEventListener("click", saveSettings);
  $("#refresh-dashboard").addEventListener("click", loadDashboard);
  $("#duress-setup").addEventListener("click", () => {
    if (localStorage.getItem("vigil.pinRecord")) {
      $("#privacy-screen").hidden = false;
      $("#unlock-pin").focus();
    } else {
      $("#pin-title").textContent = "Set privacy PIN";
      $("#pin-dialog").showModal();
    }
  });
  $("#cancel-pin").addEventListener("click", () => $("#pin-dialog").close());
  $("#save-pin").addEventListener("click", savePin);
  $("#unlock-app").addEventListener("click", unlockPrivacyScreen);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("#privacy-screen").hidden && localStorage.getItem("vigil.pinRecord")) {
      event.preventDefault();
    }
  });
}

async function checkApi() {
  try {
    const response = await apiFetch("/health", {}, 3500);
    const health = await response.json();
    setConnectionStatus(true, `Connected · ${health.storage || "API"}`);
  } catch {
    setConnectionStatus(false, "Offline · local queue ready");
  }
}

async function init() {
  bindEvents();
  if (localStorage.getItem("vigil.pinRecord")) {
    $("#duress-setup").textContent = "Lock VIGIL now";
    $("#privacy-screen").hidden = false;
    $("#unlock-pin").focus();
  }
  if (!crypto?.subtle || !crypto?.randomUUID || !indexedDB) {
    showRuntime("This browser lacks secure Web Crypto or IndexedDB. Use a current browser on HTTPS or localhost.");
    $("#submit-result").disabled = true;
    return;
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch(() => showRuntime("Offline shell could not be installed; online functions may still work."));
  }
  await checkApi();
  await loadStates();
  await refreshQueueBadge();
  await loadDashboard();
  await syncPendingQueue();
  window.addEventListener("online", async () => {
    await checkApi();
    await loadStates();
    await syncPendingQueue();
  });
  window.addEventListener("offline", () => setConnectionStatus(false, "Offline · local queue ready"));
}

init().catch((error) => showRuntime(`Startup error: ${error.message}`));
