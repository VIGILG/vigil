"use strict";
(() => {
  let deferredPrompt = null;

  function mountInstallButton() {
    if (document.getElementById("vigil-install-btn")) return;
    if (window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone) return;

    const btn = document.createElement("button");
    btn.id = "vigil-install-btn";
    btn.type = "button";
    btn.textContent = "Install App";
    btn.title = "Install VIGIL Global on your phone or computer for offline access";
    btn.style.cssText = "padding:6px 11px;border-radius:999px;border:1px solid #0f766e;background:#0f766e;color:#ffffff;font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;";

    const target =
      document.querySelector(".header-links") ||
      document.querySelector(".topbar-actions") ||
      document.querySelector("header nav") ||
      document.querySelector("header");
    if (target) target.appendChild(btn);

    btn.addEventListener("click", async () => {
      if (deferredPrompt) {
        deferredPrompt.prompt();
        await deferredPrompt.userChoice;
        deferredPrompt = null;
        btn.style.display = "none";
        return;
      }
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      if (isIOS) {
        alert("To install VIGIL Global on iPhone/iPad:\n1. Tap the Share button (square with up arrow) at the bottom of Safari.\n2. Scroll down and tap 'Add to Home Screen'.");
      } else {
        alert("To install VIGIL Global on your phone or PC:\nOpen your browser menu (⋮) and tap 'Install app' or 'Add to Home screen'.");
      }
    });
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredPrompt = e;
    mountInstallButton();
  });

  document.readyState === "loading" ? document.addEventListener("DOMContentLoaded", mountInstallButton) : mountInstallButton();
})();
