"use strict";

function getAdminApiBase() {
  const saved = localStorage.getItem("vigil.apiBaseUrl");
  const url = new URL(saved || "https://vigil-uzoa.onrender.com");
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  const isLocalHttp = url.protocol === "http:" && localHosts.has(url.hostname);
  if ((!isLocalHttp && url.protocol !== "https:") || url.username || url.password || url.search || url.hash) {
    throw new Error("Admin API must use HTTPS (HTTP is allowed only on localhost) and cannot contain credentials, query strings, or fragments.");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

let ADMIN_API_BASE = "";
let ADMIN_API_CONFIGURATION_ERROR = "";
try {
  ADMIN_API_BASE = getAdminApiBase();
} catch (error) {
  ADMIN_API_CONFIGURATION_ERROR = error.message;
}
const ADMIN_API_ROOT = `${ADMIN_API_BASE}/api/v1`;
const ADMIN_TOKEN_KEY = "vigil.adminToken";
const $ = (selector) => document.querySelector(selector);
let adminMediaUrls = [];

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function adminToken() {
  return sessionStorage.getItem(ADMIN_TOKEN_KEY) || "";
}

async function requestAdmin(path, options = {}) {
  if (ADMIN_API_CONFIGURATION_ERROR) throw new Error(ADMIN_API_CONFIGURATION_ERROR);
  const response = await fetch(`${ADMIN_API_ROOT}${path}`, {
    ...options,
    headers: {
      ...(options.headers || {}),
      "X-Admin-Token": adminToken(),
    },
    cache: "no-store",
  });
  if (response.status === 401 || response.status === 403 || response.status === 503) {
    if (response.status !== 503) clearAdminSession();
  }
  const isJson = response.headers.get("content-type")?.includes("application/json");
  const data = isJson ? await response.json() : {};
  if (!response.ok) {
    throw new Error(typeof data.detail === "string" ? data.detail : `Server returned HTTP ${response.status}`);
  }
  return data;
}

function clearMediaUrls() {
  for (const url of adminMediaUrls) URL.revokeObjectURL(url);
  adminMediaUrls = [];
}

function clearAdminSession() {
  sessionStorage.removeItem(ADMIN_TOKEN_KEY);
  clearMediaUrls();
  $("#admin-workspace").hidden = true;
  $("#admin-login-panel").hidden = false;
  $("#admin-sign-out").hidden = true;
  $("#admin-api-status").textContent = "Not authenticated";
  $("#admin-login-status").textContent = "Signed out.";
}

function setAuthenticated() {
  $("#admin-workspace").hidden = false;
  $("#admin-login-panel").hidden = true;
  $("#admin-sign-out").hidden = false;
  $("#admin-api-status").textContent = "Admin API authenticated";
}

function reportCard(report) {
  const card = element("article", "moderation-report admin-report-card");
  const byline = element(
    "p",
    "eyebrow",
    `${report.category.replaceAll("_", " ")} · contributor ${report.contributor_id} · ${report.country_code || ""}`,
  );
  card.append(byline, element("h3", "", report.title));
  card.append(element("p", "post-text", report.description));
  card.append(element("p", "admin-report-location", [
    report.country_name,
    report.location_label || "Location not labeled",
    report.latitude !== null && report.longitude !== null ? `GPS ${report.latitude}, ${report.longitude}` : "No GPS coordinates",
  ].filter(Boolean).join(" · ")));
  card.append(element("p", "admin-media-hash", `Report SHA-256 · ${report.report_sha256}`));
  if (report.media_sha256) card.append(element("p", "admin-media-hash", `Media SHA-256 · ${report.media_sha256}`));
  card.append(element("p", "admin-report-location", `Capture time (device supplied): ${report.captured_at} · received: ${report.created_at}`));

  const captureMode = report.capture_mode || report.device_metadata?.capture_mode || "UNVERIFIED_UPLOAD";
  card.append(element("span", "origin-tag", captureMode.replaceAll("_", " ")));

  const metadata = element("details", "report-metadata admin-report-metadata");
  const summary = element("summary", "", "Inspect device/capture metadata");
  metadata.append(summary, element("pre", "", JSON.stringify(report.device_metadata, null, 2)));
  card.append(metadata);

  if (report.media_sha256) {
    const previewStatus = element("p", "source-status", "Loading private media preview…");
    card.append(previewStatus);
    fetch(`${ADMIN_API_ROOT}/journalism/media/${encodeURIComponent(report.report_id)}`, {
      headers: { "X-Admin-Token": adminToken() },
      cache: "no-store",
    }).then(async (response) => {
      if (response.status === 401 || response.status === 403) clearAdminSession();
      if (!response.ok) throw new Error(`Private media preview unavailable (HTTP ${response.status})`);
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      adminMediaUrls.push(url);
      const media = report.media_type === "photo" ? element("img", "post-media") : element("video", "post-media");
      if (media instanceof HTMLImageElement) {
        media.src = url;
        media.alt = `Pending evidence from contributor ${report.contributor_id}`;
      } else {
        media.controls = true;
        media.playsInline = true;
        media.preload = "metadata";
        media.src = url;
      }
      previewStatus.replaceWith(media);
    }).catch((error) => {
      previewStatus.textContent = error.message;
    });
  }

  const form = element("form", "moderation-review-form");
  const noteLabel = element("label", "", "Reviewer note (required)");
  const note = element("textarea");
  note.minLength = 3;
  note.maxLength = 2000;
  note.required = true;
  noteLabel.append(note);
  const sanctionLabel = element("label", "", "Contributor action if rejecting");
  const sanction = element("select");
  [
    ["", "No account action"],
    ["WARN", "Warn"],
    ["SUSPEND", "Suspend"],
    ["BAN", "Permanently ban"],
  ].forEach(([value, label]) => {
    const option = element("option", "", label);
    option.value = value;
    sanction.append(option);
  });
  sanction.value = report.category === "CORRUPTION_INJUSTICE" ? "WARN" : "";
  sanctionLabel.append(sanction);
  const actions = element("div", "admin-actions");
  [
    ["VERIFIED_PUBLISHED", "Approve & publish", "button button-primary"],
    ["REJECTED_FORGERY", "Reject: suspected forgery", "button button-outline"],
    ["REJECTED_COPYRIGHT", "Reject: copyright", "button button-outline"],
  ].forEach(([status, label, className]) => {
    const button = element("button", className, label);
    button.type = "button";
    button.addEventListener("click", async () => {
      if (!form.reportValidity()) return;
      if (status === "VERIFIED_PUBLISHED" && !window.confirm("Publish this report after completing your human review?")) return;
      button.disabled = true;
      try {
        const result = await requestAdmin(`/admin/journalism/${encodeURIComponent(report.report_id)}/review`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moderation_status: status,
            reviewer_note: note.value.trim(),
            contributor_action: status === "VERIFIED_PUBLISHED" ? null : sanction.value || null,
          }),
        });
        $("#admin-action-status").textContent = result.notice || `Report reviewed as ${status}.`;
        await loadQueue();
      } catch (error) {
        $("#admin-action-status").textContent = `Review failed: ${error.message}`;
        if (adminToken()) button.disabled = false;
      }
    });
    actions.append(button);
  });
  form.append(noteLabel, sanctionLabel, actions);
  card.append(form);
  return card;
}

