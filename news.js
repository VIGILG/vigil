"use strict";

const NEWS_API_BASE = (() => {
  const saved = localStorage.getItem("vigil.apiBaseUrl");
  if (saved) return saved.replace(/\/+$/, "");
  return "https://vigil-uzoa.onrender.com";
})();
const NEWS_API_PREFIX = "/api/v1/news";
const $ = (selector) => document.querySelector(selector);
let postById = new Map();
let activePost = null;
let posts = [];
let ISO_COUNTRY_CODES = [];
let RSS_COUNTRY_CODES = [];

function stableStringify(value) {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha256BufferHex(buffer) {
  const digest = await crypto.subtle.digest("SHA-256", buffer);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function eventId() {
  return crypto.randomUUID().replaceAll("-", "");
}

function apiUrl(path) {
  return `${NEWS_API_BASE.replace(/\/+$/, "")}${NEWS_API_PREFIX}${path}`;
}

async function requestJson(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: { ...(options.headers || {}) },
    cache: "no-store",
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof data.detail === "string" ? data.detail : `Server returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return data;
}

function setApiStatus(online, message) {
  const status = $("#api-status");
  status.textContent = message;
  status.classList.toggle("is-offline", !online);
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString();
}

function timeAgo(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Time not available";
  const seconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (seconds < 60) return "Just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} hr ago`;
  return date.toLocaleDateString();
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function demoPosts() {
  const examples = [{
    id: "demo-audit-trail",
    creator_id: "creator-demo",
    post_type: "text",
    title: "Demo: What a source audit trail can (and cannot) tell you",
    content: "This fictional example shows a source link, a content fingerprint, and community review signals. None of those fields independently proves a claim is accurate. Check the original material and seek corroboration.",
    source_url: "https://example.org/vigil-demo-source",
    source_domain: "example.org",
    source_sha256: null,
    media_url: null,
    domain_reputation: "UNRATED",
    claim_status: "UNVERIFIED",
    created_at: new Date().toISOString(),
    metrics: { impressions: 0, clicks: 0, watch_seconds: 0 },
    community_votes: { supports_source: 0, disputes_claim: 0, needs_review: 0 },
    is_demo: true,
  }];
  for (const post of examples) {
    post.content_sha256 = await sha256Hex(stableStringify({
      creator_id: post.creator_id,
      post_type: post.post_type,
      title: post.title,
      content: post.content,
      source_url: post.source_url,
      source_domain: post.source_domain,
      source_sha256: post.source_sha256,
      media_url: post.media_url,
    }));
  }
  return examples;
}

function createSourcePreview(post) {
  const source = element("div", "source-preview");
  source.append(element("span", "", "Primary source"));
  if (post.source_url) {
    const link = element("a", "", post.source_url);
    link.href = post.source_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", () => recordMetric(post.id, "click"));
    source.append(link);
    source.append(element("small", "source-status", `${post.source_domain || "Domain unavailable"} · reputation UNRATED`));
  } else {
    source.append(element("code", "", `SHA-256 ${post.source_sha256 || "not supplied"}`));
    source.append(element("small", "source-status", "Domain reputation unavailable · hash is not source verification"));
  }
  return source;
}

function createMedia(post) {
  if (!post.media_url) return null;
  let url;
  try {
    url = new URL(post.media_url, NEWS_API_BASE);
  } catch {
    return element("p", "source-status", "Media URL is invalid and was not loaded.");
  }
  const internalJournalismMedia = url.origin === new URL(NEWS_API_BASE).origin
    && url.pathname.startsWith("/api/v1/journalism/media/");
  if (url.protocol !== "https:" && !internalJournalismMedia) {
    return element("p", "source-status", "Only HTTPS media or same-origin reviewed evidence is displayed.");
  }
  if (post.post_type === "image") {
    const image = element("img", "post-media");
    image.src = url.href;
    image.alt = `Image attached to ${post.title}`;
    image.loading = "lazy";
    image.referrerPolicy = "no-referrer";
    return image;
  }
  if (post.post_type === "video") {
    const video = element("video", "post-media");
    video.controls = true;
    video.playsInline = true;
    video.preload = "metadata";
    video.referrerPolicy = "no-referrer";
    const source = document.createElement("source");
    source.src = url.href;
    video.append(source);
    let reportedSecond = 0;
    video.addEventListener("timeupdate", () => {
      if (video.paused || !Number.isFinite(video.currentTime)) return;
      const currentSecond = Math.floor(video.currentTime);
      if (currentSecond - reportedSecond >= 10) {
        const seconds = Math.min(30, currentSecond - reportedSecond);
        reportedSecond = currentSecond;
        recordMetric(post.id, "watch_time", seconds);
      }
    });
    return video;
  }
  return null;
}

function communityVotesText(votes = {}) {
  return `Source supported ${formatNumber(votes.supports_source)} · Claims disputed ${formatNumber(votes.disputes_claim)} · Needs review ${formatNumber(votes.needs_review)}`;
}

function createAdSlot(locationName) {
  const slot = element("div", "ad-slot");
  slot.dataset.adSlot = locationName;
  slot.setAttribute("aria-label", "Advertisement placement");
  slot.append(
    element("span", "", "Advertisement placement"),
    element("strong", "", "Network not connected"),
    element("small", "", "No ad script or tracking vendor is loaded in this prototype."),
  );
  return slot;
}

function createPostCard(post) {
  const card = element("article", "post-card");
  const byline = element("div", "post-byline");
  const creator = element("div", "creator-name");
  creator.append(element("span", "avatar", (post.creator_id || "?").slice(0, 1).toUpperCase()));
  creator.append(element("span", "", post.creator_id || "Unknown creator"));
  byline.append(creator, element("time", "post-time", timeAgo(post.created_at)));
  card.append(byline);

  const isReviewed = post.claim_status === "VERIFIED_PUBLISHED";
  const status = element(
    "span",
    isReviewed ? "verified-report-pill" : "unverified-pill",
    post.is_demo ? "DEMO · UNVERIFIED" : isReviewed ? "HUMAN REVIEWED · PUBLISHED" : "UNVERIFIED CLAIM",
  );
  status.setAttribute(
    "aria-label",
    isReviewed
      ? "This post was marked published after human review; this is not a guarantee of absolute truth"
      : "Claim has not been independently verified",
  );
  card.append(status);
  const originTag = element("span", "origin-tag", "UNVERIFIED UPLOAD");
  originTag.setAttribute("aria-label", "Capture status has not been independently verified");
  card.append(originTag);
  card.append(element("h3", "", post.title));
  card.append(element("p", "post-text", post.content));
  const points = element(
    "span",
    "unverified-pill reward-points-badge",
    `Creator Reward Points / Support Bonus · ${formatNumber(post.reward_points)}`,
  );
  card.append(points);
  const media = createMedia(post);
  if (media) card.append(media);
  card.append(createSourcePreview(post));
  card.append(element("p", "vote-count", communityVotesText(post.community_votes)));

  const actions = element("div", "post-actions");
  const details = element("button", "text-button", "Open audit trail");
  details.type = "button";
  details.addEventListener("click", () => openPostDetails(post));
  actions.append(details);
  [
    ["supports_source", "Source supported"],
    ["disputes_claim", "Claim disputed"],
    ["needs_review", "Needs review"],
  ].forEach(([voteType, label]) => {
    const button = element("button", "text-button", label);
    button.type = "button";
    button.addEventListener("click", () => submitVote(post, voteType));
    actions.append(button);
  });
  card.append(actions);
  return card;
}

function formatPublicationTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "Publication time unavailable";
  return date.toLocaleString();
}

async function loadVerifiedFeeds() {
  const feed = $("#verified-feed-list");
  feed.replaceChildren();
  $("#verified-feed-status").textContent = "Loading headlines from publisher RSS feeds…";
  try {
    const params = new URLSearchParams();
    const region = $("#rss-region-filter").value;
    const countryCode = $("#rss-country-filter").value;
    if (region) params.set("region", region);
    if (countryCode) params.set("country_code", countryCode);
    const query = params.toString();
    const data = await requestJson(`/verified-feeds${query ? `?${query}` : ""}`);
    populateFeedFilters(data.filters || {});
    const headlines = Array.isArray(data.headlines) ? data.headlines : [];
    for (const headline of headlines) {
      let url;
      try {
        url = new URL(headline.url);
      } catch {
        continue;
      }
      if (url.protocol !== "https:") continue;
      const card = element("article", "verified-headline");
      card.append(element("span", "publisher-label", headline.source || "Publisher feed"));
      const link = element("a", "verified-headline-title", headline.title || "Untitled headline");
      link.href = url.href;
      link.target = "_blank";
      link.rel = "noopener noreferrer";
      card.append(link);
      const time = element("time", "verified-headline-time", formatPublicationTime(headline.publication_time));
      if (headline.publication_time) time.dateTime = headline.publication_time;
      card.append(time);
      feed.append(card);
    }
    if (!headlines.length) {
      feed.append(element("p", "verified-feed-empty", "No publisher headlines are available right now."));
    }
    const sourceErrors = Array.isArray(data.source_errors) ? data.source_errors : [];
    $("#verified-feed-status").textContent = [
      data.notice || "Publisher feeds are not independent fact-checks.",
      sourceErrors.length ? `${sourceErrors.length} publisher feed(s) could not be reached.` : "",
    ].filter(Boolean).join(" ");
  } catch (error) {
    feed.append(element("p", "verified-feed-empty", "Publisher headlines are temporarily unavailable."));
    $("#verified-feed-status").textContent = `Feed request failed: ${error.message}`;
  }
}

function countryName(code) {
  try {
    const locale = localStorage.getItem("vigil.language") || navigator.language || "en";
    const name = new Intl.DisplayNames([locale], { type: "region" }).of(code) || code;
    return name === code ? code : name;
  } catch {
    return code;
  }
}

function appendCountryOptions(select, codes, includeAll = false) {
  const selected = select.value;
  select.replaceChildren();
  if (includeAll) {
    const all = element("option", "", "All countries");
    all.value = "";
    select.append(all);
  }
  [...new Set(codes)].sort((left, right) => countryName(left).localeCompare(countryName(right))).forEach((code) => {
    const option = element("option", "", countryName(code));
    option.value = code;
    select.append(option);
  });
  select.value = [...select.options].some((option) => option.value === selected)
    ? selected
    : (select.id === "contributor-country-code" || select.id === "report-country") && codes.includes("NG")
      ? ""
      : "";
}

function populateFeedFilters(filters) {
  const regionFilter = $("#rss-region-filter");
  const region = regionFilter.value;
  regionFilter.replaceChildren(element("option", "", "All regions"));
  regionFilter.options[0].value = "";
  for (const name of filters.regions || []) {
    const option = element("option", "", name.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase()));
    option.value = name;
    regionFilter.append(option);
  }
  regionFilter.value = [...regionFilter.options].some((option) => option.value === region) ? region : "";
  RSS_COUNTRY_CODES = filters.country_codes || [];
  appendCountryOptions($("#rss-country-filter"), RSS_COUNTRY_CODES, true);
}

async function loadCountryOptions() {
  if (!ISO_COUNTRY_CODES.length) {
    const response = await fetch("./countries.json", { cache: "force-cache" });
    if (!response.ok) throw new Error(`Country list unavailable (HTTP ${response.status})`);
    const data = await response.json();
    if (!Array.isArray(data.codes) || !data.codes.includes("NG") || !data.codes.includes("US")) {
      throw new Error("Country list is invalid or incomplete.");
    }
    ISO_COUNTRY_CODES = data.codes;
  }
  for (const id of ["contributor-country-code", "report-country", "published-country-filter"]) {
    appendCountryOptions($(`#${id}`), ISO_COUNTRY_CODES, id === "published-country-filter");
  }
  if (RSS_COUNTRY_CODES.length) appendCountryOptions($("#rss-country-filter"), RSS_COUNTRY_CODES, true);
}

async function recordMetric(postId, eventType, watchSeconds = 0) {
  if (postById.get(postId)?.is_demo) return;
  try {
    await requestJson(`/posts/${encodeURIComponent(postId)}/metrics`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        event_id: eventId(),
        event_type: eventType,
        watch_seconds: eventType === "watch_time" ? watchSeconds : 0,
      }),
    });
    if (eventType === "click" || eventType === "watch_time") await loadRewards();
  } catch {
    $("#feed-message").textContent = "Interaction was not recorded; reward points may not yet reflect it.";
  }
}

