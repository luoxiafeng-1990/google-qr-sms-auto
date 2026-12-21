/**
 * Google QR SMS Auto (Google QMS) - Background Service Worker v2.2.0
 * 借鉴与改编自: https://github.com/havenicec/google-qr-sms-helper (MIT License, Copyright (c) 2026 havenicec)
 * 以及 https://github.com/Dgkncn/google-qr-sms-auto-helper (MIT License)
 */
const CONSOLE_AUTO_URL = "https://console.cloud.google.com/?cloudshell=true&auto_qr_sms=1";
const RES_TYPES = ["main_frame", "sub_frame", "xmlhttprequest", "other"];

const SEC_CH_HEADERS = [
  "Sec-CH-UA",
  "Sec-CH-UA-Mobile",
  "Sec-CH-UA-Platform",
  "Sec-CH-UA-Platform-Version",
  "Sec-CH-UA-Model",
  "Sec-CH-UA-Full-Version",
  "Sec-CH-UA-Full-Version-List",
  "Sec-CH-UA-Arch",
  "Sec-CH-UA-Bitness",
  "Sec-CH-UA-WoW64",
  "Sec-CH-UA-Form-Factors"
];

const PROFILES = {
  android: {
    id: "android",
    label: "Android Pixel 8 Chrome",
    script: "spoof_android.js",
    ua: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
    secCh: {
      "Sec-CH-UA": '"Google Chrome";v="131", "Chromium";v="131", "Not_A Brand";v="24"',
      "Sec-CH-UA-Mobile": "?1",
      "Sec-CH-UA-Platform": '"Android"',
      "Sec-CH-UA-Platform-Version": '"14.0.0"',
      "Sec-CH-UA-Model": '"Pixel 8"',
      "Sec-CH-UA-Full-Version": '"131.0.6778.200"',
      "Sec-CH-UA-Full-Version-List": '"Google Chrome";v="131.0.6778.200", "Chromium";v="131.0.6778.200", "Not_A Brand";v="24.0.0.0"',
      "Sec-CH-UA-Arch": '""',
      "Sec-CH-UA-Bitness": '""',
      "Sec-CH-UA-WoW64": "?0",
      "Sec-CH-UA-Form-Factors": '"Mobile"'
    }
  },
  iphone: {
    id: "iphone",
    label: "iPhone 17.5 Safari",
    script: "spoof_iphone.js",
    ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    secCh: null
  },
  ipad: {
    id: "ipad",
    label: "iPad Mini 16.6 Safari",
    script: "spoof_ipad.js",
    ua: "Mozilla/5.0 (iPad; CPU OS 16_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/16.6 Mobile/15E148 Safari/604.1",
    secCh: null
  }
};

function buildRequestHeaders(profileId) {
  const prof = PROFILES[profileId] || PROFILES.android;
  const headers = [{ header: "User-Agent", operation: "set", value: prof.ua }];
  if (prof.secCh) {
    for (const h of SEC_CH_HEADERS) {
      headers.push({ header: h, operation: "set", value: prof.secCh[h] });
    }
  } else {
    for (const h of SEC_CH_HEADERS) {
      headers.push({ header: h, operation: "remove" });
    }
  }
  return headers;
}

let _configQueue = Promise.resolve();
let _currentConfig = { profile: "android", spoofConsole: false };

async function readStoredConfig() {
  try {
    const data = await chrome.storage.local.get(["spoofProfile", "spoofConsole"]);
    const profile = PROFILES[data.spoofProfile] ? data.spoofProfile : "android";
    const spoofConsole = Boolean(data.spoofConsole);
    return { profile, spoofConsole };
  } catch (e) {
    return { profile: "android", spoofConsole: false };
  }
}

async function applyConfigNow(cfg) {
  const profileId = PROFILES[cfg.profile] ? cfg.profile : "android";
  const spoofConsole = Boolean(cfg.spoofConsole);
  const prof = PROFILES[profileId];
  _currentConfig = { profile: profileId, spoofConsole };

  const requestHeaders = buildRequestHeaders(profileId);
  const urlFilters = [
    { id: 1, urlFilter: "||accounts.google.com/*" },
    { id: 2, urlFilter: "||accounts.link.google/*" },
    { id: 3, urlFilter: "||g.co/*" }
  ];
  if (spoofConsole) {
    urlFilters.push({ id: 4, urlFilter: "||console.cloud.google.com/*" });
  }

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [1, 2, 3, 4],
    addRules: urlFilters.map(item => ({
      id: item.id,
      priority: 10,
      action: { type: "modifyHeaders", requestHeaders },
      condition: { urlFilter: item.urlFilter, resourceTypes: RES_TYPES }
    }))
  });

  const matches = [
    "https://accounts.google.com/*",
    "https://accounts.link.google/*",
    "https://g.co/*"
  ];
  if (spoofConsole) {
    matches.push("https://console.cloud.google.com/*");
  }

  try {
    await chrome.scripting.unregisterContentScripts({ ids: ["ua-spoof-main"] });
  } catch (e) {}

  await chrome.scripting.registerContentScripts([{
    id: "ua-spoof-main",
    matches,
    js: [prof.script],
    runAt: "document_start",
    world: "MAIN",
    persistAcrossSessions: true
  }]);

  return { profile: profileId, spoofConsole, label: prof.label };
}

