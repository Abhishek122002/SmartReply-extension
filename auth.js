// auth.js

const hash = window.location.hash;
const params = new URLSearchParams(hash.replace("#", ""));
const token = params.get("token");

if (token) {
  chrome.storage.local.set(
    { sr_auth_token: token },
    () => {
      chrome.runtime.sendMessage({ type: "SR_AUTH_SUCCESS" });
      window.close();
    }
  );
}