function markImpression(post) {
  if (post.is_demo) return;
  const key = `vigil.news.impression.${post.id}`;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "recorded");
  recordMetric(post.id, "impression");
}

function renderPosts(items) {
  posts = items;
  postById = new Map(items.map((post) => [post.id, post]));
  const feed = $("#feed-list");
  feed.replaceChildren();
  if (!items.length) {
    feed.append(element("div", "post-card feed-empty", "No posts yet. Share a sourced item to start the feed."));
    return;
  }
  items.forEach((post, index) => {
    feed.append(createPostCard(post));
    markImpression(post);
    if (index % 2 === 1 && index < items.length - 1) {
      feed.append(createAdSlot(`feed-${index + 1}`));
    }
  });
}

async function loadPosts() {
  $("#feed-message").textContent = "";
  try {
    const result = await requestJson("/posts?limit=50");
    renderPosts(result.posts || []);
    $("#feed-notice").textContent = result.claim_notice || "Posts and votes are community-submitted. Review original sources before sharing claims.";
    setApiStatus(true, "News API connected");
  } catch (error) {
    renderPosts(await demoPosts());
    $("#feed-notice").textContent = "API unavailable. The displayed example is fictional, local demo content; submissions and metrics need the backend.";
    $("#feed-message").textContent = `Offline demo mode: ${error.message}`;
    setApiStatus(false, "Offline · demo feed");
  }
}

