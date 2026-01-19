// background.js ✅ FINAL WORKING VERSION

let lastTabContext = null;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // ✅ Save where selection happened (Flow-2)
  if (msg?.type === "SR_SAVE_TAB_CONTEXT") {
    lastTabContext = {
      tabId: sender.tab?.id,
      frameId: sender.frameId || 0,
    };
    return;
  }

  // ✅ After auth success, reopen reply box (Flow-2)
  if (msg?.type === "SR_AUTH_SUCCESS" && lastTabContext?.tabId) {
    chrome.tabs.sendMessage(lastTabContext.tabId, {
      type: "SR_OPEN_REPLY_BOX",
    });
    return;
  }

  // ✅ Flow-3: Ask website tab for login token
  if (msg?.type === "SR_GET_WEBSITE_AUTH") {
    chrome.tabs.query({}, async (tabs) => {
      const websiteTab = tabs.find((t) => {
        if (!t.url) return false;
        return (
          t.url.includes("localhost:5173") ||
          t.url.includes("127.0.0.1:5173")
        );
      });

      // ✅ If website not open → user not logged in
      if (!websiteTab?.id) {
        sendResponse({ token: null, reason: "Website tab not found" });
        return;
      }

      try {
        const results = await chrome.scripting.executeScript({
          target: { tabId: websiteTab.id },
          func: () => {
            // ✅ 1) sr_token system
            const srToken = localStorage.getItem("sr_token");
            if (srToken && srToken !== "null" && srToken !== "undefined") {
              return srToken;
            }

            // ✅ 2) Supabase system
            const supabaseKey = Object.keys(localStorage).find(
              (k) => k.startsWith("sb-") && k.endsWith("-auth-token")
            );

            if (!supabaseKey) return null;

            try {
              const raw = localStorage.getItem(supabaseKey);
              if (!raw) return null;

              const parsed = JSON.parse(raw);

              // ✅ Supabase stores inside: currentSession.access_token
              const accessToken =
                parsed?.access_token ||
                parsed?.currentSession?.access_token ||
                parsed?.session?.access_token ||
                null;

              return accessToken;
            } catch (e) {
              return null;
            }
          },
        });

        const token = results?.[0]?.result || null;

        // ✅ SEND BACK TO content.js
        sendResponse({ token });
      } catch (err) {
        sendResponse({ token: null, error: String(err) });
      }
    });

    return true; // ✅ VERY IMPORTANT (keeps sendResponse alive)
  }
});
