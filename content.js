console.log("SimpleReply Extension Loaded");

/* =====================================================
   CONSTANTS
===================================================== */
const AUTH_TOKEN_KEY = "sr_auth_token";
const DAILY_LIMIT = 8;

// ✅ NEW: preferences persistence key
const PREF_STORAGE_KEY = "sr_preferences";

/* =====================================================
   GLOBAL STATE
===================================================== */
let floatBtn = null;
let replyBox = null;
let selectionRect = null;
let selectedText = "";
let lastPoints = "";

/* Preferences */
const selectedTones = new Set();
let selectedLength = "short";
let emailModeEnabled = false;

/* =====================================================
   ICON LOADER
===================================================== */
function safeIcon(file) {
  try {
    return chrome.runtime.getURL(file);
  } catch {
    return "";
  }
}

/* =====================================================
   ✅ PREFERENCE PERSISTENCE (NEW)
===================================================== */
function savePreferences() {
  const prefs = {
    tones: Array.from(selectedTones),
    length: selectedLength,
    emailMode: emailModeEnabled,
  };

  chrome.storage.local.set({ [PREF_STORAGE_KEY]: prefs }, () => {
    console.log("✅ Preferences saved:", prefs);
  });
}

function loadPreferences(callback) {
  chrome.storage.local.get([PREF_STORAGE_KEY], (res) => {
    const prefs = res[PREF_STORAGE_KEY];

    if (!prefs) {
      console.log("ℹ️ No saved preferences found, using defaults");
      callback?.();
      return;
    }

    console.log("✅ Preferences loaded:", prefs);

    // restore tones
    selectedTones.clear();
    (prefs.tones || []).forEach((t) => selectedTones.add(t));

    // restore length
    selectedLength = prefs.length || "short";

    // restore email mode
    emailModeEnabled = !!prefs.emailMode;

    callback?.();
  });
}

// ✅ load preferences once on script load
loadPreferences();

/* =====================================================
   ✅ LOGOUT SYNC FIX (NEW)
   If website token does NOT exist, remove extension token.
===================================================== */
function syncLogoutFromWebsite() {
  // Ask background if website has token
  chrome.runtime.sendMessage({ type: "SR_GET_WEBSITE_AUTH" }, (response) => {
    const websiteToken = response?.token;

    // If website token exists, user is still logged in -> do nothing
    if (websiteToken) return;

    // If website token missing, user logged out -> clear extension token
    chrome.storage.local.get([AUTH_TOKEN_KEY], (res) => {
      if (res[AUTH_TOKEN_KEY]) {
        console.log("🚪 Website logged out -> clearing extension token");
        chrome.storage.local.remove([AUTH_TOKEN_KEY]);
      }
    });
  });
}

// ✅ Run at load + after refresh automatically
syncLogoutFromWebsite();

/* =====================================================
   DAILY LIMIT
===================================================== */
function getRemainingGenerations() {
  const today = new Date().toDateString();
  let data = JSON.parse(localStorage.getItem("sr_daily_usage") || "{}");

  if (!data.date || data.date !== today) {
    data = { date: today, used: 0 };
    localStorage.setItem("sr_daily_usage", JSON.stringify(data));
  }

  return DAILY_LIMIT - data.used;
}

function incrementUsage() {
  const today = new Date().toDateString();
  let data = JSON.parse(localStorage.getItem("sr_daily_usage") || "{}");

  if (!data.date || data.date !== today) {
    data = { date: today, used: 0 };
  }

  data.used++;
  localStorage.setItem("sr_daily_usage", JSON.stringify(data));
}

/* =====================================================
   SELECTION + FLOAT BUTTON
===================================================== */
document.addEventListener("mouseup", (e) => {
  if (replyBox?.contains(e.target) || floatBtn?.contains(e.target)) return;

  const selection = window.getSelection();
  if (!selection || !selection.toString().trim()) {
    removeUI();
    return;
  }

  selectedText = selection.toString().trim();
  const range = selection.getRangeAt(0);
  selectionRect = range.getBoundingClientRect();

  showFloatBtn(
    selectionRect.left + window.scrollX + selectionRect.width / 2,
    selectionRect.bottom + window.scrollY + 6
  );
});

