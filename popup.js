// Fake history for now (frontend only)
const mockHistory = [
  {
    text: "Thanks for reaching out! I’ll review this and get back to you shortly.",
    time: "2 mins ago"
  },
  {
    text: "Appreciate the update — we’ll align internally and follow up.",
    time: "Today"
  }
];

const list = document.getElementById("historyList");
const empty = document.getElementById("emptyState");

function renderHistory() {
  if (!mockHistory.length) {
    empty.style.display = "block";
    return;
  }

  mockHistory.forEach(item => {
    const div = document.createElement("div");
    div.className = "history-item";

    div.innerHTML = `
      <div class="history-text">${item.text}</div>
      <div class="history-time">${item.time}</div>
    `;

    list.appendChild(div);
  });
}

renderHistory();
