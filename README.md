# Page Summarizer

A Chrome extension that summarizes any webpage using OpenAI's GPT-4o-mini and lets you ask follow-up questions about the content.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Chrome Extension](https://img.shields.io/badge/Chrome-Extension-green)

## Features

- **One-click summarization** — Extracts article content and generates a concise summary
- **Streaming responses** — Text appears in real time as the model generates it
- **Follow-up questions** — Ask clarifying questions with full conversation context
- **Smart extraction** — Uses Mozilla's Readability (same engine as Firefox Reader View) to strip ads, navbars, and boilerplate
- **Response caching** — Cached by URL for 24 hours to avoid redundant API calls
- **Token & cost tracking** — Displays token usage and estimated cost per request
- **Side panel UI** — Persistent sidebar that stays open as you browse

## Architecture

```
┌────────────────────────────────────────────────────┐
│  Content Script          Background Worker         │
│  (Readability            (orchestration,           │
│   extraction)  ──msg──▶   OpenAI streaming, ──────┤
│                           caching)                 │
│                              │                     │
│                              ▼                     │
│                          Side Panel                │
│                          (streaming UI,            │
│                           chat, stats)             │
└──────────────────────────────┼─────────────────────┘
                               │
                               ▼
                        OpenAI API (SSE)
```

| Component | File | Role |
|-----------|------|------|
| Service Worker | `background.js` | Routes messages, calls OpenAI, manages cache |
| Content Script | `content.js` | Extracts clean article text via Readability |
| Side Panel | `sidepanel/` | Renders streaming text, chat UI, settings |
| Readability | `lib/Readability.js` | Mozilla's article parser library |

## Setup

### Prerequisites

- Chrome 116+ (side panel API support)
- An [OpenAI API key](https://platform.openai.com/api-keys)

### Install

1. Clone the repo:
   ```bash
   git clone https://github.com/vasudhanarayanan/page-summarizer.git
   ```

2. Open Chrome and navigate to `chrome://extensions`

3. Enable **Developer mode** (top right toggle)

4. Click **Load unpacked** and select the `page-summarizer` directory

5. Click the extension icon on any page to open the side panel

6. Click the gear icon and enter your OpenAI API key

## Usage

1. Navigate to any article or webpage
2. Click the extension icon to open the side panel
3. Click **Summarize this page**
4. Once the summary appears, ask follow-up questions in the chat input
5. Click **Clear** to reset the conversation and start fresh

## Technical Details

- **Model:** GPT-4o-mini ($0.15/1M input, $0.60/1M output tokens)
- **Streaming:** Uses Server-Sent Events (SSE) for real-time token delivery
- **Caching:** `chrome.storage.local` with 24-hour TTL, keyed by page URL
- **Text extraction:** Readability → semantic fallback (`<article>`, `<main>`) → raw `innerText`
- **Input limit:** 24,000 characters (~6k tokens) to stay well within context window
- **Permissions:** `sidePanel`, `activeTab`, `storage` (minimal permission set)

## Project Structure

```
page-summarizer/
├── manifest.json
├── background.js
├── content.js
├── lib/
│   └── Readability.js
├── sidepanel/
│   ├── sidepanel.html
│   ├── sidepanel.css
│   └── sidepanel.js
└── icons/
    ├── icon16.png
    ├── icon48.png
    └── icon128.png
```

## Potential Improvements

- Markdown rendering in summaries (bold, lists, headers)
- Export summary to clipboard or markdown file
- Multiple LLM provider support (Claude, Gemini)
- Configurable summary length and style
- Usage history dashboard with cumulative cost tracking
- Keyboard shortcut to trigger summarization
- Support for PDF and non-HTML content

## License

MIT
