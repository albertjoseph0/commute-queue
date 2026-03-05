import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { fileURLToPath } from 'url';
import { getUserBySession, getItems, deleteItem, shuffleItems, getFirstItem, updateProgress, markComplete, getPlaylistEntries, getPlaylistEntryAt, savePlaylistEntries, updatePlaylistProgress, updatePlaylistMeta } from './db.js';
import { handleWebhook } from './telegram.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const PORT = process.env.PORT || 3000;
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET || 'dev-secret';

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// Request logging
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    const ms = Date.now() - start;
    if (!req.path.startsWith('/app.js') && !req.path.startsWith('/favicon')) {
      console.log(`${req.method} ${req.path} ${res.statusCode} ${ms}ms`);
    }
  });
  next();
});

// Auth middleware
function requireAuth(req, res, next) {
  const token = req.cookies.session;
  if (!token) return res.redirect('/login-needed');
  const user = getUserBySession(token);
  if (!user) return res.redirect('/login-needed');
  req.user = user;
  next();
}

// Login via Telegram token
app.get('/login', (req, res) => {
  const { token } = req.query;
  if (!token) return res.status(400).send('Missing token');
  const user = getUserBySession(token);
  if (!user) return res.status(401).send('Invalid or expired token');
  res.cookie('session', token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  });
  res.redirect('/');
});

// Login needed page
app.get('/login-needed', (req, res) => {
  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Commute</title>
      <style>
        body { font-family: -apple-system, system-ui, sans-serif; background: #0a0a0a; color: #f5f5f5; display: flex; align-items: center; justify-content: center; min-height: 100dvh; text-align: center; }
        p { font-size: 16px; line-height: 1.6; color: #888; max-width: 300px; }
      </style>
    </head>
    <body>
      <div>
        <p>Send <strong>/login</strong> to your Commute bot on Telegram to get a login link.</p>
      </div>
    </body>
    </html>
  `);
});

// Main page
app.get('/', requireAuth, (req, res) => {
  const items = getItems(req.user.id);
  for (const item of items) {
    if (item.type === 'playlist' && item.provider === 'youtube') {
      const entry = getPlaylistEntryAt(item.id, item.playlist_current_index || 0);
      item.current_video_id = entry ? entry.video_id : null;
    }
  }
  res.render('index', { items });
});

// Shuffle
app.post('/shuffle', requireAuth, (req, res) => {
  shuffleItems(req.user.id);
  res.redirect('/');
});

// Delete item
app.post('/items/:id/delete', requireAuth, (req, res) => {
  deleteItem(req.user.id, parseInt(req.params.id, 10));
  // If fetch request (from JS), just send 200. Otherwise redirect.
  if (req.headers['accept']?.includes('application/json') || req.xhr) {
    return res.sendStatus(200);
  }
  res.redirect('/');
});

// Save playback progress
app.post('/api/items/:id/progress', requireAuth, (req, res) => {
  const { progressSeconds, durationSeconds } = req.body;
  updateProgress(req.user.id, parseInt(req.params.id, 10), progressSeconds || 0, durationSeconds);
  res.sendStatus(200);
});

// Mark item complete
app.post('/api/items/:id/complete', requireAuth, (req, res) => {
  markComplete(req.user.id, parseInt(req.params.id, 10));
  res.sendStatus(200);
});

// Get playlist entries
app.get('/api/items/:id/playlist', requireAuth, async (req, res) => {
  const itemId = parseInt(req.params.id, 10);
  let entries = getPlaylistEntries(itemId);
  if (entries.length > 0) {
    return res.json({ entries });
  }

  const item = getItems(req.user.id).find(i => i.id === itemId);
  if (!item || item.type !== 'playlist' || item.provider !== 'youtube') {
    return res.status(404).json({ error: 'Not a playlist' });
  }

  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'YouTube API key not configured' });

  try {
    const videoIds = [];
    let pageToken = '';
    for (let page = 0; page < 2; page++) {
      const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=contentDetails&maxResults=50&playlistId=${item.provider_id}&key=${apiKey}${pageToken ? '&pageToken=' + pageToken : ''}`;
      const resp = await fetch(url);
      const data = await resp.json();
      if (!data.items) break;
      for (const vi of data.items) {
        if (vi.contentDetails?.videoId) {
          videoIds.push(vi.contentDetails.videoId);
        }
      }
      if (!data.nextPageToken) break;
      pageToken = data.nextPageToken;
    }

    entries = videoIds.map((videoId, idx) => ({ idx, videoId }));
    savePlaylistEntries(itemId, entries);

    if (!item.playlist_count) {
      updatePlaylistMeta(itemId, item.playlist_title || 'YouTube Playlist', videoIds.length);
    }

    res.json({ entries: entries.map(e => ({ idx: e.idx, video_id: e.videoId })) });
  } catch (err) {
    console.error('YouTube API error:', err);
    res.status(500).json({ error: 'Failed to fetch playlist' });
  }
});

// Update playlist progress
app.post('/api/items/:id/playlist-progress', requireAuth, (req, res) => {
  const { playlistIndex, progressSeconds, durationSeconds } = req.body;
  updatePlaylistProgress(req.user.id, parseInt(req.params.id, 10), playlistIndex ?? 0, progressSeconds || 0, durationSeconds);
  res.sendStatus(200);
});

// Telegram webhook
app.post(`/telegram/webhook/${WEBHOOK_SECRET}`, handleWebhook);

app.listen(PORT, () => {
  console.log(`Commute app running at http://localhost:${PORT}`);
  console.log(`Telegram webhook URL: <your-domain>/telegram/webhook/${WEBHOOK_SECRET}`);
});