function showFloatBtn(x, y) {
  removeFloatBtn();

  floatBtn = document.createElement("div");
  floatBtn.className = "sr-btn-float";
  floatBtn.textContent = "⚡";
  floatBtn.style.left = `${x - 14}px`;
  floatBtn.style.top = `${y}px`;

  document.body.appendChild(floatBtn);
  floatBtn.onclick = checkAuthAndOpen;
}

function removeFloatBtn() {
  floatBtn?.remove();
  floatBtn = null;
}

/* =====================================================
   ✅ AUTH CHECK (FLOW-3 FINAL FIX) - UNCHANGED LOGIC
===================================================== */
function checkAuthAndOpen() {
  if (!window.chrome?.storage?.local) {
    console.log("❌ chrome.storage.local not available in this context");
    showLoginCard();
    return;
  }

  chrome.storage.local.get([AUTH_TOKEN_KEY], (res) => {
    const token = res[AUTH_TOKEN_KEY];

    console.log("✅ [Flow] Extension storage token =", token);

    // ✅ Flow-1: already logged in via extension
    if (token) {
      console.log("✅ [Flow-1] Token exists in extension. Opening box...");
      openReplyBox();
      return;
    }

    console.log(
      "⚡ [Flow-3] No extension token. Asking background for website token..."
    );

    chrome.runtime.sendMessage({ type: "SR_GET_WEBSITE_AUTH" }, (response) => {
      console.log("✅ [Flow-3] Background response =", response);

      const websiteToken = response?.token;

      if (websiteToken) {
        console.log(
          "✅ [Flow-3] Website token FOUND ✅ Saving to extension storage..."
        );

        chrome.storage.local.set({ [AUTH_TOKEN_KEY]: websiteToken }, () => {
          console.log("✅ [Flow-3] Saved token. Opening box...");
          openReplyBox();
        });

        return;
      }

      console.log("❌ [Flow] Not logged in anywhere. Showing login card...");
      showLoginCard();
    });
  });
}

/* =====================================================
   LOGIN CARD
===================================================== */
function showLoginCard() {
  removeReplyBox();

  replyBox = document.createElement("div");
  replyBox.className = "simplereply-box-float";

  replyBox.innerHTML = `
    <div class="sr-header-row"><span>Login Required</span></div>
    <div style="padding:16px;display:flex;flex-direction:column;gap:12px;">
      <p style="font-size:13px;color:#555;">Please login or sign up to continue.</p>
      <button id="sr-login" class="sr-pill-btn">Login</button>
      <button id="sr-signup" class="sr-pill-btn outline">Sign up</button>
    </div>
  `;

  positionReplyBox();
  document.body.appendChild(replyBox);

  document.querySelector("#sr-login").onclick = () => {
    savePendingSelection();
    chrome.runtime.sendMessage({ type: "SR_SAVE_TAB_CONTEXT" });
    window.open("http://localhost:5173/login?from=extension", "_blank");
  };

  document.querySelector("#sr-signup").onclick = () => {
    savePendingSelection();
    chrome.runtime.sendMessage({ type: "SR_SAVE_TAB_CONTEXT" });
    window.open("http://localhost:5173/signup?from=extension", "_blank");
  };
}