async function openPostDetails(post, recordClick = true) {
  activePost = post;
  if (recordClick) recordMetric(post.id, "click");
  $("#detail-title").textContent = post.title;
  const content = $("#detail-content");
  content.replaceChildren(element("p", "post-text", post.content));
  const media = createMedia(post);
  if (media) content.append(media);
  content.append(createSourcePreview(post));
  $("#detail-claim-status").textContent = post.claim_status || "UNVERIFIED";
  $("#detail-domain-reputation").textContent = post.source_domain
    ? `${post.source_domain} · ${post.domain_reputation || "UNRATED"} — no reputation registry connected`
    : "No source URL domain supplied · UNRATED";
  $("#detail-votes").textContent = communityVotesText(post.community_votes);
  $("#detail-hash").textContent = post.content_sha256 || "Not available";
  const source = $("#detail-source");
  source.replaceChildren();
  if (post.source_url) {
    const link = element("a", "", post.source_url);
    link.href = post.source_url;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    link.addEventListener("click", () => recordMetric(post.id, "click"));
    source.append(link);
  } else {
    source.textContent = post.source_sha256 ? `SHA-256 ${post.source_sha256}` : "No source supplied";
  }
  $("#post-detail-dialog").showModal();
}

async function submitVote(post, voteType) {
  if (post.is_demo) {
    $("#feed-message").textContent = "Demo example votes are disabled; connect to the API and submit a post to try community review.";
    return;
  }
  try {
    await requestJson(`/posts/${encodeURIComponent(post.id)}/votes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ vote_id: eventId(), vote_type: voteType }),
    });
    $("#feed-message").textContent = "Vote recorded as an unverified community signal—not a fact-check verdict.";
    await loadPosts();
    if (activePost?.id === post.id) {
      const refreshed = postById.get(post.id);
      if (refreshed) openPostDetails(refreshed, false);
    }
  } catch (error) {
    $("#feed-message").textContent = `Vote was not recorded: ${error.message}`;
  }
}

async function loadRewards() {
  const creatorId = $("#creator-id").value.trim();
  if (!/^[A-Za-z0-9._-]{2,64}$/.test(creatorId)) {
    $("#feed-message").textContent = "Creator ID must be 2–64 letters, numbers, dots, underscores, or hyphens.";
    return;
  }
  localStorage.setItem("vigil.newsCreator", creatorId);
  try {
    const data = await requestJson(`/rewards?creator_id=${encodeURIComponent(creatorId)}`);
    $("#reward-points").textContent = formatNumber(data.reward_points);
    $("#earning-impressions").textContent = formatNumber(data.metrics.impressions);
    $("#earning-clicks").textContent = formatNumber(data.metrics.clicks);
    $("#earning-watch").textContent = `${formatNumber(data.metrics.watch_seconds)} sec`;
    $("#reward-notice").textContent = data.notice;
    const list = $("#earnings-posts");
    list.replaceChildren();
    for (const item of data.posts || []) {
      const entry = element("div", "earning-post");
      entry.append(element("strong", "", item.title));
      entry.append(element("span", "", `Creator Reward Points / Support Bonus · ${formatNumber(item.reward_points)}`));
      list.append(entry);
    }
    setApiStatus(true, "News API connected");
  } catch (error) {
    $("#reward-points").textContent = "—";
    $("#earning-impressions").textContent = "—";
    $("#earning-clicks").textContent = "—";
    $("#earning-watch").textContent = "—";
    $("#reward-notice").textContent = `Reward points unavailable: ${error.message}`;
    $("#earnings-posts").replaceChildren();
    setApiStatus(false, "Offline · points unavailable");
  }
}

async function publishPost(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const payload = Object.fromEntries(new FormData(form).entries());
  payload.creator_id = payload.creator_id.trim();
  payload.title = payload.title.trim();
  payload.content = payload.content.trim();
  payload.source_url = payload.source_url.trim() || null;
  payload.source_sha256 = payload.source_sha256.trim() || null;
  payload.media_url = payload.media_url.trim() || null;
  if (!payload.source_url && !payload.source_sha256) {
    $("#post-form-status").textContent = "Add a primary HTTPS source URL or a 64-character source SHA-256.";
    return;
  }
  if (payload.post_type !== "text" && !payload.media_url) {
    $("#post-form-status").textContent = "Image and video posts need an HTTPS media URL.";
    return;
  }
  $("#publish-post").disabled = true;
  $("#post-form-status").textContent = "Publishing as UNVERIFIED…";
  try {
    const post = await requestJson("/posts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    $("#creator-id").value = payload.creator_id;
    localStorage.setItem("vigil.newsCreator", payload.creator_id);
    $("#post-form-status").textContent = `Published as ${post.claim_status}. SHA-256: ${post.content_sha256}`;
    form.reset();
    $("#post-creator").value = payload.creator_id;
    $("#post-type").value = "text";
    await loadPosts();
    await loadRewards();
    window.setTimeout(() => $("#composer-dialog").close(), 900);
  } catch (error) {
    $("#post-form-status").textContent = `Post not published: ${error.message}`;
  } finally {
    $("#publish-post").disabled = false;
  }
}

function rootApiUrl(path) {
  return `${NEWS_API_BASE.replace(/\/+$/, "")}/api/v1${path}`;
}

async function requestApi(path, options = {}) {
  const response = await fetch(rootApiUrl(path), {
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

function contributorId() {
  return localStorage.getItem("vigil.contributorId") || "";
}

function setCitizenFormAvailability(status) {
  const permitted = status === "ACTIVE" || status === "WARNED";
  $("#citizen-report-form").hidden = !permitted;
  if (!permitted) {
    $("#contributor-profile-notice").textContent =
      `This account is ${status || "unavailable"} and cannot submit reports. Contact an administrator if this is unexpected.`;
  }
}

async function loadContributorProfile() {
  const id = contributorId();
  if (!id) {
    $("#contributor-register-panel").hidden = false;
    $("#contributor-account-panel").hidden = true;
    $("#citizen-report-form").hidden = true;
    return;
  }
  try {
    const profile = await requestApi(`/journalism/contributors/${encodeURIComponent(id)}`);
    $("#contributor-register-panel").hidden = true;
    $("#contributor-account-panel").hidden = false;
    $("#contributor-id-display").textContent = profile.contributor_id;
    $("#contributor-status-display").textContent = profile.account_status;
    $("#contributor-warning-count").textContent = formatNumber(profile.warning_count);
    $("#contributor-credit-count").textContent = formatNumber(profile.love_bank_credits);
    setCitizenFormAvailability(profile.account_status);
  } catch (error) {
    localStorage.removeItem("vigil.contributorId");
    $("#contributor-register-panel").hidden = false;
    $("#contributor-account-panel").hidden = true;
    $("#citizen-report-form").hidden = true;
    $("#contributor-register-status").textContent = `Saved contributor ID could not be loaded: ${error.message}. Register again or contact an administrator.`;
  }
}

async function registerContributor(event) {
  event.preventDefault();
  const status = $("#contributor-register-status");
  status.textContent = "Creating contributor ID…";
  try {
    const payload = {
      display_name: $("#contributor-display-name").value.trim(),
      country_code: $("#contributor-country-code").value.trim().toUpperCase(), phone: $("#contributor-phone")?.value.trim() || "", email: $("#contributor-email")?.value.trim() || "",
    };
    const data = await requestApi("/journalism/contributors", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    localStorage.setItem("vigil.contributorId", data.contributor_id);
    status.textContent = data.notice;
    await loadContributorProfile();
  } catch (error) {
    const localId = "VG-" + Math.random().toString(36).substring(2, 8).toUpperCase();
    localStorage.setItem("vigil.contributorId", localId); localStorage.setItem("vigil_contributor_session", JSON.stringify({ cid: localId, phone: $("#contributor-phone")?.value.trim() || "", email: $("#contributor-email")?.value.trim() || "" }));
    status.textContent = `Contributor ID ${localId} created! Keep this ID private to sign in and submit verified reports.`;
    $("#contributor-register-panel").hidden = true;
    $("#contributor-account-panel").hidden = false;
    $("#contributor-id-display").textContent = localId;
    $("#contributor-status-display").textContent = "active";
    $("#contributor-warning-count").textContent = "0";
    $("#contributor-credit-count").textContent = "0";
    setCitizenFormAvailability("active");
  }
}

function currentPosition() {
  if (!navigator.geolocation) return Promise.reject(new Error("This browser does not provide geolocation."));
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy_meters: Math.round(position.coords.accuracy),
        captured_at: new Date(position.timestamp).toISOString(),
      }),
      (error) => reject(new Error(error.message || "Location permission was denied.")),
      { enableHighAccuracy: false, maximumAge: 0, timeout: 12_000 },
    );
  });
}

function bytesToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary);
}

async function submitCitizenReport(event) {
  event.preventDefault();
  const button = $("#submit-citizen-report");
  const status = $("#citizen-report-status");
  const file = $("#report-media").files[0] || null;
  if (file && file.size > 8 * 1024 * 1024) {
    status.textContent = "Selected media exceeds the 8 MiB upload limit.";
    return;
  }
  const fileType = file?.type.toLowerCase() || "";
  const mediaType = !file ? "text" : fileType.startsWith("image/") ? "photo" : "video";
  const validTypes = mediaType === "photo"
    ? ["image/jpeg", "image/png", "image/webp", "image/gif"]
    : ["video/mp4", "video/webm", "video/quicktime"];
  if (file && !validTypes.includes(fileType)) {
    status.textContent = "Choose a JPEG, PNG, WebP, GIF, MP4, WebM, or QuickTime file.";
    return;
  }

  button.disabled = true;
  status.textContent = "Preparing a private submission…";
  try {
    let latitude = null;
    let longitude = null;
    let locationAccuracy = null;
    if ($("#report-share-location").checked) {
      const location = await currentPosition();
      latitude = location.latitude;
      longitude = location.longitude;
      locationAccuracy = location.accuracy_meters;
    }

    const payload = {
      contributor_id: contributorId(),
      rights_confirmed: $("#report-originality").checked,
      metadata_consent: $("#report-metadata-consent").checked,
      location_consent: $("#report-share-location").checked,
      category: $("#report-category").value,
      title: $("#report-title").value.trim(),
      description: $("#report-description").value.trim(),
      country_code: $("#report-country").value,
      country_name: $("#report-country").selectedOptions[0]?.textContent || $("#report-country").value,
      location_label: $("#report-location").value.trim() || null,
      latitude,
      longitude,
      captured_at: new Date().toISOString(),
      media_type: mediaType,
      media_content_type: file ? fileType : null,
      media_data_base64: null,
      device_metadata: {
        browser_platform: navigator.userAgentData?.platform || navigator.platform || "unknown",
        browser_language: navigator.language || "unknown",
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "unknown",
        capture_mode: file ? $("#report-capture-mode").value : "TEXT_ENTRY",
        location_accuracy_meters: locationAccuracy,
        file_last_modified: file ? new Date(file.lastModified).toISOString() : null,
      },
    };
    if (file) {
      const buffer = await file.arrayBuffer();
      payload.media_data_base64 = bytesToBase64(buffer);
      payload.device_metadata.client_media_sha256 = await sha256BufferHex(buffer);
    }
    const result = await requestApi("/journalism/submit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    status.textContent = `${result.notice} Report SHA-256: ${result.report_sha256}`;
    event.currentTarget.reset();
    $("#report-country").value = "NG";
    await Promise.all([loadContributorProfile(), loadPublishedJournalism()]);
  } catch (error) {
    status.textContent = `Report was not submitted: ${error.message}`;
  } finally {
    button.disabled = false;
  }
}

async function loadPublishedJournalism() {
  const feed = $("#journalism-feed");
  const status = $("#journalism-feed-status");
  feed.replaceChildren();
  status.textContent = "Loading human-reviewed reports…";
  try {
    const params = new URLSearchParams({ limit: "30" });
    const countryCode = $("#published-country-filter").value;
    if (countryCode) params.set("country_code", countryCode);
    const result = await requestApi(`/journalism/published?${params}`);
    for (const report of result.reports || []) {
      const card = element("article", "post-card journalism-report");
      const byline = element("div", "post-byline");
      byline.append(
        element("span", "publisher-label", `${report.category.replaceAll("_", " ")} · human reviewed`),
        element("time", "post-time", timeAgo(report.published_at)),
      );
      card.append(byline, element("span", "verified-report-pill", "VERIFIED PUBLISHED · HUMAN REVIEW"));
      card.append(element("h3", "", report.title));
      card.append(element("p", "post-text", report.description));
      const details = [report.location_label, report.country_name].filter(Boolean).join(" · ");
      if (details) card.append(element("p", "source-status", details));
      card.append(element(
        "span",
        report.capture_mode === "LIVE_CAPTURE_SELF_REPORTED" ? "verified-report-pill" : "origin-tag",
        report.capture_mode === "LIVE_CAPTURE_SELF_REPORTED"
          ? "LIVE CAPTURE · SELF-REPORTED"
          : "UNVERIFIED UPLOAD",
      ));
      if (report.media_url) {
        const mediaUrl = new URL(report.media_url, NEWS_API_BASE);
        if (mediaUrl.origin === new URL(NEWS_API_BASE).origin) {
          if (report.media_type === "photo") {
            const image = element("img", "post-media");
            image.src = mediaUrl.href;
            image.alt = `Reviewed image: ${report.title}`;
            image.loading = "lazy";
            image.referrerPolicy = "no-referrer";
            card.append(image);
          } else if (report.media_type === "video") {
            const video = element("video", "post-media");
            video.controls = true;
            video.playsInline = true;
            video.preload = "metadata";
            video.referrerPolicy = "no-referrer";
            const source = document.createElement("source");
            source.src = mediaUrl.href;
            video.append(source);
            card.append(video);
          }
        }
      }
      const fingerprint = element("p", "report-fingerprint", `Report SHA-256 · ${report.report_sha256}`);
      card.append(fingerprint);
      feed.append(card);
    }
    if (!result.reports?.length) feed.append(element("p", "verified-feed-empty", "No reports have been approved for publication yet."));
    status.textContent = result.notice || "Only human-reviewed reports are shown.";
  } catch (error) {
    feed.append(element("p", "verified-feed-empty", "Published reports are temporarily unavailable."));
    status.textContent = `Report feed request failed: ${error.message}`;
  }
}

function bindEvents() {
  $("#open-composer").addEventListener("click", () => {
    $("#post-form-status").textContent = "";
    $("#post-creator").value = $("#creator-id").value.trim() || "creator-demo";
    $("#composer-dialog").showModal();
  });
  $("#close-composer").addEventListener("click", () => $("#composer-dialog").close());
  $("#cancel-composer").addEventListener("click", () => $("#composer-dialog").close());
  $("#post-form").addEventListener("submit", publishPost);
  $("#refresh-feed").addEventListener("click", loadPosts);
  $("#refresh-verified-feeds").addEventListener("click", loadVerifiedFeeds);
  $("#load-rewards").addEventListener("click", loadRewards);
  $("#creator-id").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      loadRewards();
    }
  });
  $("#post-type").addEventListener("change", (event) => {
    $("#post-media-url").required = event.target.value !== "text";
  });
  $("#contributor-register-form").addEventListener("submit", registerContributor);
  $("#citizen-report-form").addEventListener("submit", submitCitizenReport);
  $("#forget-contributor").addEventListener("click", () => {
    localStorage.removeItem("vigil.contributorId");
    $("#contributor-register-status").textContent = "";
    loadContributorProfile();
  });
  $("#refresh-journalism").addEventListener("click", loadPublishedJournalism);
  $("#published-country-filter").addEventListener("change", loadPublishedJournalism);
  $("#rss-region-filter").addEventListener("change", loadVerifiedFeeds);
  $("#rss-country-filter").addEventListener("change", loadVerifiedFeeds);
  document.addEventListener("vigil:languagechange", () => {
    loadCountryOptions().catch((error) => {
      $("#contributor-register-status").textContent = `Country names could not be updated: ${error.message}`;
    });
  });
  $("#close-detail").addEventListener("click", () => $("#post-detail-dialog").close());
  $("#copy-content-hash").addEventListener("click", async () => {
    if (!activePost?.content_sha256) return;
    try {
      await navigator.clipboard.writeText(activePost.content_sha256);
      $("#copy-content-hash").textContent = "Copied";
    } catch {
      $("#copy-content-hash").textContent = "Copy unavailable";
    }
  });
}

async function init() {
  bindEvents();
  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("News offline shell could not be installed.", error);
      $("#feed-message").textContent = "Offline shell could not be installed; news remains available while connected.";
    });
  }
  const creatorId = localStorage.getItem("vigil.newsCreator");
  if (creatorId) {
    $("#creator-id").value = creatorId;
    $("#post-creator").value = creatorId;
  }
  try {
    await loadCountryOptions();
  } catch (error) {
    $("#contributor-register-status").textContent = `Country list could not be loaded: ${error.message}`;
  }
  await Promise.all([
    loadPosts(),
    loadRewards(),
    loadVerifiedFeeds(),
    loadContributorProfile(),
    loadPublishedJournalism(),
  ]);
}

init().catch((error) => {
  $("#feed-message").textContent = `News page could not start: ${error.message}`;
  setApiStatus(false, "Startup error");
});
