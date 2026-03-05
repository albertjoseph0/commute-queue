import { getOrCreateUser, addItem, createLoginToken, updatePlaylistMeta } from './db.js';

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const APP_URL = process.env.APP_URL || 'http://localhost:3000';

const YOUTUBE_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be']);

function parseYouTube(urlStr) {
  try {
    const url = new URL(urlStr);
    if (!YOUTUBE_HOSTS.has(url.hostname)) return null;

    let videoId = null;
    if (url.hostname === 'youtu.be') {
      videoId = url.pathname.slice(1).split('/')[0];
    } else {
      const watchId = url.searchParams.get('v');
      if (watchId) {
        videoId = watchId;
      } else {
        const shortsMatch = url.pathname.match(/^\/shorts\/([^/?]+)/);
        if (shortsMatch) videoId = shortsMatch[1];
      }
    }

    return videoId ? { provider: 'youtube', provider_id: videoId } : null;
  } catch {
    return null;
  }
}

const SPOTIFY_TYPES = new Set(['track', 'album', 'playlist', 'episode', 'show']);

function parseSpotify(urlStr) {
  try {
    const url = new URL(urlStr);
    if (url.hostname !== 'open.spotify.com') return null;

    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length >= 2 && SPOTIFY_TYPES.has(parts[0])) {
      return { provider: 'spotify', provider_id: `${parts[0]}/${parts[1]}` };
    }
    return null;
  } catch {
    return null;
  }
}

function parseYouTubePlaylist(urlStr) {
  try {
    const url = new URL(urlStr);
    if (!YOUTUBE_HOSTS.has(url.hostname)) return null;
    const listId = url.searchParams.get('list');
    if (!listId) return null;
    return { provider: 'youtube', provider_id: listId };
  } catch {
    return null;
  }
}

async function fetchYouTubePlaylistMeta(playlistId) {
  const apiKey = process.env.YOUTUBE_API_KEY;
  if (!apiKey) return { title: 'YouTube Playlist', count: null };
  try {
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&id=${playlistId}&key=${apiKey}`
    );
    const data = await res.json();
    const item = data.items?.[0];
    if (!item) return { title: 'YouTube Playlist', count: null };
    return {
      title: item.snippet.title,
      count: item.contentDetails.itemCount,
    };
  } catch {
    return { title: 'YouTube Playlist', count: null };
  }
}

function classifyMessage(text) {
  if (!text) return null;

  const callMatch = text.match(/^call\s+(.+)$/i);
  if (callMatch) {
    return {
      title: `Call ${callMatch[1].trim()}`,
      url: null,
      type: 'call',
      provider: null,
      provider_id: null,
    };
  }

  const urlMatch = text.match(/(https?:\/\/[^\s]+)/);
  if (urlMatch) {
    const playlist = parseYouTubePlaylist(urlMatch[0]);
    if (playlist) {
      return {
        title: urlMatch[0],
        url: urlMatch[0],
        type: 'playlist',
        provider: playlist.provider,
        provider_id: playlist.provider_id,
        isPlaylist: true,
      };
    }

    const yt = parseYouTube(urlMatch[0]);
    const sp = !yt ? parseSpotify(urlMatch[0]) : null;
    const parsed = yt || sp;
    return {
      title: text.replace(urlMatch[0], '').trim() || urlMatch[0],
      url: urlMatch[0],
      type: 'link',
      provider: parsed ? parsed.provider : 'generic',
      provider_id: parsed ? parsed.provider_id : null,
    };
  }

  return null;
}

async function sendTelegramMessage(chatId, text) {
  if (!BOT_TOKEN) return;
  await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, parse_mode: 'HTML' }),
  });
}

export async function handleWebhook(req, res) {
  const update = req.body;
  if (!update?.message?.text) return res.sendStatus(200);

  const { message } = update;
  const telegramUserId = String(message.from.id);
  const username = message.from.username || message.from.first_name || null;
  const user = getOrCreateUser(telegramUserId, username);
  const text = message.text.trim();

  if (text === '/start') {
    await sendTelegramMessage(message.chat.id,
      `👋 Hey! Send me stuff for your commute:\n\n` +
      `🔗 A link (YouTube, articles, podcasts)\n` +
      `📞 "call Mom"\n\n` +
      `Type /login to get a link to your commute queue.`
    );
    return res.sendStatus(200);
  }

  if (text === '/login') {
    const token = createLoginToken(telegramUserId);
    await sendTelegramMessage(message.chat.id,
      `🔑 <a href="${APP_URL}/login?token=${token}">Tap here to open your commute queue</a>`
    );
    return res.sendStatus(200);
  }

  const item = classifyMessage(text);

  if (!item) {
    await sendTelegramMessage(message.chat.id,
      `🤔 Send me a link or "call [name]" instead.`
    );
    return res.sendStatus(200);
  }

  const added = addItem(user.id, {
    ...item,
    providerId: item.provider_id,
    telegramUpdateId: update.update_id,
  });

  if (item.isPlaylist && item.provider === 'youtube') {
    const meta = await fetchYouTubePlaylistMeta(item.provider_id);
    updatePlaylistMeta(added.id, meta.title, meta.count);
    const countStr = meta.count ? ` (${meta.count} videos)` : '';
    await sendTelegramMessage(message.chat.id, `📋 Added playlist: ${meta.title}${countStr}`);
    return res.sendStatus(200);
  }

  const emoji = { link: '🔗', call: '📞' }[item.type];
  await sendTelegramMessage(message.chat.id, `${emoji} Added: ${item.title}`);

  return res.sendStatus(200);
}