async function loadQueue() {
  if (!adminToken()) return;
  const queue = $("#admin-queue");
  clearMediaUrls();
  queue.replaceChildren(element("p", "feed-message", "Loading pending reports…"));
  try {
    const result = await requestAdmin("/admin/journalism/pending?limit=50");
    setAuthenticated();
    queue.replaceChildren();
    if (!result.reports?.length) {
      queue.append(element("p", "feed-message", "No pending reports."));
      return;
    }
    for (const report of result.reports) queue.append(reportCard(report));
  } catch (error) {
    queue.replaceChildren(element("p", "feed-message admin-api-error", `Could not load moderation queue: ${error.message}`));
    $("#admin-login-status").textContent = "Authentication failed. Check the token and backend configuration.";
  }
}

async function signIn(event) {
  event.preventDefault();
  const token = $("#admin-token").value.trim();
  $("#admin-token").value = "";
  if (!token) return;
  sessionStorage.setItem(ADMIN_TOKEN_KEY, token);
  $("#admin-login-status").textContent = "Verifying access with the server…";
  await loadQueue();
  if (adminToken()) $("#admin-login-status").textContent = "Admin session is active for this tab.";
}

async function moderateContributor(event) {
  event.preventDefault();
  try {
    const contributor = await requestAdmin(
      `/admin/contributors/${encodeURIComponent($("#admin-contributor-id").value.trim())}/moderate`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: $("#admin-contributor-action").value,
          reason: $("#admin-contributor-reason").value.trim(),
          restore_revenue_eligibility: $("#admin-restore-revenue").checked,
        }),
      },
    );
    $("#admin-action-status").textContent =
      `Action recorded. Contributor status: ${contributor.account_status}; warnings: ${contributor.warning_count}.`;
    $("#admin-contributor-form").reset();
  } catch (error) {
    $("#admin-action-status").textContent = `Contributor moderation failed: ${error.message}`;
  }
}

function bindEvents() {
  $("#admin-login-form").addEventListener("submit", signIn);
  $("#admin-contributor-form").addEventListener("submit", moderateContributor);
  $("#admin-refresh-queue").addEventListener("click", loadQueue);
  $("#admin-sign-out").addEventListener("click", clearAdminSession);
  window.addEventListener("pagehide", clearMediaUrls);
  window.addEventListener("storage", (event) => {
    if (event.key === ADMIN_TOKEN_KEY && !event.newValue) clearAdminSession();
  });
}

async function init() {
  bindEvents();
  $("#admin-api-target").textContent = ADMIN_API_CONFIGURATION_ERROR || `${ADMIN_API_ROOT}/admin/*`;
  if (ADMIN_API_CONFIGURATION_ERROR) {
    $("#admin-api-status").textContent = "Unsafe API configuration";
    $("#admin-login-status").textContent = ADMIN_API_CONFIGURATION_ERROR;
    $("#admin-sign-in").disabled = true;
    return;
  }
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Offline shell could not be installed.", error);
    });
  }
  if (adminToken()) {
    $("#admin-login-status").textContent = "Restoring this tab’s authenticated session…";
    await loadQueue();
  }
}

init().catch((error) => {
  $("#admin-login-status").textContent = `Admin page could not start: ${error.message}`;
  $("#admin-api-status").textContent = "Startup error";
});
