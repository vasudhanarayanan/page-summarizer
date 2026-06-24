chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.type === "EXTRACT") {
    const result = extractPageContent();
    sendResponse(result);
  }
  return true;
});

function extractPageContent() {
  try {
    const docClone = document.cloneNode(true);
    const article = new Readability(docClone).parse();

    if (article && article.textContent && article.textContent.length > 100) {
      return {
        title: article.title || document.title,
        text: article.textContent.trim(),
        length: article.textContent.length,
        method: "readability",
      };
    }
  } catch (e) {
    // Readability failed, fall through to fallback
  }

  return {
    title: document.title,
    text: getFallbackText(),
    length: getFallbackText().length,
    method: "fallback",
  };
}

function getFallbackText() {
  const selectors = ["article", "main", '[role="main"]', ".post-content", ".entry-content"];

  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el && el.innerText.length > 200) {
      return el.innerText.trim();
    }
  }

  return document.body.innerText.slice(0, 50000).trim();
}
