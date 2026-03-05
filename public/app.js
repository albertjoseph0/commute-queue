// --- State ---
const go = document.getElementById('go');
const goSection = document.getElementById('go-section');
const nowPlaying = document.getElementById('now-playing');
const npSource = document.getElementById('np-source');
const npTitle = document.getElementById('np-title');
const npElapsed = document.getElementById('np-elapsed');
const npRemaining = document.getElementById('np-remaining');
const progressBar = document.getElementById('progress-bar');
const progressWrap = document.getElementById('progress-wrap');
const nextBtn = document.getElementById('next-btn');
const pauseBtn = document.getElementById('pause-btn');
const ytContainer = document.getElementById('yt-container');
let goDisabled = false;
let ytPlayer = null;
let progressInterval = null;
let saveInterval = null;
let currentItemId = null;
let lastSavedProgress = 0;
let currentPlaylist = null; // { entries: [], currentIndex: 0, count: 0, title: '' }

// --- YouTube IFrame API ---
let ytAPIReady = false;
let ytPlayerReady = false;
let ytAPIReadyPromise = new Promise(resolve => {
  if (window.YT && window.YT.Player) { ytAPIReady = true; resolve(); return; }
  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
  window.onYouTubeIframeAPIReady = () => { ytAPIReady = true; resolve(); };
});

function syncPauseButton(state) {
  if (!pauseBtn) return;
  const s = (typeof state === 'number')
    ? state
    : (ytPlayer && ytPlayer.getPlayerState ? ytPlayer.getPlayerState() : null);
  const isPlaying = (s === 1 || s === 3); // PLAYING or BUFFERING
  pauseBtn.textContent = isPlaying ? '⏸ Pause' : '▶ Play';
}

// Pre-create the YouTube player on page load so GO tap is synchronous
async function initYouTubePlayerOnce() {
  await ytAPIReadyPromise;
  if (ytPlayer) return;

  ytContainer.innerHTML = '<div id="yt-iframe"></div>';
  ytPlayer = new YT.Player('yt-iframe', {
    playerVars: {
      playsinline: 1,
      rel: 0,
      modestbranding: 1,
    },
    events: {
      onReady: () => {
        const iframe = ytPlayer.getIframe();
        if (iframe) iframe.setAttribute('allow', 'autoplay; encrypted-media; picture-in-picture');
        ytPlayerReady = true;
        syncPauseButton();
      },
      onStateChange: (e) => {
        syncPauseButton(e.data);
        if (e.data === YT.PlayerState.PLAYING && ytPlayer) {
          const data = ytPlayer.getVideoData();
          if (data && data.title) npTitle.textContent = data.title;
        }
        if (e.data === YT.PlayerState.PAUSED && ytPlayer) {
          if (currentPlaylist) {
            savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
          } else {
            saveProgress(currentItemId, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
          }
        }
        if (e.data === YT.PlayerState.ENDED) {
          if (currentPlaylist) {
            playNextInPlaylist();
          } else {
            completeItem(currentItemId);
            stopIntervals();
            advanceToNext();
          }
        }
      },
      onError: () => {
        if (currentPlaylist) {
          playNextInPlaylist();
        } else {
          completeItem(currentItemId);
          stopIntervals();
          advanceToNext();
        }
      },
    },
  });
}

initYouTubePlayerOnce();

function formatTime(s) {
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
}

function saveProgress(itemId, progressSeconds, durationSeconds) {
  if (Math.abs(progressSeconds - lastSavedProgress) < 3) return;
  lastSavedProgress = progressSeconds;
  fetch(`/api/items/${itemId}/progress`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ progressSeconds, durationSeconds }),
    keepalive: true,
  });
}

function savePlaylistProgress(itemId, playlistIndex, progressSeconds, durationSeconds) {
  if (Math.abs(progressSeconds - lastSavedProgress) < 3) return;
  lastSavedProgress = progressSeconds;
  fetch(`/api/items/${itemId}/playlist-progress`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ playlistIndex, progressSeconds, durationSeconds }),
    keepalive: true,
  });
}

function completeItem(itemId) {
  fetch(`/api/items/${itemId}/complete`, {
    method: 'POST',
    headers: { 'Accept': 'application/json' },
    keepalive: true,
  });
}

function stopIntervals() {
  if (progressInterval) { clearInterval(progressInterval); progressInterval = null; }
  if (saveInterval) { clearInterval(saveInterval); saveInterval = null; }
}