/* =====================================================
   MAIN REPLY BOX
===================================================== */
function openReplyBox() {
  removeReplyBox();

  // ✅ ensure saved prefs are loaded BEFORE UI opens
  loadPreferences(() => {
    replyBox = document.createElement("div");
    replyBox.className = "simplereply-box-float";

    replyBox.innerHTML = `
      <div id="sr-title" class="sr-header-row">
        <span>Key Points Include</span>
        <img src="${safeIcon(
          "preference.svg"
        )}" id="sr-pref-btn" class="sr-icon-btn">
      </div>

      <div class="sr-textarea-container">
        <textarea id="sr-points" class="sr-input" placeholder="Add points...">${lastPoints}</textarea>

        <div id="sr-actions">
          <div class="sr-bottom-bar">
            <span class="sr-info">
              <img src="${safeIcon("info.svg")}" class="sr-info-icon">
              ${getRemainingGenerations()} left today
            </span>
            <button id="sr-generate" class="sr-generate-btn">➜</button>
          </div>
        </div>
      </div>
    `;

    positionReplyBox();
    document.body.appendChild(replyBox);

    document.querySelector("#sr-pref-btn").onclick = showPreferences;
    document.querySelector("#sr-generate").onclick = generateReply;

    setTimeout(() => document.querySelector("#sr-points")?.focus(), 50);
  });
}

/* =====================================================
   GENERATED REPLY (WITH BACK + REGEN + COPY)
===================================================== */
function generateReply() {
  if (getRemainingGenerations() <= 0) {
    alert("Daily limit reached");
    return;
  }

  incrementUsage();

  const textarea = document.querySelector("#sr-points");
  lastPoints = textarea.value;
  textarea.readOnly = true;

  textarea.value =
    "Hi — thanks for the update. I’ll review this and get back to you shortly.";

  document.querySelector("#sr-title").innerHTML = `
    <img src="${safeIcon("back.svg")}" id="sr-back" class="sr-icon-btn">
    <span>Generated Reply</span>
  `;

  document.querySelector("#sr-actions").innerHTML = `
    <div class="sr-footer-row">
      <span class="sr-info">
        ${getRemainingGenerations()} left today
      </span>

      <div class="sr-btn-group">
        <button id="sr-regen" class="sr-pill-btn">
          <img src="${safeIcon(
            "regenerate.svg"
          )}" class="sr-small-icon"> Regenerate
        </button>

        <button id="sr-copy" class="sr-pill-btn outline">
          <img src="${safeIcon("copy.svg")}" class="sr-small-icon"> Copy
        </button>
      </div>
    </div>
  `;

  document.querySelector("#sr-back").onclick = openReplyBox;
  document.querySelector("#sr-regen").onclick = generateReply;
  document.querySelector("#sr-copy").onclick = () =>
    navigator.clipboard.writeText(textarea.value);
}

/* =====================================================
   PREFERENCES
===================================================== */
function showPreferences() {
  const container = document.querySelector(".sr-textarea-container");

  container.innerHTML = `
    <div style="padding:16px;display:flex;flex-direction:column;gap:18px;">

      <div class="sr-header-row">
        <img src="${safeIcon("back.svg")}" id="sr-pref-back" class="sr-icon-btn">
        <span>Configuration</span>
      </div>

      <div>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <label>TONE</label>
          <img src="${safeIcon("more.svg")}" id="sr-tone-more" class="sr-icon-btn">
        </div>

        <div class="sr-tone-pills">
          ${["formal", "casual"]
            .map(
              (t) => `
            <div class="sr-tone-pill ${
              selectedTones.has(t) ? "active" : ""
            }" data-tone="${t}">
              <div class="sr-tone-pill-dot"></div>${t}
            </div>`
            )
            .join("")}
        </div>
      </div>

      <div>
        <label>LENGTH</label>
        <div id="sr-length-group">
          ${["short", "medium", "long"]
            .map(
              (l) => `
            <button class="sr-length-btn ${
              selectedLength === l ? "active" : ""
            }" data-value="${l}">
              ${l}
            </button>`
            )
            .join("")}
        </div>
      </div>

      <label>
        <input type="checkbox" id="sr-email" ${
          emailModeEnabled ? "checked" : ""
        }>
        Email Mode
      </label>
    </div>
  `;

  document.querySelector("#sr-pref-back").onclick = openReplyBox;
  document.querySelector("#sr-tone-more").onclick = showToneMore;

  document.querySelectorAll(".sr-tone-pill").forEach((p) => {
    p.onclick = () => {
      const tone = p.dataset.tone;

      selectedTones.has(tone) ? selectedTones.delete(tone) : selectedTones.add(tone);

      savePreferences(); // ✅ save instantly
      showPreferences();
    };
  });

  document.querySelectorAll(".sr-length-btn").forEach((b) => {
    b.onclick = () => {
      selectedLength = b.dataset.value;

      savePreferences(); // ✅ save instantly
      showPreferences();
    };
  });

  document.querySelector("#sr-email").onchange = (e) => {
    emailModeEnabled = e.target.checked;

    savePreferences(); // ✅ save instantly
  };
}

