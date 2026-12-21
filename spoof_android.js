/**
 * Google QR SMS Auto - Main-world Android Pixel 8 Chrome Spoofing
 */
(() => {
  const UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  const APP_VERSION = "5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
  const BRANDS = [
    { brand: "Google Chrome", version: "131" },
    { brand: "Chromium", version: "131" },
    { brand: "Not_A Brand", version: "24" }
  ];
  const FULL_VERSION_LIST = [
    { brand: "Google Chrome", version: "131.0.6778.200" },
    { brand: "Chromium", version: "131.0.6778.200" },
    { brand: "Not_A Brand", version: "24.0.0.0" }
  ];
  const HIGH_ENTROPY = {
    architecture: "",
    bitness: "",
    brands: BRANDS.map(b => ({ ...b })),
    formFactors: ["Mobile"],
    fullVersionList: FULL_VERSION_LIST.map(b => ({ ...b })),
    mobile: true,
    model: "Pixel 8",
    platform: "Android",
    platformVersion: "14.0.0",
    uaFullVersion: "131.0.6778.200",
    wow64: false
  };
  const uaData = {
    brands: BRANDS.map(b => ({ ...b })),
    mobile: true,
    platform: "Android",
    getHighEntropyValues(hints) {
      const res = {
        brands: BRANDS.map(b => ({ ...b })),
        mobile: true,
        platform: "Android"
      };
      if (Array.isArray(hints)) {
        for (const h of hints) {
          if (Object.prototype.hasOwnProperty.call(HIGH_ENTROPY, h)) {
            res[h] = Array.isArray(HIGH_ENTROPY[h])
              ? HIGH_ENTROPY[h].map(x => (x && typeof x === "object" ? { ...x } : x))
              : HIGH_ENTROPY[h];
          }
        }
      }
      return Promise.resolve(res);
    },
    toJSON() {
      return {
        brands: BRANDS.map(b => ({ ...b })),
        mobile: true,
        platform: "Android"
      };
    }
  };
  const navProto = Object.getPrototypeOf(navigator);
  const defineNav = (prop, getter) => {
    try { Object.defineProperty(navigator, prop, { get: getter, configurable: true }); } catch (e) {}
    try { Object.defineProperty(navProto, prop, { get: getter, configurable: true }); } catch (e) {}
  };
  defineNav("userAgent", () => UA);
  defineNav("appVersion", () => APP_VERSION);
  defineNav("platform", () => "Linux armv8l");
  defineNav("vendor", () => "Google Inc.");
  defineNav("maxTouchPoints", () => 5);
  defineNav("userAgentData", () => uaData);
  try {
    Object.defineProperty(window, "__QR_SMS_SPOOF_PROFILE__", { value: "android", configurable: true });
  } catch (e) {}
})();
