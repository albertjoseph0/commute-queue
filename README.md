# Commute Queue

A dead-simple commute queue. Send links, playlists, and "call Mom" to a Telegram bot throughout your day. When you get in the car, open the app and hit **GO**.

## How It Works

1. **Send stuff to the Telegram bot** — YouTube links, Spotify links, YouTube playlists, "call Dad", or any URL
2. **Open the web app** — see your queue with embedded players and a big Go button
3. **Hit Go** — launches the first item (embedded YouTube/Spotify player, phone dialer, etc.)
4. **Shuffle** if you want a different order, **swipe to delete** items you don't want
5. **Progress is saved** — pick up where you left off across sessions

## Features

- **YouTube embed** with playback progress tracking
- **YouTube playlist support** — fetches playlist entries via the YouTube Data API, tracks per-video progress
- **Spotify embed** for tracks, albums, playlists, episodes, and shows
- **Call reminders** — "call Mom" opens the phone dialer
- **Generic links** — any URL is saved and openable
- **Daily shuffle** — randomize your queue order
- **Swipe to delete** — remove items with a swipe gesture
- **Auto-complete** — mark items done when finished
- **Session auth** via Telegram — no passwords needed

## Stack

- Node.js + Express
- Server-rendered HTML (EJS) — no frontend framework
- SQLite (via better-sqlite3)
- Telegram Bot API
- YouTube Data API v3 (for playlist metadata/entries)

## Quick Start

```bash
cp .env.example .env
# Edit .env with your Telegram bot token, webhook secret, and YouTube API key

npm install
npm run dev
```

Then register your Telegram webhook (see [DEPLOY.md](./DEPLOY.md)).

## Environment Variables

| Variable | Description |
|---|---|
| `TELEGRAM_BOT_TOKEN` | Telegram Bot API token from @BotFather |
| `APP_URL` | Public URL where the app is accessible (no trailing slash) |
| `WEBHOOK_SECRET` | Secret path segment for the Telegram webhook URL |
| `YOUTUBE_API_KEY` | YouTube Data API v3 key (for playlist fetching) |
| `DB_PATH` | Path to SQLite database file (default: `./commute.db`) |
| `PORT` | Server port (default: `3000`) |

## Telegram Bot Commands

| Message | What happens |
|---|---|
| `/start` | Welcome message with usage instructions |
| `/login` | Get a login link to open the web app |
| YouTube URL | Saved with embedded player |
| YouTube playlist URL | Saved as a playlist with per-video tracking |
| Spotify URL | Saved with embedded player |
| `call <name>` | Saved as a call reminder |
| Any other URL | Saved as a generic link |

## Project Structure

```
server.js          Express server, routes, auth
db.js              SQLite schema, migrations, and queries
telegram.js        Bot webhook handler and message classifier
views/index.ejs    Main page template
public/app.js      Client-side JS (swipe-to-delete, players, progress)
Dockerfile         Production container image
```

## Docker

```bash
docker build -t commute-queue .
docker run -p 3000:3000 --env-file .env -v commute-data:/app/data commute-queue
```
