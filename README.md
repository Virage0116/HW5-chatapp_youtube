# Chat App — YouTube Analytics Assistant

A React + Express chat application powered by Gemini AI with YouTube channel analytics, image generation, interactive charts, web search, user auth, and MongoDB persistence.

## Features

### Core Chat
- **Create account / Login** — Username, first name, last name, email, and password (hashed with bcrypt). First and last name are saved to MongoDB and used to personalize the AI greeting.
- **Tab navigation** — After login, switch between **Chat** and **YouTube Download** tabs via the top bar.
- **Session-based chat history** — Each conversation is a separate session; sidebar lists all chats with delete option.
- **Streaming Gemini responses** — Text streams in real time with animated thinking dots; Stop button to cancel.
- **Google Search grounding** — Answers include cited web sources for factual queries.
- **Markdown rendering** — AI responses render headers, lists, code blocks, tables, and links.

### YouTube Channel Download Tab
A dedicated tab for downloading metadata from any YouTube channel:
- Enter a YouTube channel URL (supports `@handle`, `/channel/UCxxx`, `/c/name`, `/user/name`)
- Set max videos to download (1–100, default 10)
- Real-time progress bar via Server-Sent Events
- Downloads metadata for each video: title, description, transcript (if available), duration, release date, view count, like count, comment count, and video URL
- Save the result as a downloadable JSON file
- Requires a `YOUTUBE_API_KEY` in `.env` (YouTube Data API v3)

### File Upload & Drag-and-Drop
- **JSON files** — Drag a JSON file (e.g. YouTube channel data) into the chat input. The contents are loaded into the conversation context so the AI and tools can analyze it.
- **CSV files** — Drag-and-drop CSV upload with auto-computed engagement column, statistical summary, and slim data preview sent to Gemini.
- **Images** — Attach images via drag-and-drop, the 📎 button, or paste from clipboard (Ctrl+V).

### Chat Tools

Four built-in tools that the AI calls automatically via Gemini function calling:

#### `compute_stats_json`
Computes descriptive statistics (mean, median, standard deviation, min, max, count) for any numeric field in the loaded JSON data (e.g. `viewCount`, `likeCount`, `commentCount`). Triggered when the user asks for statistics, averages, or distribution of a metric.

#### `plot_metric_vs_time`
Plots any numeric field over time as an interactive Recharts line or bar chart rendered directly in the chat. Click the chart to enlarge it in a lightbox; download as PNG. Triggered when the user asks to plot, chart, graph, or visualize a metric.

#### `play_video`
Finds a video from the loaded channel data and displays a clickable card with YouTube thumbnail, title, stats, and a play button that opens the video in a new tab. The user can specify a video by:
- **Title** (partial match): *"play the video about cooking"*
- **Ordinal**: *"play the first video"*, *"show the third video"*
- **Ranking**: *"play the most viewed video"*, *"play the least liked"*

#### `generateImage`
Generates an image from a text description using `gemini-2.0-flash-exp-image-generation`. Supports optional anchor/reference images dragged into chat. Generated images display inline with a download button and a click-to-enlarge lightbox.

### CSV Analysis Tools
When a CSV is uploaded, additional client-side tools are available:
- `compute_column_stats(column)` — mean, median, std, min, max for a numeric column
- `get_value_counts(column, top_n)` — frequency count of each unique value
- `get_top_tweets(sort_column, n, ascending)` — top/bottom N rows by any metric including auto-computed `engagement`

### Code Execution
- **Python code execution** — Gemini writes and runs Python for plots, regression, histograms, and any analysis the built-in tools can't handle.
- **Tool routing logic** — The app automatically routes: client-side tools for simple stats, Python for complex analysis/plots, Google Search for factual queries.

## How It Works

- **Frontend (React)** — Login/create account, tab navigation, chat UI with streaming, drag-and-drop CSV/JSON/images, Recharts charts, video cards, image lightbox
- **Backend (Express)** — REST API for users, sessions, and messages; YouTube channel download via SSE; connects to MongoDB
- **AI (Gemini 2.5 Flash)** — Streaming chat, Google Search grounding, Python code execution, function calling for client-side tools, image generation
- **Storage (MongoDB)** — Users (with first/last name) and chat sessions stored in `chatapp` database

## API Keys & Environment Variables

Create a `.env` file in the project root with:

