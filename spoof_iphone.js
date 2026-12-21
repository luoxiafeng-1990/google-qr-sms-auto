/**
 * Google QR SMS Auto - Main-world iPhone 17.5 Safari Spoofing
 */
(() => {
  const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const APP_VERSION = "5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1";
  const navProto = Object.getPrototypeOf(navigator);
  const defineNav = (prop, getter) => {
    try { Object.defineProperty(navigator, prop, { get: getter, configurable: true }); } catch (e) {}
    try { Object.defineProperty(navProto, prop, { get: getter, configurable: true }); } catch (e) {}
  };
  defineNav("userAgent", () => UA);
  defineNav("appVersion", () => APP_VERSION);
  defineNav("platform", () => "iPhone");
  defineNav("vendor", () => "Apple Computer, Inc.");
  defineNav("maxTouchPoints", () => 5);
  defineNav("userAgentData", () => undefined);
  try {
    Object.defineProperty(window, "__QR_SMS_SPOOF_PROFILE__", { value: "iphone", configurable: true });
  } catch (e) {}
})();
