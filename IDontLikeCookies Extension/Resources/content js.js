// content.js — I don't like Cookies
(function () {
  "use strict";

  function log(msg) { try { chrome.runtime.sendMessage({ type: "CA_LOG", payload: msg }); } catch(_){} }
  function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

  function safeClick(el) {
    if (!el) return false;
    try {
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      el.dispatchEvent(new MouseEvent("click",     { bubbles: true }));
      el.click();
      return true;
    } catch (_) { return false; }
  }

  async function tryOneTrust() {
    if (!document.getElementById("onetrust-banner-sdk") && !window.OneTrust) return false;
    log("OneTrust detected");
    const btn = document.getElementById("onetrust-reject-all-handler") ||
      document.querySelector(".ot-pc-refuse-all-handler");
    if (btn) { safeClick(btn); log("OneTrust: rejected"); return true; }
    const settings = document.getElementById("onetrust-pc-btn-handler");
    if (settings) {
      safeClick(settings); await sleep(600);
      document.querySelectorAll(".ot-tgl input[type=checkbox]").forEach(cb => {
        const label = (cb.closest(".ot-cat-grp,.ot-acc-cntr") || {}).textContent || "";
        if (!/strictly necessary|essential|erforderlich|notwendig/i.test(label) && cb.checked) safeClick(cb);
      });
      await sleep(300);
      const save = document.querySelector(".save-preference-btn-handler,[class*='save']");
      if (save) safeClick(save);
      log("OneTrust: saved necessary only"); return true;
    }
    return false;
  }

  async function tryCookiebot() {
    if (!window.Cookiebot && !document.getElementById("CybotCookiebotDialog")) return false;
    log("Cookiebot detected");
    if (typeof window.Cookiebot?.decline === "function") { window.Cookiebot.decline(); return true; }
    const btn = document.getElementById("CybotCookiebotDialogBodyButtonDecline") ||
      document.querySelector("[id*='CybotCookiebot'][id*='Decline']");
    if (btn) { safeClick(btn); return true; }
    return false;
  }

  async function tryUsercentrics() {
    const host = document.getElementById("usercentrics-root");
    if (!host && !window.__ucCmp) return false;
    log("Usercentrics detected");
    if (window.__ucCmp) { try { await window.__ucCmp.denyAll(); return true; } catch(_){} }
    const shadow = host?.shadowRoot;
    if (!shadow) return false;
    const btn = shadow.querySelector("[data-testid='uc-deny-all-button'],button[class*='deny']");
    if (btn) { safeClick(btn); return true; }
    return false;
  }

  async function tryDidomi() {
    if (!window.Didomi && !document.getElementById("didomi-host") && !document.getElementById("didomi-notice")) return false;
    log("Didomi detected");
    if (typeof window.Didomi?.setUserDisagreeToAll === "function") { window.Didomi.setUserDisagreeToAll(); return true; }
    const btn = document.querySelector("#didomi-notice-disagree-button,[id*='didomi'][id*='disagree'],.didomi-components-button--secondary");
    if (btn) { safeClick(btn); return true; }
    return false;
  }

  async function tryTrustArc() {
    if (!document.getElementById("truste-consent-track") && !document.querySelector("[class*='truste'],[id*='truste']")) return false;
    log("TrustArc detected");
    const btn = document.querySelector("#truste-consent-required,[id*='truste'][id*='required'],a.required");
    if (btn) { safeClick(btn); return true; }
    return false;
  }

  async function tryQuantcast() {
    if (!document.querySelector("[class*='qc-cmp'],[id*='qc-cmp']") && !window.__tcfapi) return false;
    log("Quantcast detected");
    const btn = document.querySelector(".qc-cmp2-summary-buttons button:last-child,[class*='qc-cmp'][class*='reject']");
    if (btn) { safeClick(btn); return true; }
    return false;
  }

  const REJECT = [
    /^(alle?\s+)?ablehnen$/i, /^nur\s+(das\s+)?notwendige$/i, /^nur\s+erforderliche$/i,
    /^einstellungen\s+speichern$/i, /^auswahl\s+(best[äa]tigen|speichern)$/i,
    /lehne?\s+alle?\s+ab/i, /nur\s+notwendig/i,
    /^reject\s+all$/i, /^decline\s+all$/i, /^deny\s+all$/i,
    /^essential\s+only$/i, /^necessary\s+only$/i, /^only\s+(necessary|essential|required)/i,
    /^(accept\s+)?necessary\s+cookies?$/i, /^save\s+(my\s+)?preferences?$/i,
    /^confirm\s+(my\s+)?choices?$/i, /^use\s+necessary\s+cookies?/i, /^no\s+thanks?$/i,
    /^refuser\s+tout$/i, /^rechazar\s+todo$/i, /^rifiuta\s+tutto$/i,
  ];
  const ACCEPT = [/accept\s+all/i,/allow\s+all/i,/agree\s+to\s+all/i,/alle\s+(akzeptieren|erlauben|zustimmen)/i,/accepter\s+tout/i,/tout\s+accepter/i,/aceptar\s+todo/i];

  function isRejectBtn(el) {
    const text = (el.innerText || el.textContent || el.value || el.getAttribute("aria-label") || "").trim();
    if (!text || text.length > 80) return false;
    if (ACCEPT.some(p => p.test(text))) return false;
    return REJECT.some(p => p.test(text));
  }

  function genericFallback() {
    const bannerSels = ["[class*='cookie']","[id*='cookie']","[class*='consent']","[id*='consent']","[class*='gdpr']","[class*='banner']","[role='dialog']","[aria-modal='true']"];
    let pool = [];
    bannerSels.forEach(sel => {
      const c = document.querySelector(sel);
      if (c) pool.push(...c.querySelectorAll("button,a[role='button'],input[type='button']"));
    });
    if (!pool.length) pool = [...document.querySelectorAll("button,a[role='button'],input[type='button'],input[type='submit']")];
    const target = pool.find(isRejectBtn);
    if (target) { safeClick(target); log(`Generic: clicked "${(target.innerText||target.textContent).trim()}"`); return true; }
    return false;
  }

  let handled = false;

  function installObserver() {
    const obs = new MutationObserver(() => {
      if (handled) return;
      if (genericFallback()) { handled = true; obs.disconnect(); }
    });
    obs.observe(document.documentElement, { childList: true, subtree: true });
    setTimeout(() => obs.disconnect(), 30000);
  }

  async function run() {
    await sleep(800);
    for (const adapter of [tryOneTrust, tryCookiebot, tryUsercentrics, tryDidomi, tryTrustArc, tryQuantcast]) {
      try { if (await adapter()) { handled = true; return; } } catch(e) { log(`Error: ${e.message}`); }
    }
    if (genericFallback()) { handled = true; return; }
    installObserver();
  }

  run();
})();