| Variable | Required | Where used | Description |
|----------|----------|------------|-------------|
| `REACT_APP_GEMINI_API_KEY` | Yes | Frontend (baked in at build) | Google Gemini API key. Get one at [Google AI Studio](https://aistudio.google.com/apikey). |
| `REACT_APP_MONGODB_URI` | Yes | Backend | MongoDB Atlas connection string. Format: `mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/` |
| `YOUTUBE_API_KEY` | For YouTube tab | Backend | YouTube Data API v3 key. Get one at [Google Cloud Console](https://console.cloud.google.com/apis/credentials) (enable "YouTube Data API v3"). |
| `REACT_APP_API_URL` | Production only | Frontend (baked in at build) | Full URL of the backend, e.g. `https://your-backend.onrender.com`. Leave blank for local dev (proxy handles it). |

The backend also accepts `MONGODB_URI` or `REACT_APP_MONGO_URI` as the MongoDB connection string.

### Example `.env` (local development)

```
REACT_APP_GEMINI_API_KEY=AIzaSy...
REACT_APP_MONGODB_URI=mongodb+srv://user:password@cluster.mongodb.net/
YOUTUBE_API_KEY=AIzaSy...
```

## Running the App

### Option 1: Both together (single terminal)

```bash
npm install
npm start
```

This starts:
- **Backend** — http://localhost:3001
- **Frontend** — http://localhost:3000

Use the app at **http://localhost:3000**.

### Option 2: Separate terminals

```bash
npm install
```

**Terminal 1 — Backend:**
```bash
npm run server
```

**Terminal 2 — Frontend:**
```bash
npm run client
```

### Verify Backend

- http://localhost:3001 — Server status page
- http://localhost:3001/api/status — JSON with `usersCount` and `sessionsCount`

## MongoDB Setup

1. Create a [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) account and cluster.
2. Get your connection string (Database → Connect → Drivers).
3. Put it in `.env` as `REACT_APP_MONGODB_URI`.

All collections are created automatically on first use.

### Database: `chatapp`

#### Collection: `users`

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | Auto-generated |
| `username` | string | Lowercase username |
| `password` | string | bcrypt hash |
| `email` | string | Email address (optional) |
| `firstName` | string | User's first name |
| `lastName` | string | User's last name |
| `createdAt` | string | ISO timestamp |

#### Collection: `sessions`

| Field | Type | Description |
|-------|------|-------------|
| `_id` | ObjectId | Auto-generated — used as `session_id` |
| `username` | string | Owner of this chat |
| `agent` | string | AI persona identifier |
| `title` | string | Auto-generated name, e.g. `"Chat · Feb 18, 2:34 PM"` |
| `createdAt` | string | ISO timestamp |
| `messages` | array | Ordered list of messages (see below) |

Each item in `messages`:

| Field | Type | Description |
|-------|------|-------------|
| `role` | string | `"user"` or `"model"` |
| `content` | string | Message text (plain, no base64) |
| `timestamp` | string | ISO timestamp |
| `imageData` | array | *(optional)* Base64 image attachments `[{ data, mimeType }]` |
| `charts` | array | *(optional)* Chart payloads from tool calls |
| `toolCalls` | array | *(optional)* Tool invocations `[{ name, args, result }]` |

## Dependencies

All packages are installed via `npm install`. Key dependencies:

### Frontend

| Package | Purpose |
|---------|---------|
| `react`, `react-dom` | UI framework |
| `react-scripts` | Create React App build tooling |
| `@google/generative-ai` | Gemini API client (chat, function calling, code execution, search, image generation) |
| `react-markdown` | Render markdown in AI responses |
| `remark-gfm` | GitHub-flavored markdown (tables, strikethrough, etc.) |
| `recharts` | Interactive charts (MetricTimeChart, EngagementChart) |

### Backend

| Package | Purpose |
|---------|---------|
| `express` | HTTP server and REST API |
| `mongodb` | MongoDB driver for Node.js |
| `bcryptjs` | Password hashing |
| `cors` | Cross-origin request headers |
| `dotenv` | Load `.env` variables |
| `youtube-transcript` | Fetch YouTube video transcripts |

### Dev / Tooling

| Package | Purpose |
|---------|---------|
| `concurrently` | Run frontend and backend with a single `npm start` |

## Chat System Prompt

The AI's system instructions are loaded from **`public/prompt_chat.txt`**. Edit this file to change the assistant's behavior, tone, role, or tool descriptions. Changes take effect on the next message — no rebuild needed.

## Deploying to Render

The repo includes a `render.yaml` Blueprint that configures both the backend (Web Service) and frontend (Static Site).

### Step-by-step

**1. Deploy the backend first**

Go to [render.com](https://render.com) → New → **Web Service** → connect your GitHub repo.

| Setting | Value |
|---------|-------|
| Environment | Node |
| Build Command | `npm install` |
| Start Command | `node server/index.js` |

Add environment variables:

| Variable | Value |
|----------|-------|
| `MONGODB_URI` | Your MongoDB Atlas connection string |
| `YOUTUBE_API_KEY` | Your YouTube Data API v3 key |

Once deployed, copy the backend URL (e.g. `https://chatapp-backend.onrender.com`).

**2. Deploy the frontend**

New → **Static Site** → same repo.

| Setting | Value |
|---------|-------|
| Build Command | `npm install && npm run build` |
| Publish Directory | `build` |

Add environment variables:

| Variable | Value |
|----------|-------|
| `REACT_APP_GEMINI_API_KEY` | Your Gemini API key |
| `REACT_APP_API_URL` | Backend URL from step 1 |

> **Important:** `REACT_APP_*` variables are baked into the JavaScript bundle at build time. If you change them, trigger a new deploy.

**Or use the Blueprint (both services at once)**

New → **Blueprint** → connect your repo. Render reads `render.yaml` and creates both services. Set `REACT_APP_API_URL` after the backend is deployed and re-deploy the frontend.

### Free tier cold starts

Render's free plan spins down services after 15 minutes of inactivity. The first request after a sleep takes ~30 seconds. Upgrade to the Starter plan ($7/mo) to avoid this.
