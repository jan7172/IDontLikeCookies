// background.js — I don't like Cookies
// Minimal service worker: keeps the extension alive and
// handles any future messaging from content scripts.

chrome.runtime.onInstalled.addListener(() => {
  console.log("[IDontLikeCookies] Extension installed.");
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type === "CA_LOG") {
    console.log(`[IDontLikeCookies] ${message.payload}`);
    sendResponse({ ok: true });
  }
});
