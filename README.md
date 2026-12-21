# Google QR SMS Auto (Google QMS)

<p align="center">
  <img src="https://img.shields.io/badge/Manifest-V3-1a73e8?style=flat-square&logo=googlechrome&logoColor=white" alt="Manifest V3" />
  <img src="https://img.shields.io/badge/Version-2.2.0-34a853?style=flat-square" alt="Version 2.2.0" />
  <img src="https://img.shields.io/badge/License-MIT-fbbc04?style=flat-square" alt="MIT License" />
  <img src="https://img.shields.io/badge/Platform-Chrome%20%7C%20Edge%20%7C%20Brave-ea4335?style=flat-square" alt="Platform" />
</p>

<p align="center">
  <b>Google QMS / QR-to-SMS 浏览器扩展：一键触发 Cloud Shell 验证、全链路设备伪装切换（Android / iPhone / iPad）、自动捕获 <code>sms:</code> / <code>smsto:</code> / <code>intent:</code> 与二维码验证链接，并支持多维度一键复制。</b><br/>
  Chrome MV3 extension for Google Cloud Shell Verify automation, aligned device spoofing, <code>[3,null,4]</code> RPC downgrade fallback, and one-click copy of generated SMS &amp; verification links.
</p>

---

## ✨ 核心功能 (Features)

1. **工具栏图标一键启动 (`chrome.action.onClicked`)**
   - 已登录 Google 账号后点击扩展图标，直接跳转 `https://console.cloud.google.com/?cloudshell=true&auto_qr_sms=1`，自动检测并点击 Cloud Shell `[>_]` 与 `Verify` 按钮。
2. **全链路设备环境伪装切换 (`DNR` + `MAIN world`)**
   - 支持 **Android Pixel 8 Chrome**、**iPhone 17.5 Safari**、**iPad Mini 16.6 Safari** 三档一键切换，可选「同时伪装 Console 页面」。
   - 通过 `declarativeNetRequest` 同步修改 `User-Agent` 与 `Sec-CH-UA-*` 请求头，并由 `spoof_android.js` / `spoof_iphone.js` / `spoof_ipad.js` 在 `MAIN` world 严格对齐 `navigator` 与 `navigator.userAgentData`。
3. **生成的短信链接 / 验证链接自动捕获与一键复制（v2.2.0 重点升级）**
   - **多通道实时嗅探 (`net_sniffer.js`, `MAIN` world, `all_frames: true`)**：拦截 `navigation.navigate`、`window.open`、`a.click()`、DOM 点击捕获、`setAttribute`、`fetch` 与 `XMLHttpRequest`（覆盖 `batchexecute` / `devicephoneverification` / `challenge` / `uplevelingstep`，完整反转义 `\u003d` / `\x3d` / `\u0026` / `\/`）。
   - **页面 DOM & HTML 自动扫描**：自动识别页面内渲染的 `sms:` / `smsto:` / `intent:` 链接与内联数据，即使在无 `xdg-open` 的桌面环境下也能无损拿到完整链接。
   - **Android `intent:` 自动标准化为 `sms:`**：自动解析 `#Intent;...;end` 中的 `data`、`S.address`、`S.sms_body` 等字段并合成通用 `sms:<号码>?body=<内容>` 链接，同时保留原始 `intent:` URI。
   - **多维度一键复制 + 跨跳转持久化**：
     - **一键复制短信链接**：纯 `sms:...` 链接直达剪贴板（含 `navigator.clipboard.writeText` 与 `execCommand('copy')` 双重兜底）。
     - **分项复制**：支持一键单独复制 **网关号码**、**短信内容**、**原始 Intent**、**完整详情**。
     - **标题栏快捷复制**：即使悬浮面板处于折叠状态，标题栏也会在捕获到链接后显示 `📋 复制短信链接` 快捷按钮。
     - **二维码验证链接一键复制**：进入 `/challenge/iap/qrcode` 页面自动识别 `g.co/verify/...` 链接，并支持一键「解析并复制 `begin` 链接」。
     - **跨重定向保留**：捕获结果同步持久化到 `chrome.storage.local`（可手动清空），页面跳转不会丢失链接。
4. **可拖拽折叠悬浮面板 & `[3,null,4]` RPC 降级通道**
   - 支持自由拖动位置并持久化（`localStorage`）、一键折叠/展开、直开 `g.co/verify`、直开 `begin?flow=android`、执行 `[3,null,4]` RPC 降级与自动勾选 SMS 单选框。

---

## 📦 安装教程 (Installation)

### 方式 1：通过 Git 克隆
```bash
git clone https://github.com/luoxiafeng-1990/google-qr-sms-auto.git
```

