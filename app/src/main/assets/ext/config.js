/* config.js – set this ONCE before you give the extension to customers.
 *
 * licenseServerUrl: the HTTPS base address of your license server (see license-server/DEPLOY.txt). Example: 'https://license.yourdomain.com'
 *
 * With a server URL set, the extension enforces what a stand-alone extension cannot:
 *   - the license period is counted from the FIRST activation, even after the extension is removed
 *     and added again;
 *   - one license key works on one browser only.
 * With the URL empty, the extension runs in LOCAL MODE: keys are still checked and expire, but a
 * reinstall starts fresh and a key can be used on several browsers. */
globalThis.ASP_CONFIG = {
  licenseServerUrl: 'https://asp-license.sheikhsumonbdmj.workers.dev',
  otpRelayUrl: 'https://asp-otp-relay.sheikhsumonbdmj.workers.dev',     // built-in phone-OTP server; the OTP tab can replace it (clear the box and save = this one again)
  offlineGraceHours: 72
};
