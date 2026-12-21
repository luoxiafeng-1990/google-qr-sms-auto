/**
 * Google QR SMS Auto (Google QMS) - Content Script v2.2.0
 * 借鉴与改编自: https://github.com/havenicec/google-qr-sms-helper (MIT License, Copyright (c) 2026 havenicec)
 * 以及 https://github.com/Dgkncn/google-qr-sms-auto-helper (MIT License)
 * v2.2.0: 全面支持 SMS/SMSTO/Intent/验证链接捕获、解析与多维度一键复制（短信链接 / 网关号码 / 短信内容 / 原始Intent / 标题栏快捷复制）。
 */
(() => {
  const normPath = location.pathname.replace(/\/+$/, "");
  const isCloudConsole = location.hostname === "console.cloud.google.com";
  const isQrPage = normPath.includes("/challenge/iap/qrcode");
  const isCrossflowPage = normPath.includes("/challenge/iap/crossflowstart") || normPath.includes("/challenge/iap/crossflowverify");
  const isSelectionPage = normPath.includes("/uplevelingstep/selection") || normPath.endsWith("/challenge/iap");
  const isDpvPage = normPath.includes("/devicephoneverification");
  const isChallengePage =
    normPath.includes("/v3/signin/challenge") ||
    normPath.includes("/shorturl") ||
    normPath.includes("/verify") ||
    location.hostname === "accounts.link.google";

  if (!isCloudConsole && !isQrPage && !isCrossflowPage && !isSelectionPage && !isDpvPage && !isChallengePage) return;
  if (document.getElementById("qr-sms-helper-panel")) return;

  // ==================== Helper: Clipboard & SMS URI Parser ====================
  async function copyText(text) {
    if (!text) return false;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch (e) {}
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0;pointer-events:none;";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, text.length);
      const ok = document.execCommand("copy");
      ta.remove();
      return Boolean(ok);
    } catch (e) {
      return false;
    }
  }

  function flashCopied(el, defaultLabel, okLabel = "✅ 已复制") {
    if (!el) return;
    if (el.__copyTimer) {
      clearTimeout(el.__copyTimer);
      el.__copyTimer = null;
    }
    const baseLabel = el.dataset.baseLabel || defaultLabel || el.textContent;
    el.dataset.baseLabel = baseLabel;
    el.textContent = okLabel;
    el.__copyTimer = setTimeout(() => {
      el.textContent = baseLabel;
      el.__copyTimer = null;
    }, 1800);
  }

  function bindCopyButton(el, getText, defaultLabel, okLabel = "✅ 已复制") {
    el.dataset.baseLabel = defaultLabel;
    el.textContent = defaultLabel;
    el.onclick = async (ev) => {
      if (ev) ev.stopPropagation();
      const val = typeof getText === "function" ? getText() : String(getText || "");
      if (!val) return;
      const ok = await copyText(val);
      flashCopied(el, defaultLabel, ok ? okLabel : "❌ 复制失败");
    };
  }

  function decodeSafe(s) {
    if (!s) return "";
    try {
      return decodeURIComponent(s);
    } catch (e) {
      return s;
    }
  }

  function unescapeRawText(text) {
    if (!text) return "";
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

  function parseSmsUri(rawUrl) {
    const raw = String(rawUrl || "").trim();
    if (!raw) return null;

    // Case 1: sms: or smsto:
    if (/^(?:sms|smsto):/i.test(raw)) {
      const isSmsto = /^smsto:/i.test(raw);
      const withoutScheme = raw.replace(/^(?:sms|smsto):(?:\/\/)?/i, "");
      const sepIdx = withoutScheme.search(/[?&;]/);
      let toPart = "";
      let bodyPart = "";
      let smsUri = raw;

      if (sepIdx >= 0) {
        toPart = decodeSafe(withoutScheme.slice(0, sepIdx).replace(/\/+$/, ""));
        let qs = withoutScheme.slice(sepIdx + 1);
        qs = qs.replace(/^[?&;]+/, "");
        const sp = new URLSearchParams(qs);
        bodyPart = sp.get("body") || sp.get("sms_body") || "";
        if (!bodyPart) {
          const bm = qs.match(/(?:^|[?&;])body=([^&]*)/i);
          if (bm) bodyPart = decodeSafe(bm[1]);
        }
      } else if (isSmsto && withoutScheme.includes(":")) {
        const colonIdx = withoutScheme.indexOf(":");
        toPart = decodeSafe(withoutScheme.slice(0, colonIdx).replace(/\/+$/, ""));
        bodyPart = decodeSafe(withoutScheme.slice(colonIdx + 1));
        smsUri = `sms:${toPart}${bodyPart ? "?body=" + encodeURIComponent(bodyPart) : ""}`;
      } else {
        toPart = decodeSafe(withoutScheme.replace(/\/+$/, ""));
      }

      if (isSmsto && sepIdx >= 0) {
        smsUri = `sms:${toPart}${bodyPart ? "?body=" + encodeURIComponent(bodyPart) : ""}`;
      }

      return {
        isSms: true,
        proto: isSmsto ? "smsto" : "sms",
        to: toPart,
        body: bodyPart,
        smsUri,
        rawUri: raw
      };
    }

    // Case 2: Android intent: URI
    if (/^intent:/i.test(raw)) {
      const hashIdx = raw.indexOf("#Intent;");
      const prefix = hashIdx >= 0 ? raw.slice("intent:".length, hashIdx) : raw.slice("intent:".length);
      const metaRaw = hashIdx >= 0 ? raw.slice(hashIdx + "#Intent;".length).replace(/;end$/i, "") : "";
      const meta = {};
      for (const seg of metaRaw.split(";")) {
        const eq = seg.indexOf("=");
        if (eq > 0) {
          meta[seg.slice(0, eq)] = seg.slice(eq + 1);
        }
      }

      const scheme = (meta.scheme || "").toLowerCase();
      const dataField = meta.data ? decodeSafe(meta.data) : "";
      let toPart = "";
      let bodyPart = "";

      if (dataField && /^(?:sms|smsto):/i.test(dataField)) {
        const inner = parseSmsUri(dataField);
        if (inner) {
          toPart = inner.to;
          bodyPart = inner.body;
        }
      }

      const cleanPrefix = prefix.replace(/^\/\//, "");
      if (!toPart && cleanPrefix && !cleanPrefix.startsWith("#")) {
        const sepIdx = cleanPrefix.search(/[?&]/);
        const addrCandidate = (sepIdx >= 0 ? cleanPrefix.slice(0, sepIdx) : cleanPrefix)
          .replace(/^(?:send|sendto)\//i, "")
          .replace(/\/+$/, "");
        if (/^\+?\d[\d\s-]{2,}$/.test(decodeSafe(addrCandidate))) {
          toPart = decodeSafe(addrCandidate);
        }
        if (sepIdx >= 0) {
          const sp = new URLSearchParams(cleanPrefix.slice(sepIdx + 1));
          bodyPart = bodyPart || sp.get("body") || sp.get("sms_body") || "";
        }
      }

      if (!toPart && meta["S.address"]) toPart = decodeSafe(meta["S.address"]);
      if (!toPart && meta["S.phone"]) toPart = decodeSafe(meta["S.phone"]);
      if (!bodyPart && meta["S.sms_body"]) bodyPart = decodeSafe(meta["S.sms_body"]);
      if (!bodyPart && meta["S.android.intent.extra.TEXT"]) bodyPart = decodeSafe(meta["S.android.intent.extra.TEXT"]);

      const looksLikeSms = scheme === "sms" || scheme === "smsto" || /^(?:sms|smsto):/i.test(dataField) || Boolean(bodyPart && toPart);
      const smsUri = looksLikeSms && (toPart || bodyPart)
        ? `sms:${toPart}${bodyPart ? "?body=" + encodeURIComponent(bodyPart) : ""}`
        : raw;

      return {
        isSms: looksLikeSms,
        proto: "intent",
        to: toPart,
        body: bodyPart,
        smsUri,
        rawUri: raw
      };
    }

    return null;
  }

  // ==================== Floating Panel UI ====================
  const panel = document.createElement("div");
  panel.id = "qr-sms-helper-panel";
  panel.style.cssText = "position:fixed;bottom:20px;right:20px;z-index:2147483647;background:linear-gradient(135deg,#1a73e8,#1557b0);color:#fff;padding:10px 12px;border-radius:12px;box-shadow:0 6px 20px rgba(0,0,0,0.34);font-family:system-ui,-apple-system,sans-serif;font-size:13px;display:flex;flex-direction:column;gap:8px;min-width:290px;max-width:370px;";

  const titleBar = document.createElement("div");
  titleBar.style.cssText = "font-weight:700;font-size:13px;display:flex;justify-content:space-between;align-items:center;gap:6px;cursor:move;user-select:none;touch-action:none;";
  titleBar.title = "按住拖动位置";

  const titleText = document.createElement("span");
  titleText.textContent = "⚡ Google QMS 助手 v2.2.0";
  titleText.style.cssText = "flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;";
  titleBar.appendChild(titleText);

  const titleCopyBtn = document.createElement("button");
  titleCopyBtn.type = "button";
  titleCopyBtn.style.cssText = "display:none;background:#fef08a;color:#1e293b;border:none;border-radius:5px;padding:3px 7px;font-size:11px;font-weight:700;cursor:pointer;line-height:1.2;flex-shrink:0;";
  titleCopyBtn.title = "一键复制当前短信/验证链接";
  titleBar.appendChild(titleCopyBtn);

  const collapseBtn = document.createElement("button");
  collapseBtn.type = "button";
  collapseBtn.textContent = "−";
  collapseBtn.title = "折叠 / 展开面板";
  collapseBtn.style.cssText = "background:rgba(255,255,255,0.2);color:#fff;border:none;border-radius:5px;width:24px;height:22px;font-weight:700;cursor:pointer;line-height:1;flex-shrink:0;";
  titleBar.appendChild(collapseBtn);
  panel.appendChild(titleBar);

  const bodyWrap = document.createElement("div");
  bodyWrap.style.cssText = "display:flex;flex-direction:column;gap:8px;";
  panel.appendChild(bodyWrap);

  // ---- Drag & Collapse Persistence ----
  const POS_KEY = "qr_sms_panel_pos";
  const COL_KEY = "qr_sms_panel_collapsed";
  function clampPos(left, top) {
    const rect = panel.getBoundingClientRect();
    const w = rect.width || 300;
    const h = rect.height || 44;
    const maxL = Math.max(8, window.innerWidth - w - 8);
    const maxT = Math.max(8, window.innerHeight - h - 8);
    return {
      left: Math.min(Math.max(8, left), maxL),
      top: Math.min(Math.max(8, top), maxT)
    };
  }
  function applyCollapsed(collapsed) {
    bodyWrap.style.display = collapsed ? "none" : "flex";
    collapseBtn.textContent = collapsed ? "+" : "−";
    panel.style.minWidth = collapsed ? "210px" : "290px";
    try { localStorage.setItem(COL_KEY, collapsed ? "1" : "0"); } catch (e) {}
  }
  titleCopyBtn.addEventListener("pointerdown", e => e.stopPropagation());
  collapseBtn.addEventListener("pointerdown", e => e.stopPropagation());
  collapseBtn.onclick = () => applyCollapsed(bodyWrap.style.display !== "none");

  titleBar.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const rect = panel.getBoundingClientRect();
    panel.style.bottom = "auto";
    panel.style.right = "auto";
    panel.style.left = rect.left + "px";
    panel.style.top = rect.top + "px";
    const offsetX = e.clientX - rect.left;
    const offsetY = e.clientY - rect.top;
    const onMove = (ev) => {
      const p = clampPos(ev.clientX - offsetX, ev.clientY - offsetY);
      panel.style.left = p.left + "px";
      panel.style.top = p.top + "px";
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      const r2 = panel.getBoundingClientRect();
      try { localStorage.setItem(POS_KEY, JSON.stringify({ left: Math.round(r2.left), top: Math.round(r2.top) })); } catch (err) {}
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  });

  // ---- Device Spoofing Switcher ----
  const profWrap = document.createElement("div");
  profWrap.style.cssText = "display:flex;flex-direction:column;gap:5px;background:rgba(0,0,0,0.18);padding:8px;border-radius:8px;";

  const profLabel = document.createElement("div");
  profLabel.style.cssText = "font-size:11px;color:#d2e3fc;";
  profLabel.textContent = "当前伪装: 读取中...";
  profWrap.appendChild(profLabel);

  const profBtnRow = document.createElement("div");
  profBtnRow.style.cssText = "display:flex;gap:4px;";
  const profDefs = [
    { id: "android", label: "Android Pixel 8", desc: "Pixel 8 + Sec-CH Android + armv8l" },
    { id: "iphone", label: "iPhone 17.5", desc: "iPhone 17.5 Safari + 剥离 Sec-CH" },
    { id: "ipad", label: "iPad Mini", desc: "iPad Mini 16.6 + 剥离 Sec-CH" }
  ];
  const profButtons = {};

  const consoleChkLabel = document.createElement("label");
  consoleChkLabel.style.cssText = "display:flex;align-items:center;gap:6px;font-size:11px;color:#e8f0fe;cursor:pointer;user-select:none;";
  const consoleChk = document.createElement("input");
  consoleChk.type = "checkbox";
  consoleChkLabel.appendChild(consoleChk);
  const consoleTxt = document.createElement("span");
  consoleTxt.textContent = "同时伪装 Console 页面";
  consoleChkLabel.appendChild(consoleTxt);

  let activeProfile = "android";
  function renderProfileButtons(curId, spoofConsole) {
    activeProfile = curId;
    consoleChk.checked = Boolean(spoofConsole);
    const activeDef = profDefs.find(d => d.id === curId) || profDefs[0];
    profLabel.textContent = `已启用: ${activeDef.label} (${activeDef.desc})`;
    for (const def of profDefs) {
      const b = profButtons[def.id];
      const isAct = def.id === curId;
      b.style.background = isAct ? "#ffffff" : "rgba(255,255,255,0.14)";
      b.style.color = isAct ? "#1557b0" : "#ffffff";
      b.style.fontWeight = isAct ? "700" : "500";
    }
  }

  async function switchProfile(newProfile, newConsole) {
    const res = await chrome.runtime.sendMessage({
      action: "setProfile",
      profile: newProfile,
      spoofConsole: newConsole
    });
    if (res && res.ok) {
      renderProfileButtons(res.profile, res.spoofConsole);
      statusEl.textContent = `✅ 已切换为 ${res.label}，请刷新当前页或点下方直开链接生效。`;
    }
  }

  for (const def of profDefs) {
    const pb = document.createElement("button");
    pb.type = "button";
    pb.textContent = def.label;
    pb.style.cssText = "flex:1;border:none;border-radius:5px;padding:5px 4px;font-size:11px;cursor:pointer;";
    pb.onclick = () => switchProfile(def.id, consoleChk.checked);
    profButtons[def.id] = pb;
    profBtnRow.appendChild(pb);
  }
  consoleChk.onchange = () => switchProfile(activeProfile, consoleChk.checked);

  profWrap.appendChild(profBtnRow);
  profWrap.appendChild(consoleChkLabel);
  bodyWrap.appendChild(profWrap);

  const statusEl = document.createElement("div");
  statusEl.style.cssText = "font-size:12px;color:#e8f0fe;word-break:break-word;line-height:1.45;";
  bodyWrap.appendChild(statusEl);

  // ---- QR / Verify Link One-Click Copy Card (primarily for QR Page) ----
  let activeQrCopyUrl = "";
  const qrLinkBox = document.createElement("div");
  qrLinkBox.style.cssText = "display:none;flex-direction:column;gap:5px;background:rgba(0,0,0,0.22);border:1px solid rgba(255,255,255,0.25);padding:7px 8px;border-radius:7px;font-size:11px;";

  const qrLinkHead = document.createElement("div");
  qrLinkHead.style.cssText = "font-weight:700;color:#fde68a;display:flex;justify-content:space-between;align-items:center;";
  qrLinkHead.textContent = "🔗 识别到的验证链接";
  qrLinkBox.appendChild(qrLinkHead);

  const qrLinkCode = document.createElement("div");
  qrLinkCode.style.cssText = "font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;background:rgba(0,0,0,0.28);padding:5px 6px;border-radius:4px;word-break:break-all;user-select:all;cursor:pointer;max-height:66px;overflow:auto;";
  qrLinkCode.title = "点击一键复制验证链接";
  qrLinkBox.appendChild(qrLinkCode);

  const qrLinkActions = document.createElement("div");
  qrLinkActions.style.cssText = "display:flex;gap:4px;flex-wrap:wrap;";

  const qrCopyBtn = document.createElement("button");
  qrCopyBtn.type = "button";
  qrCopyBtn.style.cssText = "flex:1;background:#fef08a;color:#1e293b;border:none;border-radius:4px;padding:5px 8px;font-size:11px;font-weight:700;cursor:pointer;";
  qrLinkActions.appendChild(qrCopyBtn);

  const qrResolveCopyBtn = document.createElement("button");
  qrResolveCopyBtn.type = "button";
  qrResolveCopyBtn.textContent = "📋 解析并复制 begin 链接";
  qrResolveCopyBtn.style.cssText = "flex:1;background:rgba(255,255,255,0.18);color:#fff;border:1px solid rgba(255,255,255,0.35);border-radius:4px;padding:5px 8px;font-size:11px;font-weight:600;cursor:pointer;";
  qrLinkActions.appendChild(qrResolveCopyBtn);

  qrLinkBox.appendChild(qrLinkActions);
  bodyWrap.appendChild(qrLinkBox);

  // ---- Captured Outbound MO-SMS / Intent One-Click Copy Card ----
  let activeSmsRecord = null;

  function syncTitleQuickCopy() {
    if (activeSmsRecord && activeSmsRecord.smsUri) {
      titleCopyBtn.style.display = "inline-block";
      bindCopyButton(titleCopyBtn, () => activeSmsRecord.smsUri, "📋 复制短信链接");
    } else if (activeQrCopyUrl) {
      titleCopyBtn.style.display = "inline-block";
      bindCopyButton(titleCopyBtn, () => activeQrCopyUrl, "📋 复制验证链接");
    } else {
      titleCopyBtn.style.display = "none";
    }
  }

  function setQrDetectedUrl(url) {
    if (!url) return;
    activeQrCopyUrl = url;
    qrLinkBox.style.display = "flex";
    qrLinkCode.textContent = url;
    qrLinkCode.onclick = async () => {
      const ok = await copyText(activeQrCopyUrl);
      flashCopied(qrCopyBtn, "📋 一键复制验证链接", ok ? "✅ 已复制链接" : "❌ 复制失败");
    };
    bindCopyButton(qrCopyBtn, () => activeQrCopyUrl, "📋 一键复制验证链接", "✅ 已复制链接");
    syncTitleQuickCopy();
  }

  const sniffBox = document.createElement("div");
  sniffBox.style.cssText = "display:none;flex-direction:column;gap:6px;background:rgba(0,0,0,0.30);border:1px solid rgba(254,240,138,0.55);padding:8px;border-radius:8px;font-size:11px;";

  const sniffHeader = document.createElement("div");
  sniffHeader.style.cssText = "display:flex;justify-content:space-between;align-items:center;gap:6px;";
  const sniffTitle = document.createElement("span");
  sniffTitle.style.cssText = "font-weight:700;color:#fef08a;";
  sniffTitle.textContent = "📩 已生成短信链接";
  const sniffClearBtn = document.createElement("button");
  sniffClearBtn.type = "button";
  sniffClearBtn.textContent = "清空";
  sniffClearBtn.title = "清除已保存的短信链接";
  sniffClearBtn.style.cssText = "background:rgba(255,255,255,0.14);color:#e2e8f0;border:none;border-radius:4px;padding:2px 6px;font-size:10px;cursor:pointer;";
  sniffHeader.appendChild(sniffTitle);
  sniffHeader.appendChild(sniffClearBtn);
  sniffBox.appendChild(sniffHeader);

  const sniffMeta = document.createElement("div");
  sniffMeta.style.cssText = "display:none;flex-direction:column;gap:2px;color:#e2e8f0;line-height:1.4;word-break:break-word;";
  sniffBox.appendChild(sniffMeta);

  const sniffLinkBox = document.createElement("div");
  sniffLinkBox.style.cssText = "font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;background:rgba(0,0,0,0.32);color:#fff;padding:6px;border-radius:5px;word-break:break-all;user-select:all;cursor:pointer;max-height:76px;overflow:auto;";
  sniffLinkBox.title = "点击一键复制短信链接";
  sniffBox.appendChild(sniffLinkBox);

  const sniffCopyPrimary = document.createElement("button");
  sniffCopyPrimary.type = "button";
  sniffCopyPrimary.style.cssText = "background:#fef08a;color:#1e293b;border:none;border-radius:5px;padding:6px 8px;font-size:12px;font-weight:700;cursor:pointer;width:100%;";
  sniffBox.appendChild(sniffCopyPrimary);

  const sniffSubBtns = document.createElement("div");
  sniffSubBtns.style.cssText = "display:flex;flex-wrap:wrap;gap:4px;";
  sniffBox.appendChild(sniffSubBtns);

  bodyWrap.appendChild(sniffBox);

  const rpcLogEl = document.createElement("div");
  rpcLogEl.style.cssText = "display:none;font-size:11px;color:#cbd5e1;background:rgba(0,0,0,0.18);padding:5px 7px;border-radius:6px;word-break:break-all;max-height:60px;overflow:auto;";
  bodyWrap.appendChild(rpcLogEl);

  function addSubCopyBtn(label, getText) {
    const b = document.createElement("button");
    b.type = "button";
    b.style.cssText = "flex:1 1 auto;background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.28);border-radius:4px;padding:4px 6px;font-size:11px;font-weight:600;cursor:pointer;";
    bindCopyButton(b, getText, label);
    sniffSubBtns.appendChild(b);
  }

  function renderSmsCapture(record, persist = true) {
    if (!record || !record.smsUri) return;
    activeSmsRecord = record;
    sniffBox.style.display = "flex";
    sniffTitle.textContent = record.proto === "intent"
      ? `📲 短信链接 [${record.kind || "intent"}]`
      : `📩 短信链接 [${record.kind || "sms"}]`;

    sniffLinkBox.textContent = record.smsUri;
    sniffLinkBox.onclick = async () => {
      const ok = await copyText(record.smsUri);
      flashCopied(sniffCopyPrimary, "📋 一键复制短信链接", ok ? "✅ 已复制短信链接" : "❌ 复制失败");
    };
    bindCopyButton(sniffCopyPrimary, () => record.smsUri, "📋 一键复制短信链接", "✅ 已复制短信链接");

    sniffMeta.innerHTML = "";
    if (record.to || record.body) {
      sniffMeta.style.display = "flex";
      if (record.to) {
        const line = document.createElement("div");
        line.textContent = `网关号码: ${record.to}`;
        sniffMeta.appendChild(line);
      }
      if (record.body) {
        const line = document.createElement("div");
        line.textContent = `短信内容: ${record.body}`;
        sniffMeta.appendChild(line);
      }
    } else {
      sniffMeta.style.display = "none";
    }

    sniffSubBtns.innerHTML = "";
    if (record.to) addSubCopyBtn("📋 复制号码", () => record.to);
    if (record.body) addSubCopyBtn("📋 复制内容", () => record.body);
    if (record.rawUri && record.rawUri !== record.smsUri) {
      addSubCopyBtn("📋 复制原 Intent", () => record.rawUri);
    }
    if (record.to || record.body) {
      addSubCopyBtn("📋 复制完整详情", () => {
        const lines = [];
        if (record.to) lines.push(`号码: ${record.to}`);
        if (record.body) lines.push(`内容: ${record.body}`);
        lines.push(`链接: ${record.smsUri}`);
        if (record.rawUri && record.rawUri !== record.smsUri) {
          lines.push(`原始URI: ${record.rawUri}`);
        }
        return lines.join("\n");
      });
    }

    syncTitleQuickCopy();

    if (persist) {
      try {
        chrome.storage.local.set({ qrSmsLastCapture: record }).catch(() => {});
      } catch (e) {}
    }
  }

  sniffClearBtn.onclick = () => {
    activeSmsRecord = null;
    sniffBox.style.display = "none";
    syncTitleQuickCopy();
    try { sessionStorage.removeItem("qr_sms_last_uri"); } catch (e) {}
    try { chrome.storage.local.remove(["qrSmsLastCapture"]).catch(() => {}); } catch (e) {}
  };

  function showSniffCapture(kind, url, detail, persist = true) {
    if (url && /^(?:sms|smsto|intent):/i.test(url)) {
      const parsed = parseSmsUri(url);
      if (parsed && parsed.smsUri) {
        renderSmsCapture({
          ...parsed,
          kind: kind || parsed.proto,
          capturedAt: Date.now()
        }, persist);
        return;
      }
    }
    if (url && (/^https?:\/\/g\.co\/verify\//i.test(url) || url.includes("devicephoneverification/begin?"))) {
      setQrDetectedUrl(url);
    }
    if (detail) {
      rpcLogEl.style.display = "block";
      rpcLogEl.textContent = `🛰️ RPC [${kind}]: ${detail}`;
    }
  }

  function scanDomForSmsLinks() {
    try {
      const els = document.querySelectorAll('a[href^="sms:"], a[href^="smsto:"], a[href^="intent:"], [data-sms-uri], [data-href^="sms:"], [data-url^="sms:"], [data-href^="intent:"], [data-url^="intent:"]');
      for (const el of els) {
        if (el.closest("#qr-sms-helper-panel")) continue;
        const u = el.getAttribute("href") || el.getAttribute("data-sms-uri") || el.getAttribute("data-href") || el.getAttribute("data-url") || "";
        if (u && /^(?:sms|smsto|intent):/i.test(u)) {
          showSniffCapture("dom", u, "");
          return true;
        }
      }
      // Scan <head> + <body> excluding our own #qr-sms-helper-panel so we never self-echo
      const chunks = [];
      if (document.head) chunks.push(document.head.innerHTML);
      if (document.body) {
        for (const ch of document.body.children) {
          if (ch.id === "qr-sms-helper-panel") continue;
          chunks.push(ch.outerHTML || "");
        }
      }
      const html = unescapeRawText(chunks.join("\n"));
      const m = html.match(/(?:\\?["'])((?:sms|smsto):[^"'\r\n\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\r\n\\<>]{5,1000})(?:\\?["'])/i)
        || html.match(/(?:^|[\s(>\[="'\\])((?:sms|smsto):[^"'\s\\<>]{3,600}|intent:(?:\/\/|#Intent;)[^"'\s\\<>]{5,1000})/i);
      if (m && m[1]) {
        showSniffCapture("html", m[1], "");
        return true;
      }
    } catch (e) {}
    return false;
  }

  window.addEventListener("message", (ev) => {
    const d = ev && ev.data;
    if (d && d.__qrSmsSniff) {
      showSniffCapture(d.kind, d.url, d.detail);
    }
  });

  // Drain any sniff events emitted before document_idle
  try {
    if (Array.isArray(window.__QR_SMS_SNIFF_QUEUE__)) {
      for (const d of window.__QR_SMS_SNIFF_QUEUE__) {
        if (d && d.__qrSmsSniff) showSniffCapture(d.kind, d.url, d.detail);
      }
    }
  } catch (e) {}

  try {
    const cachedUri = sessionStorage.getItem("qr_sms_last_uri");
    const cachedKind = sessionStorage.getItem("qr_sms_last_kind") || "cached";
    if (cachedUri) showSniffCapture(cachedKind, cachedUri, "", false);
  } catch (e) {}

  try {
    chrome.storage.local.get(["qrSmsLastCapture"]).then(res => {
      const cap = res && res.qrSmsLastCapture;
      if (!activeSmsRecord && cap && cap.smsUri && (!cap.capturedAt || Date.now() - cap.capturedAt < 30 * 60 * 1000)) {
        renderSmsCapture(cap, false);
      }
    }).catch(() => {});
  } catch (e) {}

  const btn = document.createElement("button");
  btn.type = "button";
  btn.style.cssText = "background:#fff;color:#1a73e8;border:none;padding:8px 12px;border-radius:6px;font-weight:600;cursor:pointer;font-size:12px;transition:opacity 0.2s;";
  bodyWrap.appendChild(btn);

  document.body.appendChild(panel);
  try {
    if (localStorage.getItem(COL_KEY) === "1") applyCollapsed(true);
    const savedPos = JSON.parse(localStorage.getItem(POS_KEY) || "null");
    if (savedPos && typeof savedPos.left === "number" && typeof savedPos.top === "number") {
      panel.style.bottom = "auto";
      panel.style.right = "auto";
      const p = clampPos(savedPos.left, savedPos.top);
      panel.style.left = p.left + "px";
      panel.style.top = p.top + "px";
    }
  } catch (e) {}
  window.addEventListener("resize", () => {
    if (panel.style.left && panel.style.left !== "auto") {
      const p = clampPos(parseFloat(panel.style.left), parseFloat(panel.style.top));
      panel.style.left = p.left + "px";
      panel.style.top = p.top + "px";
    }
  });

  try {
    chrome.runtime.sendMessage({ action: "getProfile" }).then(res => {
      if (res && res.ok) renderProfileButtons(res.profile, res.spoofConsole);
    }).catch(() => {});
  } catch (e) {}

  if (!isCloudConsole) {
    scanDomForSmsLinks();
    let scanTimer = null;
    try {
      const mo = new MutationObserver((mutations) => {
        if (mutations.every(m => m.target && m.target.closest && m.target.closest("#qr-sms-helper-panel"))) return;
        if (scanTimer) return;
        scanTimer = setTimeout(() => {
          scanTimer = null;
          scanDomForSmsLinks();
        }, 250);
      });
      mo.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["href", "data-sms-uri", "data-href", "data-url"] });
    } catch (e) {}
  }

  // ==================== 1. Cloud Console ====================
  if (isCloudConsole) {
    let shellClicked = false;
    let verifyClicked = false;
    statusEl.textContent = "🔄 正在检测 Cloud Shell Verify 弹窗...";
    btn.textContent = "手动触发 Cloud Shell Verify";

    function findVerifyButton() {
      for (const el of document.querySelectorAll("button, a, [role='button']")) {
        const t = (el.textContent || "").trim();
        if (t === "Verify" || t === "验证" || t === "Verify account" || t === "验证账号") return el;
      }
      return null;
    }

    function findCloudShellButton() {
      return document.querySelector(
        'button[aria-label*="Cloud Shell"], button[mattooltip*="Cloud Shell"], [id*="cloudshell-toggle"], [data-prober*="cloudshell"], button[aria-label*="激活 Cloud Shell"], button[aria-label*="Activate Cloud Shell"]'
      );
    }

    function tryTrigger(forceShell) {
      const vb = findVerifyButton();
      if (vb && !verifyClicked) { verifyClicked = true; statusEl.textContent = "✅ 检测到 Verify，自动点击..."; vb.click(); return true; }
      const sb = findCloudShellButton();
      if (sb && (!shellClicked || forceShell)) { shellClicked = true; sb.click(); statusEl.textContent = "✅ 已点 Cloud Shell，等待 Verify..."; }
      return false;
    }

    btn.onclick = () => { verifyClicked = false; tryTrigger(true); };
    const t = setInterval(() => { if (tryTrigger(false)) clearInterval(t); }, 1000);
    setTimeout(() => { if (!verifyClicked) tryTrigger(true); }, 5000);
  }

  // ==================== 2. QR Page ====================
  else if (isQrPage) {
    let isRunning = false;
    const initParams = new URLSearchParams(location.search);
    const initCont = initParams.get("continue") || "";
    const lastJumpAt = Number(sessionStorage.getItem("qr_sms_jumped_at") || "0");
    const recentlyBounced = lastJumpAt > 0 && (Date.now() - lastJumpAt) < 45000;

    const directBtn = document.createElement("button");
    directBtn.type = "button";
    directBtn.style.cssText = "background:#e8f0fe;color:#1557b0;border:none;padding:8px 12px;border-radius:6px;font-weight:700;cursor:pointer;font-size:12px;";
    directBtn.textContent = "📱 当前页直开 g.co/verify（测手机网页/自拍）";
    bodyWrap.insertBefore(directBtn, btn);

    const flowAndroidBtn = document.createElement("button");
    flowAndroidBtn.type = "button";
    flowAndroidBtn.style.cssText = "background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.4);padding:7px 12px;border-radius:6px;font-weight:600;cursor:pointer;font-size:12px;";
    flowAndroidBtn.textContent = "🧪 直开 begin?flow=android（实测原生桥拦截）";
    bodyWrap.appendChild(flowAndroidBtn);

    const altBtn = document.createElement("button");
    altBtn.type = "button";
    altBtn.style.cssText = "background:rgba(255,255,255,0.16);color:#fff;border:1px solid rgba(255,255,255,0.4);padding:7px 12px;border-radius:6px;font-weight:600;cursor:pointer;font-size:12px;";
    altBtn.textContent = "🚀 切换 Cloud Shell Verify 通道";
    altBtn.onclick = () => {
      sessionStorage.removeItem("qr_sms_jumped_at");
      chrome.runtime.sendMessage({ action: "startAutoFlow" });
    };
    bodyWrap.appendChild(altBtn);

    qrResolveCopyBtn.onclick = async () => {
      try {
        qrResolveCopyBtn.disabled = true;
        qrResolveCopyBtn.textContent = "解析中...";
        const qrUrl = activeQrCopyUrl || (await extractQrUrlFromPage());
        setQrDetectedUrl(qrUrl);
        const res = await chrome.runtime.sendMessage({ action: "resolveVerifyTarget", qrUrl });
        if (!res || !res.ok) throw new Error(res ? res.error : "解析失败");
        if (res.smsUri) showSniffCapture("resolved", res.smsUri, "");
        const resolvedUrl = res.targetUrl || res.androidUrl;
        setQrDetectedUrl(resolvedUrl);
        const ok = await copyText(resolvedUrl);
        flashCopied(qrResolveCopyBtn, "📋 解析并复制 begin 链接", ok ? "✅ 已复制 begin 链接" : "❌ 复制失败");
        statusEl.textContent = "✅ 已解析并复制验证链接，可直接发送至手机或浏览器打开。";
      } catch (e) {
        statusEl.textContent = "❌ " + (e && e.message ? e.message : String(e));
        qrResolveCopyBtn.textContent = "📋 解析并复制 begin 链接";
      } finally {
        qrResolveCopyBtn.disabled = false;
      }
    };

    directBtn.onclick = async () => {
      try {
        const qrUrl = activeQrCopyUrl || (await extractQrUrlFromPage());
        setQrDetectedUrl(qrUrl);
        statusEl.textContent = "✅ 已提取: " + qrUrl + "，正以当前伪装配置直开...";
        location.href = qrUrl;
      } catch (e) {
        statusEl.textContent = "❌ " + (e && e.message ? e.message : String(e));
      }
    };

    flowAndroidBtn.onclick = async () => {
      try {
        const qrUrl = activeQrCopyUrl || (await extractQrUrlFromPage());
        setQrDetectedUrl(qrUrl);
        statusEl.textContent = "🔄 正在解析 devicephoneverification/begin?flow=android...";
        const res = await chrome.runtime.sendMessage({ action: "resolveVerifyTarget", qrUrl });
        if (!res || !res.ok) throw new Error(res ? res.error : "解析失败");
        if (res.smsUri) showSniffCapture("resolved", res.smsUri, "");
        setQrDetectedUrl(res.androidUrl);
        location.href = res.androidUrl;
      } catch (e) {
        statusEl.textContent = "❌ " + (e && e.message ? e.message : String(e));
      }
    };

    // Auto-extract QR link so user can one-click copy immediately
    let qrPollCount = 0;
    const qrPollTimer = setInterval(async () => {
      qrPollCount++;
      try {
        const qrUrl = await extractQrUrlFromPage();
        if (qrUrl) {
          setQrDetectedUrl(qrUrl);
          clearInterval(qrPollTimer);
        }
      } catch (e) {}
      if (qrPollCount >= 30) clearInterval(qrPollTimer);
    }, 600);

    if (recentlyBounced || initCont.includes("idv_xdevice=1")) {
      statusEl.textContent = "⚠️ uplevelingstep 已将 idv_xdevice=1 跳回扫码页（已熔断）。请点上方按钮切换设备、复制链接或直开 g.co/verify 实测。";
    } else {
      statusEl.textContent = "💡 二维码识别后可直接「一键复制验证链接」，或点「直开 g.co/verify」/「[3,null,4] 降级」。";
    }
    btn.textContent = "⚡ 执行 [3,null,4] RPC 降级 -> selection";
    btn.onclick = () => {
      if (isRunning) return;
      sessionStorage.removeItem("qr_sms_jumped_at");
      runDowngrade(true);
    };
  }

  // ==================== 3. Crossflow Page ====================
  else if (isCrossflowPage) {
    statusEl.textContent = "ℹ️ 当前为 crossflow 设备检测页（已停止自动点击，不再误点语言下拉）。若持续转圈，请切为 iPhone 17.5 后点下方重试。";

    const fixLangBtn = document.createElement("button");
    fixLangBtn.type = "button";
    fixLangBtn.style.cssText = "background:#e8f0fe;color:#1557b0;border:none;padding:8px 12px;border-radius:6px;font-weight:700;cursor:pointer;font-size:12px;";
    fixLangBtn.textContent = "🇨🇳 恢复简体中文并刷新 (hl=zh-CN)";
    fixLangBtn.onclick = () => {
      const u = new URL(location.href);
      u.searchParams.set("hl", "zh-CN");
      location.replace(u.toString());
    };
    bodyWrap.insertBefore(fixLangBtn, btn);

    btn.textContent = "🚀 切换 Cloud Shell Verify 通道";
    btn.onclick = () => chrome.runtime.sendMessage({ action: "startAutoFlow" });
  }

  // ==================== 4. Selection Page ====================
  else if (isSelectionPage) {
    let optionSelected = false;
    statusEl.textContent = "🔄 自动选择「短信 (SMS)」...";
    btn.textContent = "自动勾选短信并下一步";

    function autoSelectSms() {
      const phoneInput = document.querySelector('input[type="tel"], input[autocomplete="tel"], input[name*="phone" i], input[id*="phone" i]');
      if (phoneInput && phoneInput.offsetParent !== null) {
        statusEl.textContent = "🎉 已弹出短信手机号输入框！";
        btn.style.display = "none";
        phoneInput.focus();
        return true;
      }
      if (optionSelected) return false;

      const radios = Array.from(document.querySelectorAll('input[type="radio"], [role="radio"]'))
        .filter(r => !r.closest('footer, [role="listbox"], [role="menu"]'));
      let smsTarget = null;
      for (const r of radios) {
        const ct = (r.closest("label, li, div")?.textContent || r.getAttribute("aria-label") || "").toLowerCase();
        if (ct.includes("text message") || ct.includes("sms") || ct.includes("短信") || ct.includes("文字訊息")) { smsTarget = r; break; }
      }
      if (smsTarget) {
        optionSelected = true;
        smsTarget.click();
        const pl = smsTarget.closest("label, [role='radio']");
        if (pl && pl !== smsTarget) pl.click();
        statusEl.textContent = "✅ 已勾选 SMS，正在点下一步...";
        setTimeout(() => {
          const nb = Array.from(document.querySelectorAll('button, [role="button"], input[type="submit"]')).find(b => {
            const t = (b.textContent || b.value || "").trim().toLowerCase();
            return t === "next" || t === "下一步" || t === "继续" || t === "continue" || t === "send" || t === "发送";
          });
          if (nb) nb.click();
        }, 600);
      }
      return false;
    }

    btn.onclick = () => { optionSelected = false; autoSelectSms(); };
    const st = setInterval(() => { if (autoSelectSms()) clearInterval(st); }, 800);
  }

  // ==================== 5. DevicePhoneVerification / ShortUrl / Other Challenge ====================
  else {
    let lastRouteKey = "";
    function updateDynamicStatus() {
      const routeKey = location.pathname + "|" + location.search;
      if (routeKey === lastRouteKey) return;
      lastRouteKey = routeKey;
      const p = location.pathname.replace(/\/+$/, "");
      const usp = new URLSearchParams(location.search);
      const et = usp.get("et");
      const flowParam = usp.get("flow") || "";
      if (p.includes("/devicephoneverification/verify")) {
        statusEl.textContent = `⚠️ 当前停在 ${p} (flow=${flowParam || "browser"})：若捕获到下方短信链接，可直接点击「一键复制短信链接」发往手机。`;
      } else if (p.includes("/devicephoneverification") && et === "6") {
        statusEl.textContent = "⚠️ et=6：服务端拒绝网页浏览器（仅限 Android GMS 原生设备）。";
      } else if (p.includes("/devicephoneverification") && et === "5") {
        statusEl.textContent = "⚠️ et=5：缺少 GMS GetVerificationStatusRpc (Ra) 或 iOSGuard 原生签名桥接，浏览器无法伪造。";
      } else {
        statusEl.textContent = "ℹ️ 当前路径: " + p + "。如页面生成 sms:/intent: 链接将自动显示在上方供一键复制。";
      }
    }
    updateDynamicStatus();
    setInterval(updateDynamicStatus, 600);
    btn.textContent = "🚀 返回 Cloud Shell Verify";
    btn.onclick = () => chrome.runtime.sendMessage({ action: "startAutoFlow" });
  }

  // ==================== Helper: QR extraction ====================
  async function extractQrUrlFromPage() {
    if ("BarcodeDetector" in window) {
      const detector = new BarcodeDetector({ formats: ["qr_code"] });
      for (const el of document.querySelectorAll("img, canvas")) {
        try {
          if (el.clientWidth > 80 && el.clientHeight > 80) {
            const c = document.createElement("canvas");
            c.width = el.naturalWidth || el.clientWidth || 300;
            c.height = el.naturalHeight || el.clientHeight || 300;
            const ctx = c.getContext("2d");
            ctx.fillStyle = "#fff";
            ctx.fillRect(0, 0, c.width, c.height);
            ctx.drawImage(el, 0, 0, c.width, c.height);
            const codes = await detector.detect(c);
            if (codes && codes.length > 0 && codes[0].rawValue) return codes[0].rawValue;
          }
        } catch (e) {}
      }
    }
    const bodyText = document.body.innerText || "";
    const sm = bodyText.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (sm) return "https://" + sm[0];
    const html = document.documentElement.innerHTML.replace(/\\\//g, "/");
    const hm = html.match(/https:\/\/(?:accounts\.google\.com|accounts\.link\.google\/signin|accounts\.link\.google)\/devicephoneverification\/begin\?[^"'\s<>]+/);
    if (hm) {
      return hm[0]
        .replace(/\\u003d/gi, "=")
        .replace(/\\u0026/gi, "&")
        .replace(/&amp;/gi, "&")
        .replace(/(&quot;|\\u0022|["'\]\\,]).*$/, "")
        .replace("https://accounts.link.google/signin/", "https://accounts.google.com/")
        .replace("https://accounts.link.google/", "https://accounts.google.com/");
    }
    const hsm = html.match(/g\.co\/verify\/[A-Za-z0-9_-]+/);
    if (hsm) return "https://" + hsm[0];
    const qrEl = document.querySelector("[data-qr-url], [data-url]");
    if (qrEl) {
      const u = qrEl.getAttribute("data-qr-url") || qrEl.getAttribute("data-url");
      if (u && (u.includes("g.co") || u.includes("devicephoneverification"))) return u;
    }
    throw new Error("未能识别二维码");
  }

  // ==================== Helper: downgrade flow ====================
  async function runDowngrade(isManual, preExtractedUrl) {
    try {
      btn.disabled = true;
      btn.textContent = "正在识别并注入...";
      const qrUrl = preExtractedUrl || (await extractQrUrlFromPage());
      setQrDetectedUrl(qrUrl);
      statusEl.textContent = "✅ 已识别二维码，正在后台执行 [3,null,4] RPC...";

      const res = await chrome.runtime.sendMessage({ action: "downgradeQr", qrUrl });
      if (!res || !res.ok) {
        throw new Error(res ? res.error : "后台请求失败");
      }
      if (res.smsUri) {
        showSniffCapture("rpc_downgrade", res.smsUri, "");
      }

      const hasMarker = typeof res.ydResp === "string" && res.ydResp.includes("[3,null,4]");
      const diagTag = `[${res.profile || activeProfile} | Mypx=${res.mypxStatus} YD=${res.ydStatus}]`;
      if (hasMarker) {
        for (let sec = 4; sec > 0; sec--) {
          statusEl.textContent = `✅ [3,null,4] + et=6 已提交 ${diagTag}！等待轮询 (${sec}s)...`;
          await new Promise(r => setTimeout(r, 1000));
        }
      } else {
        statusEl.textContent = `⚠️ 未见 [3,null,4] ${diagTag}，尝试跳转...`;
      }

      const params = new URLSearchParams(location.search);
      let cont = params.get("continue") || "";
      let targetUrl = "";
      if (cont && cont.startsWith("https://accounts.google.com/uplevelingstep/")) {
        cont = cont.replace(/([?&])idv_xdevice=[^&]*&?/g, "$1").replace(/[?&]$/, "");
        cont = cont.replace(/([?&])authuser(&|$)/, "$1authuser=0$2");
        targetUrl = cont + (cont.includes("?") ? "&" : "?") + "idv_xdevice=1";
      } else {
        targetUrl = location.href.replace("/challenge/iap/qrcode", "/challenge/iap");
        targetUrl = targetUrl.replace(/([?&])idv_xdevice=[^&]*&?/g, "$1").replace(/[?&]$/, "");
        targetUrl += (targetUrl.includes("?") ? "&" : "?") + "idv_xdevice=1";
      }
      sessionStorage.setItem("qr_sms_jumped_at", String(Date.now()));
      statusEl.textContent = "✅ 正在跳转至 uplevelingstep/selection...";
      location.replace(targetUrl);
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      statusEl.textContent = "❌ " + (msg.startsWith("Error:") ? msg : "Error: " + msg);
      btn.disabled = false;
      btn.textContent = "⚡ 执行 [3,null,4] RPC 降级 -> selection";
    }
  }
})();