function updateProgressUI() {
  if (!ytPlayer || typeof ytPlayer.getCurrentTime !== 'function') return;
  const current = ytPlayer.getCurrentTime();
  const duration = ytPlayer.getDuration();
  if (duration > 0) {
    progressBar.style.width = `${(current / duration) * 100}%`;
    npElapsed.textContent = formatTime(current);
    npRemaining.textContent = `-${formatTime(duration - current)}`;
  }
}

function showNowPlaying() {
  nowPlaying.classList.add('active');
  if (go) {
    go.style.opacity = '0.3';
    go.style.pointerEvents = 'none';
  }
}

function playYouTube(videoId, startSeconds) {
  showNowPlaying();
  document.getElementById('spotify-embed').style.display = 'none';
  ytContainer.classList.add('active');
  progressWrap.style.display = '';
  stopIntervals();

  if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
    ytPlayer.loadVideoById({ videoId, startSeconds: Math.floor(startSeconds || 0) });
  }

  progressInterval = setInterval(updateProgressUI, 500);
  saveInterval = setInterval(() => {
    if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
      if (currentPlaylist) {
        savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
      } else {
        saveProgress(currentItemId, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
      }
    }
  }, 10000);
}

function stopPlayer() {
  stopIntervals();
  if (ytPlayer) {
    if (typeof ytPlayer.getCurrentTime === 'function') {
      if (currentPlaylist) {
        savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
      } else {
        saveProgress(currentItemId, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
      }
    }
    ytPlayer.destroy();
    ytPlayer = null;
  }
}

function playSpotify(providerId) {
  showNowPlaying();
  stopIntervals();
  ytContainer.classList.remove('active');
  if (ytPlayer) { ytPlayer.destroy(); ytPlayer = null; }

  npSource.textContent = 'Spotify';
  npTitle.textContent = 'Use Spotify controls to play';
  npElapsed.textContent = '';
  npRemaining.textContent = '';
  progressBar.style.width = '0%';
  progressWrap.style.display = 'none';

  const spotifyEmbed = document.getElementById('spotify-embed');
  spotifyEmbed.style.display = 'block';
  spotifyEmbed.innerHTML = '';
  const isCompact = providerId.startsWith('track/') || providerId.startsWith('episode/');
  const iframe = document.createElement('iframe');
  iframe.src = `https://open.spotify.com/embed/${providerId}`;
  iframe.allow = 'autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture';
  iframe.loading = 'lazy';
  iframe.style.cssText = `width:100%;height:${isCompact ? '152px' : '352px'};border:0;border-radius:8px;`;
  spotifyEmbed.appendChild(iframe);
}

// --- Playlist support ---
function updateNowPlayingSource() {
  if (currentPlaylist) {
    npSource.textContent = `${currentPlaylist.title} · ${currentPlaylist.currentIndex + 1} of ${currentPlaylist.count}`;
  } else {
    npSource.textContent = '';
  }
}

function playPlaylist(item) {
  currentItemId = item.id;
  currentPlaylist = {
    entries: [],
    currentIndex: parseInt(item.playlistIndex) || 0,
    count: parseInt(item.playlistCount) || 0,
    title: item.playlistTitle || 'Playlist',
  };
  lastSavedProgress = item.progress;

  updateNowPlayingSource();

  // Play immediately using server-rendered video ID (no async before play)
  const firstVideoId = item.currentVideoId;
  if (firstVideoId) {
    const startSeconds = currentPlaylist.currentIndex === parseInt(item.playlistIndex) ? item.progress : 0;
    playYouTube(firstVideoId, startSeconds);
  }

  // Fetch full playlist entries in background for skip/advance
  fetch(`/api/items/${item.id}/playlist`)
    .then(res => res.json())
    .then(data => {
      currentPlaylist.entries = data.entries.map(e => e.video_id);
      if (!currentPlaylist.count) currentPlaylist.count = currentPlaylist.entries.length;
      updateNowPlayingSource();
    })
    .catch(err => console.error('Failed to fetch playlist:', err));
}

function playNextInPlaylist() {
  stopIntervals();
  if (!currentPlaylist) return;

  currentPlaylist.currentIndex++;
  lastSavedProgress = 0;

  if (currentPlaylist.currentIndex >= currentPlaylist.entries.length) {
    completeItem(currentItemId);
    currentPlaylist = null;
    advanceToNext();
    return;
  }

  updateNowPlayingSource();
  savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, 0, null);
  const videoId = currentPlaylist.entries[currentPlaylist.currentIndex];

  // Reuse existing player to preserve iOS autoplay permission
  if (ytPlayer && typeof ytPlayer.loadVideoById === 'function') {
    progressInterval = setInterval(updateProgressUI, 500);
    saveInterval = setInterval(() => {
      if (ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
        savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, ytPlayer.getCurrentTime(), ytPlayer.getDuration());
      }
    }, 10000);
    ytPlayer.loadVideoById(videoId);
  } else {
    playYouTube(videoId, 0);
  }
}

