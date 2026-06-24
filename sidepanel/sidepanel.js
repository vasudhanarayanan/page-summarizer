const summarizeBtn = document.getElementById("summarize-btn");
const settingsBtn = document.getElementById("settings-btn");
const settingsPanel = document.getElementById("settings-panel");
const apiKeyInput = document.getElementById("api-key-input");
const saveKeyBtn = document.getElementById("save-key-btn");
const keyStatus = document.getElementById("key-status");
const summaryContainer = document.getElementById("summary-container");
const summaryText = document.getElementById("summary-text");
const stats = document.getElementById("stats");
const chatContainer = document.getElementById("chat-container");
const chatMessages = document.getElementById("chat-messages");
const chatInput = document.getElementById("chat-input");
const chatSendBtn = document.getElementById("chat-send-btn");
const clearChatBtn = document.getElementById("clear-chat-btn");
const status = document.getElementById("status");

settingsBtn.addEventListener("click", () => {
  settingsPanel.classList.toggle("hidden");
});

saveKeyBtn.addEventListener("click", async () => {
  const key = apiKeyInput.value.trim();
  if (!key) return;
  await chrome.storage.local.set({ openaiApiKey: key });
  keyStatus.textContent = "Key saved!";
  apiKeyInput.value = "";
  setTimeout(() => {
    keyStatus.textContent = "";
    settingsPanel.classList.add("hidden");
  }, 1500);
});

summarizeBtn.addEventListener("click", async () => {
  summarizeBtn.disabled = true;
  summarizeBtn.textContent = "Summarizing...";
  summarizeBtn.classList.add("loading");
  summaryText.textContent = "";
  chatMessages.innerHTML = "";
  chatContainer.classList.add("hidden");
  summaryContainer.classList.add("hidden");
  stats.textContent = "";
  showStatus("Extracting page content...");

  chrome.runtime.sendMessage({ type: "SUMMARIZE" }, (response) => {
    if (response && response.error) {
      showStatus(response.error, true);
      resetSummarizeBtn();
    }
  });
});

chrome.runtime.onMessage.addListener((message) => {
  if (message.type === "SUMMARY_CHUNK") {
    hideStatus();
    summaryContainer.classList.remove("hidden");
    summaryText.textContent += message.text;
  }

  if (message.type === "SUMMARY_DONE") {
    resetSummarizeBtn();
    chatContainer.classList.remove("hidden");
    chatInput.focus();
  }

  if (message.type === "CHAT_CHUNK") {
    const assistantMsgs = chatMessages.querySelectorAll(".chat-msg.assistant");
    const lastMsg = assistantMsgs[assistantMsgs.length - 1];
    if (lastMsg) {
      lastMsg.textContent += message.text;
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }
  }

  if (message.type === "CHAT_DONE") {
    chatInput.disabled = false;
    chatSendBtn.disabled = false;
    chatInput.focus();
  }

  if (message.type === "STATS") {
    const { tokens, cached } = message;
    const cost = (tokens.input / 1000) * 0.00015 + (tokens.output / 1000) * 0.0006;
    let label = `${tokens.input + tokens.output} tokens (~$${cost.toFixed(4)})`;
    if (cached) label = "cached · " + label;
    stats.textContent = label;
  }

  if (message.type === "ERROR") {
    showStatus(message.error, true);
    resetSummarizeBtn();
    chatInput.disabled = false;
    chatSendBtn.disabled = false;
  }
});

chatSendBtn.addEventListener("click", sendChatMessage);
chatInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") sendChatMessage();
});

clearChatBtn.addEventListener("click", () => {
  chatMessages.innerHTML = "";
  chrome.runtime.sendMessage({ type: "CLEAR_CHAT" });
});

function sendChatMessage() {
  const text = chatInput.value.trim();
  if (!text) return;

  appendChatMessage("user", text);
  chatInput.value = "";
  chatInput.disabled = true;
  chatSendBtn.disabled = true;

  appendChatMessage("assistant", "");

  chrome.runtime.sendMessage({ type: "CHAT", text });
}

function appendChatMessage(role, text) {
  const div = document.createElement("div");
  div.className = `chat-msg ${role}`;
  div.textContent = text;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function resetSummarizeBtn() {
  summarizeBtn.disabled = false;
  summarizeBtn.textContent = "Summarize this page";
  summarizeBtn.classList.remove("loading");
}

function showStatus(msg, isError = false) {
  status.textContent = msg;
  status.className = isError ? "error" : "";
  status.classList.remove("hidden");
}

function hideStatus() {
  status.classList.add("hidden");
}