function syncProfileConfig(overrideCfg) {
  _configQueue = _configQueue.then(async () => {
    const cfg = overrideCfg || (await readStoredConfig());
    return await applyConfigNow(cfg);
  }).catch(() => ({
    profile: _currentConfig.profile,
    spoofConsole: _currentConfig.spoofConsole,
    label: (PROFILES[_currentConfig.profile] || PROFILES.android).label
  }));
  return _configQueue;
}

chrome.runtime.onInstalled.addListener(() => { syncProfileConfig(); });
chrome.runtime.onStartup.addListener(() => { syncProfileConfig(); });
syncProfileConfig();

chrome.action.onClicked.addListener(async (tab) => {
  await chrome.storage.local.set({ autoRunEnabled: true, autoRunStartedAt: Date.now() });
  if (tab && tab.id && tab.url && !tab.url.startsWith("chrome://") && !tab.url.startsWith("edge://")) {
    await chrome.tabs.update(tab.id, { url: CONSOLE_AUTO_URL });
  } else {
    await chrome.tabs.create({ url: CONSOLE_AUTO_URL });
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === "getProfile") {
    readStoredConfig().then(cfg => {
      const prof = PROFILES[cfg.profile] || PROFILES.android;
      sendResponse({ ok: true, profile: cfg.profile, spoofConsole: cfg.spoofConsole, label: prof.label });
    }).catch(err => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg.action === "setProfile") {
    const profile = PROFILES[msg.profile] ? msg.profile : "android";
    const spoofConsole = Boolean(msg.spoofConsole);
    chrome.storage.local.set({ spoofProfile: profile, spoofConsole }).then(() =>
      syncProfileConfig({ profile, spoofConsole })
    ).then(applied => {
      sendResponse({ ok: true, ...applied });
    }).catch(err => sendResponse({ ok: false, error: String(err) }));
    return true;
  }
  if (msg.action === "resolveVerifyTarget") {
    const tabId = sender.tab ? sender.tab.id : null;
    resolveShortUrl(msg.qrUrl, tabId).then(({ targetUrl, smsUri }) => {
      const androidUrl = /[?&]flow=/.test(targetUrl)
        ? targetUrl.replace(/([?&])flow=[^&]+/, "$1flow=android")
        : targetUrl + (targetUrl.includes("?") ? "&" : "?") + "flow=android";
      sendResponse({ ok: true, shortUrl: msg.qrUrl, targetUrl, androidUrl, smsUri: smsUri || "" });
    }).catch(err => sendResponse({ ok: false, error: String(err && err.message ? err.message : err) }));
    return true;
  }
  if (msg.action === "downgradeQr") {
    const tabId = sender.tab ? sender.tab.id : null;
    handleDowngrade(msg.qrUrl, tabId).then(sendResponse).catch(err => {
      sendResponse({ ok: false, error: String(err && err.message ? err.message : err) });
    });
    return true;
  }
  if (msg.action === "startAutoFlow") {
    chrome.storage.local.set({ autoRunEnabled: true, autoRunStartedAt: Date.now() }).then(() => {
      if (sender.tab && sender.tab.id) {
        chrome.tabs.update(sender.tab.id, { url: CONSOLE_AUTO_URL });
      } else {
        chrome.tabs.create({ url: CONSOLE_AUTO_URL });
      }
      sendResponse({ ok: true });
    });
    return true;
  }
});

function extractParams(html) {
  let at = "", dsh = "", tl = "";
  const atPatterns = [
    /"SNlM0e"\s*:\s*"([^"]+)"/,
    /SNlM0e\\x22:\\x22([^\\]+)/,
    /SNlM0e['"]\s*:\s*['"]([\w._-]+)/
  ];
  for (const p of atPatterns) {
    const m = html.match(p);
    if (m && m[1]) { at = m[1]; break; }
  }
  const dshPatterns = [
    /"Qzxixc"\s*:\s*"([^"]+)"/,
    /Qzxixc\\x22:\\x22([^\\]+)/,
    /Qzxixc['"]\s*:\s*['"]([\w._-]+)/,
    /dsh=([A-Za-z0-9_.-]{10,})/
  ];
  for (const p of dshPatterns) {
    const m = html.match(p);
    if (m && m[1]) { dsh = m[1]; break; }
  }
  const tlPatterns = [
    /key:\s*['"]ds:0['"][\s\S]{0,300}?data:\s*(?:function\s*\(\)\s*\{\s*return\s*)?\[\s*["']([^"']+)["']/,
    /["']tl["']\s*:\s*["'](ADG-[A-Za-z0-9_-]+)["']/,
    /tl(?:\\x22|\\u0022)\s*:\s*(?:\\x22|\\u0022)(ADG-[^\\"]+)/,
    /ADG-[A-Za-z0-9_-]{8,}/,
    /(?:[?&;"']|\\u0026|\\x26)tl=([A-Za-z0-9_-]{8,})/
  ];
  for (const p of tlPatterns) {
    const m = html.match(p);
    if (m) { tl = m[1] || m[0]; break; }
  }
  let ds0Error = "";
  const ds0ErrMatch = html.match(/key:\s*['"]ds:0['"][^}]*data:\s*\[(\d+)\][^}]*errorHasStatus:\s*true/);
  if (ds0ErrMatch) ds0Error = ds0ErrMatch[1];
  return { at, dsh, tl, ds0Error };
}

function normalizeDpvUrl(raw) {
  if (!raw) return "";
  let u = raw
    .replace(/\\\//g, "/")
    .replace(/\\u003d/gi, "=")
    .replace(/\\u0026/gi, "&")
    .replace(/\\x3d/gi, "=")
    .replace(/\\x26/gi, "&")
    .replace(/&amp;/gi, "&")
    .replace(/#Intent;.*$/, "")
    .replace(/(&quot;|\\u0022|\\x22|["'<>\],\\]).*$/, "");
  if (u.startsWith("intent://")) {
    u = "https://" + u.slice("intent://".length);
  }
  if (u.startsWith("devicephoneverification/")) {
    u = "https://accounts.google.com/" + u;
  } else if (u.startsWith("/devicephoneverification/")) {
    u = "https://accounts.google.com" + u;
  } else if (u.startsWith("https://accounts.link.google/signin/devicephoneverification/")) {
    u = u.replace("https://accounts.link.google/signin/", "https://accounts.google.com/");
  } else if (u.startsWith("https://accounts.link.google/devicephoneverification/")) {
    u = u.replace("https://accounts.link.google/", "https://accounts.google.com/");
  }
  return u;
}

function extractBeginUrlFromHtml(html) {
  if (!html) return "";
  const normalized = html.replace(/\\\//g, "/");
  const patterns = [
    /(?:https?:|intent:)\/\/(?:accounts\.google\.com|accounts\.link\.google\/signin|accounts\.link\.google)\/devicephoneverification\/begin\?(?:flow=|flow\\u003d|flow\\x3d)[^"'\s<>]+/,
    /devicephoneverification\/begin\?(?:flow=|flow\\u003d|flow\\x3d)[^"'\s<>]+/
  ];
  for (const p of patterns) {
    const m = normalized.match(p);
    if (m) {
      const url = normalizeDpvUrl(m[0]);
      if (url.includes("devicephoneverification/begin?")) return url;
    }
  }
  return "";
}

function extractSmsFromHtml(html) {
  if (!html) return "";
  const normalized = html
    .replace(/\\\//g, "/")
    .replace(/\\u003d|\\x3d/gi, "=")
    .replace(/\\u0026|\\x26|&amp;/gi, "&")
    .replace(/\\u003f|\\x3f/gi, "?")
    .replace(/\\u003a|\\x3a/gi, ":")
    .replace(/\\u002b|\\x2b/gi, "+")
    .replace(/\\u0020|\\x20/gi, " ");
  const m = normalized.match(/(?:\\?["'])((?:sms|smsto):[^"'\r\n\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\r\n\\<>]{5,1000})(?:\\?["'])/i)
    || normalized.match(/(?:^|[\s(>\[="'\\])((?:sms|smsto):[^"'\s\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\s\\<>]{5,1000})/i);
  return m ? m[1].trim() : "";
}

async function resolveShortUrl(qrUrl, tabId) {
  const direct = normalizeDpvUrl(qrUrl);
  if (direct.includes("devicephoneverification/")) {
    return { targetUrl: direct, prefetchedHtml: "", smsUri: "" };
  }

  let finalUrl = qrUrl;
  let lastHtml = "";

  try {
    const r = await fetch(qrUrl, { credentials: "include" });
    finalUrl = r.url || qrUrl;
    lastHtml = await r.text();
    const smsUri = extractSmsFromHtml(lastHtml);
    if (finalUrl.includes("devicephoneverification/")) {
      return { targetUrl: normalizeDpvUrl(finalUrl), prefetchedHtml: lastHtml, smsUri };
    }
    const extracted = extractBeginUrlFromHtml(lastHtml);
    if (extracted) {
      return { targetUrl: extracted, prefetchedHtml: "", smsUri };
    }
  } catch (e) {}

  if (tabId && (finalUrl.startsWith("https://accounts.google.com/") || finalUrl.startsWith("https://accounts.link.google/"))) {
    try {
      const mainHtml = await fetchInMainWorld(tabId, finalUrl);
      const smsUri = extractSmsFromHtml(mainHtml);
      const extracted = extractBeginUrlFromHtml(mainHtml);
      if (extracted) {
        return { targetUrl: extracted, prefetchedHtml: "", smsUri };
      }
    } catch (e) {}
  }

  throw new Error("未能从短链页面提取 devicephoneverification 链接 (resolved: " + finalUrl.split("?")[0] + ")");
}

async function fetchInMainWorld(tabId, url) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: async (u) => {
      try {
        const r = await fetch(u, { credentials: "include" });
        return await r.text();
      } catch (e) { return ""; }
    },
    args: [url]
  });
  return (results && results[0] && results[0].result) ? results[0].result : "";
}

async function rpcInMainWorld(tabId, rpcid, payload, sourcePath, tl, at) {
  const results = await chrome.scripting.executeScript({
    target: { tabId },
    world: "MAIN",
    func: async (rpcid, payload, sourcePath, tl, at) => {
      const url = `https://accounts.google.com/devicephoneverification/_/DevicePhoneVerificationUi/data/batchexecute?rpcids=${rpcid}&source-path=${sourcePath}&hl=en&tl=${encodeURIComponent(tl)}&rt=c`;
      const body = new URLSearchParams({
        "f.req": JSON.stringify([[[rpcid, JSON.stringify(payload), null, "generic"]]]),
        "at": at
      });
      const r = await fetch(url, {
        method: "POST", credentials: "include",
        headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
        body: body.toString()
      });
      return { status: r.status, text: await r.text() };
    },
    args: [rpcid, payload, sourcePath, tl, at]
  });
  return (results && results[0] && results[0].result) ? results[0].result : { status: 0, text: "" };
}

async function rpcFallback(rpcid, payload, sourcePath, tl, at) {
  const url = `https://accounts.google.com/devicephoneverification/_/DevicePhoneVerificationUi/data/batchexecute?rpcids=${rpcid}&source-path=${sourcePath}&hl=en&tl=${encodeURIComponent(tl)}&rt=c`;
  const body = new URLSearchParams({
    "f.req": JSON.stringify([[[rpcid, JSON.stringify(payload), null, "generic"]]]),
    "at": at
  });
  const r = await fetch(url, {
    method: "POST", credentials: "include",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" },
    body: body.toString()
  });
  return { status: r.status, text: await r.text() };
}

async function callRpc(tabId, rpcid, payload, sourcePath, tl, at) {
  if (tabId) {
    try {
      const r = await rpcInMainWorld(tabId, rpcid, payload, sourcePath, tl, at);
      if (r && r.text) return r;
    } catch (e) {}
  }
  return await rpcFallback(rpcid, payload, sourcePath, tl, at);
}

async function handleDowngrade(qrUrl, tabId) {
  const cfg = await readStoredConfig();
  let targetUrl = qrUrl;
  let prefetchedHtml = "";
  let prefetchedSms = "";
  if (!qrUrl.includes("devicephoneverification/")) {
    const resolved = await resolveShortUrl(qrUrl, tabId);
    targetUrl = resolved.targetUrl;
    prefetchedHtml = resolved.prefetchedHtml || "";
    prefetchedSms = resolved.smsUri || "";
  } else {
    targetUrl = normalizeDpvUrl(qrUrl);
  }

  let at = "", dsh = "", tl = "", ds0Error = "";
  let lastHtml = "";

  if (tabId) {
    try {
      const html = await fetchInMainWorld(tabId, targetUrl);
      if (html) {
        lastHtml = html;
        ({ at, dsh, tl, ds0Error } = extractParams(html));
        if (!prefetchedSms) prefetchedSms = extractSmsFromHtml(html);
      }
    } catch (e) {}
  }

  if (!at || !dsh || !tl) {
    try {
      let html = prefetchedHtml;
      if (!html) {
        const resp = await fetch(targetUrl, { credentials: "include" });
        html = await resp.text();
      }
      if (html) {
        lastHtml = html;
        const ex = extractParams(html);
        if (!at && ex.at) at = ex.at;
        if (!dsh && ex.dsh) dsh = ex.dsh;
        if (!tl && ex.tl) tl = ex.tl;
        if (!ds0Error && ex.ds0Error) ds0Error = ex.ds0Error;
        if (!prefetchedSms) prefetchedSms = extractSmsFromHtml(html);
      }
    } catch (e) {}
  }

  if ((!at || !dsh || !tl) && !ds0Error && tabId) {
    try {
      const results = await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN",
        func: () => document.documentElement.innerHTML
      });
      if (results && results[0] && results[0].result) {
        const ex = extractParams(results[0].result);
        if (!at && ex.at) at = ex.at;
        if (!dsh && ex.dsh) dsh = ex.dsh;
        if (!tl && ex.tl) tl = ex.tl;
        if (!prefetchedSms) prefetchedSms = extractSmsFromHtml(results[0].result);
      }
    } catch (e) {}
  }

  if (!at || !dsh || !tl) {
    if (ds0Error) {
      const codeMatch = qrUrl.match(/g\.co\/verify\/([A-Za-z0-9_-]+)/);
      const codeHint = codeMatch ? " (" + codeMatch[1] + ")" : "";
      throw new Error("Google 服务端返回 ds:0 错误码 " + ds0Error + "：当前二维码" + codeHint + "已过期或失效。请重新发起登录或从 Cloud Shell Verify 重新生成新二维码");
    }
    const missing = [];
    if (!at) missing.push("SNlM0e");
    if (!dsh) missing.push("Qzxixc");
    if (!tl) missing.push("TL");
    const titleMatch = lastHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
    const pageTitle = titleMatch ? titleMatch[1].trim() : "";
    const urlPath = targetUrl.split("?")[0];
    throw new Error("未能提取: " + missing.join(" / ") + "（目标: " + urlPath + (pageTitle ? ", 标题: " + pageTitle : "") + "）");
  }

  const mypxRes = await callRpc(tabId, "MypxBd", [tl, dsh, false, null, null, false, null, null, "browser"], "%2Fdevicephoneverification%2Finitiate", tl, at);

  const consentUrl = `https://accounts.google.com/devicephoneverification/consent?flow=browser&plt&dsh=${encodeURIComponent(dsh)}&hl=en&tl=${encodeURIComponent(tl)}`;
  let rid = "";

  if (tabId) {
    try {
      const consentHtml = await fetchInMainWorld(tabId, consentUrl);
      if (!prefetchedSms) prefetchedSms = extractSmsFromHtml(consentHtml);
      const m = consentHtml.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
      if (m) rid = m[0];
    } catch (e) {}
  }
  if (!rid) {
    const consentResp = await fetch(consentUrl, { credentials: "include" });
    const consentHtml = await consentResp.text();
    if (!prefetchedSms) prefetchedSms = extractSmsFromHtml(consentHtml);
    const m = consentHtml.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
    if (!m) {
      throw new Error("未能从 consent 提取 UUID（MypxBd HTTP=" + mypxRes.status + "）");
    }
    rid = m[0];
  }

  const ydRes = await callRpc(tabId, "YDtwf", [null, rid, dsh, 7, null, tl, false], "%2Fdevicephoneverification%2Fmodacintro", tl, at);

  let ktdRes = { status: 0, text: "" };
  try {
    ktdRes = await callRpc(tabId, "MypxBd", [tl, dsh, false, null, true, null, null, null, "browser"], "%2Fdevicephoneverification%2Fmodacintro", tl, at);
  } catch (e) {}
  const err6Url = `https://accounts.google.com/devicephoneverification/error?et=6&flow=browser&dsh=${encodeURIComponent(dsh)}&hl=en&tl=${encodeURIComponent(tl)}`;
  try {
    if (tabId) {
      await fetchInMainWorld(tabId, err6Url);
    } else {
      await fetch(err6Url, { credentials: "include" });
    }
  } catch (e) {}

  return {
    ok: true,
    profile: cfg.profile,
    rid,
    targetUrl,
    smsUri: prefetchedSms || extractSmsFromHtml(ydRes.text) || extractSmsFromHtml(ktdRes.text) || "",
    mypxStatus: mypxRes.status,
    ydStatus: ydRes.status,
    ydResp: ydRes.text,
    ktdStatus: ktdRes.status,
    ktdResp: ktdRes.text
  };
}