// --- Queue management ---
function removeFirstQueueItem() {
  const first = document.querySelector('.queue-item');
  if (first) {
    first.style.transition = 'height 0.2s, opacity 0.2s';
    first.style.height = '0';
    first.style.opacity = '0';
    first.style.overflow = 'hidden';
    setTimeout(() => first.remove(), 200);
  }
  updateCount();
}

function updateCount() {
  const items = document.querySelectorAll('.queue-item');
  const count = Math.max(0, items.length - 1); // -1 for pending removal
  const header = document.querySelector('.queue-header h2');
  if (header) header.textContent = `Up Next · ${count} items`;
}

function getNextItemData() {
  const next = document.querySelector('.queue-item');
  if (!next) return null;
  return {
    id: next.dataset.id,
    type: next.dataset.type,
    provider: next.dataset.provider,
    providerId: next.dataset.providerId,
    url: next.dataset.url,
    progress: parseFloat(next.dataset.progress) || 0,
    title: next.dataset.title,
    playlistIndex: next.dataset.playlistIndex,
    playlistCount: next.dataset.playlistCount,
    playlistTitle: next.dataset.playlistTitle,
    currentVideoId: next.dataset.currentVideoId,
  };
}

function playItem(item) {
  currentItemId = item.id;
  lastSavedProgress = item.progress;
  currentPlaylist = null;

  if (item.type === 'playlist' && item.provider === 'youtube') {
    playPlaylist(item);
    return;
  }

  if (item.provider === 'youtube' && item.providerId) {
    npSource.textContent = 'YouTube';
    npTitle.textContent = item.title;
    playYouTube(item.providerId, item.progress);
    return;
  }

  if (item.provider === 'spotify' && item.providerId) {
    playSpotify(item.providerId);
    return;
  }

  if (item.type === 'call') {
    if (item.url) window.location.href = item.url;
    completeItem(item.id);
    removeFirstQueueItem();
    setTimeout(() => {
      const next = getNextItemData();
      if (next) updateGoButton(next);
      else showEmpty();
    }, 250);
    return;
  }

  // Generic link — open in new tab, mark complete
  if (item.url) window.open(item.url, '_blank');
  completeItem(item.id);
  removeFirstQueueItem();
  setTimeout(() => {
    const next = getNextItemData();
    if (next) updateGoButton(next);
    else showEmpty();
  }, 250);
}

function advanceToNext() {
  stopPlayer();
  removeFirstQueueItem();

  setTimeout(() => {
    const next = getNextItemData();
    if (next) {
      playItem(next);
    } else {
      nowPlaying.classList.remove('active');
      ytContainer.classList.remove('active');
      if (go) {
        go.style.opacity = '';
        go.style.pointerEvents = '';
      }
      showEmpty();
    }
  }, 250);
}

function updateGoButton(item) {
  if (!go) return;
  go.dataset.id = item.id;
  go.dataset.type = item.type;
  go.dataset.provider = item.provider;
  go.dataset.providerId = item.providerId;
  go.dataset.url = item.url;
  go.dataset.progress = item.progress;
  go.dataset.title = item.title;
  go.dataset.playlistIndex = item.playlistIndex;
  go.dataset.playlistCount = item.playlistCount;
  go.dataset.playlistTitle = item.playlistTitle;
  go.dataset.currentVideoId = item.currentVideoId;
  go.style.opacity = '';
  go.style.pointerEvents = '';
  nowPlaying.classList.remove('active');
}

function showEmpty() {
  goSection.innerHTML = '<div class="go-button empty">GO</div>';
  nowPlaying.classList.remove('active');
}