/* =====================================================
   MORE TONES (WITH BACK)
===================================================== */
function showToneMore() {
  const container = document.querySelector(".sr-textarea-container");

  container.innerHTML = `
    <div style="padding:16px;display:flex;flex-direction:column;gap:14px;">
      <div class="sr-header-row">
        <img src="${safeIcon("back.svg")}" id="sr-tone-back" class="sr-icon-btn">
        <span>Select more tones</span>
      </div>

      <div class="sr-tone-pills">
        ${["friendly", "professional", "empathetic", "direct", "polite"]
          .map(
            (t) => `
          <div class="sr-tone-pill ${
            selectedTones.has(t) ? "active" : ""
          }" data-tone="${t}">
            <div class="sr-tone-pill-dot"></div>${t}
          </div>`
          )
          .join("")}
      </div>
    </div>
  `;

  document.querySelector("#sr-tone-back").onclick = showPreferences;

  document.querySelectorAll(".sr-tone-pill").forEach((p) => {
    p.onclick = () => {
      const tone = p.dataset.tone;

      selectedTones.has(tone) ? selectedTones.delete(tone) : selectedTones.add(tone);

      savePreferences(); // ✅ save instantly
      showToneMore();
    };
  });
}

/* =====================================================
   RESTORE AFTER LOGIN
===================================================== */
function savePendingSelection() {
  chrome.storage.local.set({
    sr_pending_text: selectedText,
    sr_pending_open: true,
  });
}

chrome.runtime.onMessage.addListener((msg) => {
  if (msg.type === "SR_OPEN_REPLY_BOX") {
    chrome.storage.local.get(["sr_pending_text", "sr_pending_open"], (data) => {
      if (!data.sr_pending_open) return;

      selectedText = data.sr_pending_text;

      // ✅ Make a usable rect even after redirect/refresh
      selectionRect = {
        left: window.innerWidth / 2 - 200,
        bottom: window.innerHeight / 2,
        width: 0,
        height: 0,
      };

      // ✅ remove pending state first (so it doesn't loop forever)
      chrome.storage.local.remove(["sr_pending_text", "sr_pending_open"], () => {
        // ✅ IMPORTANT: open replybox only if logged-in, else show login/signup
        checkAuthAndOpen();
      });
    });
  }
});

/* =====================================================
   CLEANUP
===================================================== */
function positionReplyBox() {
  replyBox.style.position = "absolute";
  replyBox.style.left = `${selectionRect.left + window.scrollX}px`;
  replyBox.style.top = `${selectionRect.bottom + window.scrollY + 10}px`;
  replyBox.style.zIndex = "999999";
}

function removeReplyBox() {
  replyBox?.remove();
  replyBox = null;
}

function removeUI() {
  removeFloatBtn();
  removeReplyBox();
}

/* =====================================================
   WEBSITE → EXTENSION AUTH BRIDGE (keep)
===================================================== */
window.addEventListener("message", (event) => {
  if (
    event.source !== window ||
    !event.data ||
    event.data.type !== "SR_WEBSITE_AUTH"
  ) {
    return;
  }

  const token = event.data.token;
  if (!token) return;

  chrome.storage.local.set({
    [AUTH_TOKEN_KEY]: token,
  });
});
