/**
 * Google QR SMS Auto (Google QMS) - Main-world External URI & Batchexecute Sniffer v2.2.0
 */
(() => {
  if (window.__QR_SMS_SNIFFER_INSTALLED__) return;
  window.__QR_SMS_SNIFFER_INSTALLED__ = true;

  if (!Array.isArray(window.__QR_SMS_SNIFF_QUEUE__)) {
    window.__QR_SMS_SNIFF_QUEUE__ = [];
  }

  function unescapeScanText(text) {
    if (!text || typeof text !== "string") return "";
    return text
      .replace(/\\{1,2}\//g, "/")
      .replace(/\\{1,2}u003d|\\{1,2}x3d/gi, "=")
      .replace(/\\{1,2}u0026|\\{1,2}x26|&amp;/gi, "&")
      .replace(/\\{1,2}u003f|\\{1,2}x3f/gi, "?")
      .replace(/\\{1,2}u003a|\\{1,2}x3a/gi, ":")
      .replace(/\\{1,2}u002b|\\{1,2}x2b/gi, "+")
      .replace(/\\{1,2}u0020|\\{1,2}x20/gi, " ")
      .replace(/\\{1,2}u0023|\\{1,2}x23/gi, "#");
  }

  function cleanMatchedUri(uri) {
    if (!uri) return "";
    let clean = uri.trim();
    if (!/^intent:/i.test(clean)) {
      clean = clean.replace(/[),;\]]+$/, "");
    }
    return clean;
  }

  function isExternalSmsUri(url) {
    return typeof url === "string" && /^(?:sms:|smsto:|intent:)/i.test(url.trim());
  }

  function emit(kind, url, detail) {
    try {
      const cleanUrl = cleanMatchedUri(String(url || ""));
      const item = {
        __qrSmsSniff: true,
        kind: String(kind || ""),
        url: cleanUrl,
        detail: String(detail || ""),
        ts: Date.now()
      };

      if (isExternalSmsUri(cleanUrl)) {
        try {
          sessionStorage.setItem("qr_sms_last_uri", cleanUrl);
          sessionStorage.setItem("qr_sms_last_kind", item.kind);
        } catch (e) {}
      }

      window.__QR_SMS_SNIFF_QUEUE__.push(item);
      if (window.__QR_SMS_SNIFF_QUEUE__.length > 50) {
        window.__QR_SMS_SNIFF_QUEUE__.shift();
      }

      window.postMessage(item, "*");
      if (window.top && window.top !== window) {
        try {
          window.top.postMessage(item, "*");
        } catch (e) {}
      }
    } catch (e) {}
  }

  function scanText(srcUrl, rawText, status) {
    if (!rawText || typeof rawText !== "string") return;
    const text = unescapeScanText(rawText);
    const seen = new Set();

    // 1) Quoted literals (including JSON-escaped \") so spaces inside SMS body are preserved
    const quotedRe = /(?:\\?["'])((?:sms|smsto):[^"'\r\n\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\r\n\\<>]{5,1000})(?:\\?["'])/gi;
    let m;
    while ((m = quotedRe.exec(text)) !== null) {
      const uri = cleanMatchedUri(m[1]);
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        emit(/^intent:/i.test(uri) ? "rpc_intent" : "rpc_sms", uri, "HTTP=" + status);
      }
    }

    // 2) Unquoted fallback matches
    const bareRe = /(?:^|[\s(>\[="'\\])((?:sms|smsto):[^"'\s\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\s\\<>]{5,1000})/gi;
    while ((m = bareRe.exec(text)) !== null) {
      const uri = cleanMatchedUri(m[1]);
      if (uri && !seen.has(uri)) {
        seen.add(uri);
        emit(/^intent:/i.test(uri) ? "rpc_intent" : "rpc_sms", uri, "HTTP=" + status);
      }
    }

    // 3) Check [3,null,4] or DevicePhoneVerification/IdvUpleveling RPC telemetry
    const has334 = text.includes("[3,null,4]");
    if (has334) {
      emit("rpc_334", "", (srcUrl ? srcUrl.split("?")[0] + " " : "") + "HTTP=" + status + " [3,null,4]");
    } else if (seen.size === 0 && srcUrl && (srcUrl.includes("DevicePhoneVerificationUi") || srcUrl.includes("IdvUplevelingUi"))) {
      const rpcM = srcUrl.match(/rpcids=([^&]+)/);
      emit("rpc", "", (rpcM ? rpcM[1] + " " : "") + "HTTP=" + status + " " + text.slice(0, 140).replace(/\s+/g, " "));
    }
  }

  // Expose helper for unit tests / diagnostics without leaking page data
  try {
    Object.defineProperty(window, "__QR_SMS_SNIFFER_UTILS__", {
      value: { unescapeScanText, cleanMatchedUri, scanText },
      configurable: true
    });
  } catch (e) {}

  // 1) Navigation API
  try {
    if (window.navigation && typeof window.navigation.addEventListener === "function") {
      window.navigation.addEventListener("navigate", (ev) => {
        const u = ev && ev.destination ? ev.destination.url : "";
        if (u && !/^https?:|^about:|^blob:|^data:|^javascript:/i.test(u)) {
          emit("nav", u, "navigation.navigate");
        }
      });
    }
  } catch (e) {}

  // 2) window.open
  try {
    const origOpen = window.open;
    window.open = function(url, ...rest) {
      if (typeof url === "string" && url && !/^https?:|^about:|^blank$|^javascript:/i.test(url)) {
        emit("window_open", url, "window.open");
      }
      return origOpen.apply(this, [url, ...rest]);
    };
  } catch (e) {}

  // 3) <a> click, DOM capture click & Element.setAttribute (href / src)
  try {
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function() {
      const href = this.getAttribute("href") || this.href || "";
      if (isExternalSmsUri(href)) {
        emit("anchor_click", href, "a.click()");
      }
      return origClick.apply(this, arguments);
    };

    document.addEventListener("click", (ev) => {
      const t = ev && ev.target && typeof ev.target.closest === "function"
        ? ev.target.closest("a[href], [data-href], [data-url], [data-sms-uri]")
        : null;
      if (!t) return;
      const href = t.getAttribute("href") || t.getAttribute("data-sms-uri") || t.getAttribute("data-href") || t.getAttribute("data-url") || t.href || "";
      if (isExternalSmsUri(href)) {
        emit("dom_click", href, t.tagName);
      }
    }, true);

    const origSetAttr = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function(name, val) {
      if ((name === "href" || name === "src" || name === "data-url" || name === "data-href" || name === "data-sms-uri") && isExternalSmsUri(val)) {
        emit("set_attr_" + name, val, this.tagName);
      }
      return origSetAttr.apply(this, arguments);
    };
  } catch (e) {}

  // 4) fetch hook
  try {
    const origFetch = window.fetch;
    window.fetch = async function(input, init) {
      const reqUrl = typeof input === "string" ? input : (input && input.url) || "";
      const resp = await origFetch.apply(this, arguments);
      try {
        if (
          reqUrl.includes("batchexecute") ||
          reqUrl.includes("devicephoneverification") ||
          reqUrl.includes("challenge") ||
          reqUrl.includes("uplevelingstep")
        ) {
          resp.clone().text().then(t => scanText(reqUrl, t, resp.status)).catch(() => {});
        }
      } catch (e) {}
      return resp;
    };
  } catch (e) {}

  // 5) XMLHttpRequest hook
  try {
    const origXhrOpen = XMLHttpRequest.prototype.open;
    const origXhrSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function(method, url) {
      this.__qrUrl = typeof url === "string" ? url : String(url || "");
      return origXhrOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function() {
      this.addEventListener("load", function() {
        try {
          const u = this.__qrUrl || "";
          if (
            u.includes("batchexecute") ||
            u.includes("devicephoneverification") ||
            u.includes("challenge") ||
            u.includes("uplevelingstep")
          ) {
            scanText(u, this.responseText || "", this.status);
          }
        } catch (e) {}
      });
      return origXhrSend.apply(this, arguments);
    };
  } catch (e) {}
})();
