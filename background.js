const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const MAX_INPUT_CHARS = 24000;
const MODEL = "gpt-4o-mini";
const COST_PER_1K_INPUT = 0.00015;
const COST_PER_1K_OUTPUT = 0.0006;

let conversationHistory = [];
let currentPageText = "";
let currentPageTitle = "";
let tokenUsage = { input: 0, output: 0 };

chrome.action.onClicked.addListener(async (tab) => {
  await chrome.sidePanel.open({ tabId: tab.id });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "SUMMARIZE") {
    handleSummarize().catch((err) => {
      broadcastToSidePanel({ type: "ERROR", error: err.message });
    });
    sendResponse({ status: "started" });
  }

  if (message.type === "CHAT") {
    handleChat(message.text).catch((err) => {
      broadcastToSidePanel({ type: "ERROR", error: err.message });
    });
    sendResponse({ status: "started" });
  }

  if (message.type === "CLEAR_CHAT") {
    if (conversationHistory.length > 2) {
      conversationHistory = conversationHistory.slice(0, 3);
    }
    sendResponse({ status: "cleared" });
  }

  return true;
});

async function handleSummarize() {
  const apiKey = await getApiKey();
  if (!apiKey) {
    broadcastToSidePanel({ type: "ERROR", error: "No API key set. Click the gear icon to add your OpenAI key." });
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    broadcastToSidePanel({ type: "ERROR", error: "No active tab found." });
    return;
  }

  const cached = await getCachedSummary(tab.url);
  if (cached) {
    broadcastToSidePanel({ type: "SUMMARY_CHUNK", text: cached.summary });
    broadcastToSidePanel({ type: "SUMMARY_DONE" });
    broadcastToSidePanel({ type: "STATS", tokens: cached.tokens || { input: 0, output: 0 }, cached: true });
    conversationHistory = cached.history || [];
    currentPageText = cached.pageText || "";
    currentPageTitle = cached.pageTitle || "";
    return;
  }

  const extraction = await chrome.tabs.sendMessage(tab.id, { type: "EXTRACT" });
  if (!extraction || !extraction.text) {
    broadcastToSidePanel({ type: "ERROR", error: "Could not extract text from this page." });
    return;
  }

  currentPageTitle = extraction.title;
  currentPageText = extraction.text.slice(0, MAX_INPUT_CHARS);

  tokenUsage = { input: 0, output: 0 };

  conversationHistory = [
    {
      role: "system",
      content: `You are a helpful assistant that summarizes web pages and answers follow-up questions about them. For the initial summary: provide a clear, well-structured summary capturing the key points. Use bullet points for multiple distinct ideas. Keep it under 300 words. For follow-up questions: answer based on the article content. If the answer isn't in the article, say so.`,
    },
    {
      role: "user",
      content: `Summarize this article titled "${currentPageTitle}":\n\n${currentPageText}`,
    },
  ];

  let fullSummary = "";
  await streamCompletion(apiKey, conversationHistory, (chunk) => {
    fullSummary += chunk;
    broadcastToSidePanel({ type: "SUMMARY_CHUNK", text: chunk });
  });

  conversationHistory.push({ role: "assistant", content: fullSummary });
  broadcastToSidePanel({ type: "SUMMARY_DONE" });
  broadcastToSidePanel({ type: "STATS", tokens: tokenUsage, cached: false });

  await cacheSummary(tab.url, {
    summary: fullSummary,
    history: conversationHistory,
    pageText: currentPageText,
    pageTitle: currentPageTitle,
    tokens: { ...tokenUsage },
    timestamp: Date.now(),
  });
}

async function handleChat(userText) {
  const apiKey = await getApiKey();
  if (!apiKey) {
    broadcastToSidePanel({ type: "ERROR", error: "No API key set." });
    return;
  }

  conversationHistory.push({ role: "user", content: userText });

  let fullResponse = "";
  await streamCompletion(apiKey, conversationHistory, (chunk) => {
    fullResponse += chunk;
    broadcastToSidePanel({ type: "CHAT_CHUNK", text: chunk });
  });

  conversationHistory.push({ role: "assistant", content: fullResponse });
  broadcastToSidePanel({ type: "CHAT_DONE" });
  broadcastToSidePanel({ type: "STATS", tokens: tokenUsage, cached: false });
}

async function streamCompletion(apiKey, messages, onChunk) {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: MODEL,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: 1024,
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    if (response.status === 401) {
      throw new Error("Invalid API key. Check your key in settings.");
    }
    if (response.status === 429) {
      throw new Error("Rate limited. Please wait a moment and try again.");
    }
    throw new Error(`OpenAI API error (${response.status}): ${err.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop();

    for (const line of lines) {
      if (!line.startsWith("data: ")) continue;
      const data = line.slice(6);
      if (data === "[DONE]") return;

      try {
        const parsed = JSON.parse(data);
        if (parsed.usage) {
          tokenUsage.input += parsed.usage.prompt_tokens || 0;
          tokenUsage.output += parsed.usage.completion_tokens || 0;
        }
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) {
          onChunk(content);
        }
      } catch (e) {
        // skip malformed chunks
      }
    }
  }
}

async function getApiKey() {
  const result = await chrome.storage.local.get("openaiApiKey");
  return result.openaiApiKey || null;
}

async function getCachedSummary(url) {
  const result = await chrome.storage.local.get(`cache:${url}`);
  const cached = result[`cache:${url}`];
  if (!cached) return null;
  if (Date.now() - cached.timestamp > CACHE_TTL_MS) {
    await chrome.storage.local.remove(`cache:${url}`);
    return null;
  }
  return cached;
}

async function cacheSummary(url, data) {
  await chrome.storage.local.set({ [`cache:${url}`]: data });
}

function broadcastToSidePanel(message) {
  chrome.runtime.sendMessage(message).catch(() => {
    // Side panel might not be listening yet
  });
}