// --- Go button handler ---
if (go) {
  go.addEventListener('click', function (e) {
    e.preventDefault();
    if (goDisabled) return;

    goDisabled = true;
    setTimeout(() => { goDisabled = false; }, 500);

    const item = {
      id: go.dataset.id,
      type: go.dataset.type,
      provider: go.dataset.provider,
      providerId: go.dataset.providerId,
      url: go.dataset.url,
      progress: parseFloat(go.dataset.progress) || 0,
      title: go.dataset.title,
      playlistIndex: go.dataset.playlistIndex,
      playlistCount: go.dataset.playlistCount,
      playlistTitle: go.dataset.playlistTitle,
      currentVideoId: go.dataset.currentVideoId,
    };

    playItem(item);
  });
}

// --- Next button ---
if (nextBtn) {
  nextBtn.addEventListener('click', function () {
    if (currentPlaylist) {
      playNextInPlaylist();
    } else {
      completeItem(currentItemId);
      advanceToNext();
    }
  });
}

// --- Pause/Play button ---
if (pauseBtn) {
  pauseBtn.addEventListener('click', function () {
    if (!ytPlayer || typeof ytPlayer.getPlayerState !== 'function') return;
    const state = ytPlayer.getPlayerState();
    if (state === YT.PlayerState.PLAYING) {
      ytPlayer.pauseVideo();
    } else {
      ytPlayer.playVideo();
    }
    // syncPauseButton will be called by onStateChange
  });
}

// --- Progress bar seek ---
if (progressWrap) {
  progressWrap.addEventListener('click', function (e) {
    if (!ytPlayer || typeof ytPlayer.getDuration !== 'function') return;
    const rect = progressWrap.getBoundingClientRect();
    const pct = (e.clientX - rect.left) / rect.width;
    const seekTo = pct * ytPlayer.getDuration();
    ytPlayer.seekTo(seekTo, true);
    if (currentPlaylist) {
      savePlaylistProgress(currentItemId, currentPlaylist.currentIndex, seekTo, ytPlayer.getDuration());
    } else {
      saveProgress(currentItemId, seekTo, ytPlayer.getDuration());
    }
  });
}

// --- Save progress on page hide ---
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && ytPlayer && typeof ytPlayer.getCurrentTime === 'function') {
    if (currentPlaylist) {
      const data = JSON.stringify({
        playlistIndex: currentPlaylist.currentIndex,
        progressSeconds: ytPlayer.getCurrentTime(),
        durationSeconds: ytPlayer.getDuration(),
      });
      navigator.sendBeacon(`/api/items/${currentItemId}/playlist-progress`, new Blob([data], { type: 'application/json' }));
    } else {
      const data = JSON.stringify({
        progressSeconds: ytPlayer.getCurrentTime(),
        durationSeconds: ytPlayer.getDuration(),
      });
      navigator.sendBeacon(`/api/items/${currentItemId}/progress`, new Blob([data], { type: 'application/json' }));
    }
  }
});

// --- Swipe-to-delete ---
function initSwipe(item) {
  let startX = 0;
  let currentX = 0;
  let swiping = false;
  const content = item.querySelector('.queue-item-content');
  const threshold = 100;

  item.addEventListener('touchstart', e => {
    startX = e.touches[0].clientX;
    currentX = startX;
    swiping = true;
    content.style.transition = 'none';
  });

  item.addEventListener('touchmove', e => {
    if (!swiping) return;
    currentX = e.touches[0].clientX;
    const dx = currentX - startX;
    if (dx < 0) content.style.transform = `translateX(${dx}px)`;
  });

  item.addEventListener('touchend', () => {
    if (!swiping) return;
    swiping = false;
    content.style.transition = 'transform 0.2s';

    const dx = currentX - startX;
    if (dx < -threshold) {
      content.style.transform = `translateX(-100%)`;
      item.style.transition = 'height 0.2s, opacity 0.2s';
      item.style.height = '0';
      item.style.opacity = '0';
      item.style.overflow = 'hidden';

      const id = item.dataset.id;
      fetch(`/items/${id}/delete`, {
        method: 'POST',
        headers: { 'Accept': 'application/json' },
        keepalive: true,
      });

      setTimeout(() => {
        item.remove();
        const remaining = document.querySelectorAll('.queue-item').length;
        const header = document.querySelector('.queue-header h2');
        if (header) header.textContent = `Up Next · ${remaining} items`;
        // If deleted item was the Go target, promote next
        if (go && !document.querySelector('.queue-item[data-id="' + go.dataset.id + '"]')) {
          const next = getNextItemData();
          if (next) updateGoButton(next);
          else showEmpty();
        }
      }, 200);
    } else {
      content.style.transform = 'translateX(0)';
    }
  });
}

document.querySelectorAll('.queue-item').forEach(initSwipe);