### 方式 2：加载已解压的扩展程序
1. 克隆或下载本仓库源码到本地目录。
2. 打开 Chrome / Edge / Brave，访问 `chrome://extensions/`（Edge 访问 `edge://extensions/`）。
3. 开启右上角 **开发者模式 (Developer mode)**。
4. 点击 **加载已解压的扩展程序 (Load unpacked)**，选择本项目目录。
5. 在浏览器右上角固定扩展图标即可使用。

---

## 🚀 使用流程 (Usage)

1. 在浏览器中登录目标 Google 账号。
2. 点击扩展图标，自动进入 Cloud Console 并触发 Cloud Shell `Verify`。
3. 在二维码或验证页中：
   - 悬浮面板顶部可切换 **Android Pixel 8 / iPhone 17.5 / iPad Mini** 伪装环境；
   - 二维码页会自动显示识别出的 `g.co/verify/...` 验证链接，支持 **一键复制验证链接** 或 **解析并复制 begin 链接**；
   - 当页面或 `batchexecute` 生成外发 MO-SMS（`sms:` / `smsto:` / `intent:`）时，面板会自动高亮显示短信链接与解析出的号码/正文，点击 **「📋 一键复制短信链接」** 即可直接复制到剪贴板。

---

## 📁 目录结构 (Project Structure)

```text
google-qr-sms-auto/
├── manifest.json      # Chrome MV3 清单（含 all_frames MAIN world sniffer 与权限配置）
├── background.js      # 工具栏一键启动、DNR 请求头伪装、短链解析与 [3,null,4] RPC 注入
├── content.js         # 悬浮面板、拖拽折叠、DOM/HTML 扫描、SMS/Intent 解析与一键复制 UI
├── net_sniffer.js     # MAIN world 外部 URI (sms:/smsto:/intent:) 与 batchexecute 响应捕获器
├── spoof_android.js   # Android Pixel 8 Chrome navigator / userAgentData 对齐脚本
├── spoof_iphone.js    # iPhone 17.5 Safari navigator 对齐脚本
├── spoof_ipad.js      # iPad Mini 16.6 Safari navigator 对齐脚本
├── .gitignore
├── LICENSE            # MIT 开源许可证
└── README.md
```

---

## 🙏 致谢与借鉴出处 (Credits & Acknowledgements)

本项目基于以下开源项目二次开发与升级，特此向原作者致谢：

- **[havenicec/google-qr-sms-helper](https://github.com/havenicec/google-qr-sms-helper)**（MIT License）：Cloud Shell `Verify` 入口方案、`MypxBd` + `YDtwf` `[3,null,4]` RPC 降级思路及 `iPad Mini` 全链路环境对齐。
- **[Dgkncn/google-qr-sms-auto-helper](https://github.com/Dgkncn/google-qr-sms-auto-helper)**（MIT License）：工具栏一键启动、全自动轮询与三档提取降级框架。

---

## 📋 更新日志 (Changelog)

### v2.2.0
- 新增「生成的短信链接」完整捕获与一键复制体系：
  - `net_sniffer.js` 修复 JSON/JS 转义字符（`\u003d` / `\x3d` / `\u0026` / `\/`）截断 `?body=` 的问题，新增 `intent:#Intent;...;end` 与 DOM `click` 捕获，并开启 `all_frames: true` + `window.top` 转发。
  - 新增初始 HTML & DOM `MutationObserver` 扫描，直接捕获 SSR 渲染的 `sms:`/`smsto:`/`intent:` 链接。
  - 新增 `intent:` 转标准 `sms:` 合成解析，提供 **一键复制短信链接**、**复制号码**、**复制内容**、**复制原 Intent**、**复制完整详情** 及 **标题栏快捷复制按钮**。
  - 二维码页面新增自动提取验证链接并支持 **一键复制验证链接** / **解析并复制 begin 链接**。
  - 新增 `chrome.storage.local` 跨页面跳转持久化与 `execCommand('copy')` 剪贴板兜底。
  - 修复 `resolveVerifyTarget` 在缺失 `flow=` 参数时未追加 `flow=android` 的边界问题，清理冗余未引用文件 `ua_spoof.js`。

### v2.1.5 – v2.1.8
- 支持拖拽定位与折叠状态持久化；新增 Android Pixel 8 / iPhone 17.5 / iPad Mini 三档请求头与 `MAIN` world `navigator` 全对齐切换；新增 `net_sniffer.js` 捕获外发 URI。

---

## 📄 开源协议 (License)

本项目遵循 [MIT License](./LICENSE) 开源。
