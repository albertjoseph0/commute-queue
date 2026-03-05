# Future Features

Features deferred from MVP, to be built incrementally.

## Source Connectors
- Spotify OAuth integration — sync playlists, saved tracks, liked episodes
- YouTube OAuth integration — sync liked videos, playlists, watch later
- Podcast RSS feed support
- Safari Reading List import (via iOS Shortcut workaround)

## Smart Mix Algorithm
- Duration-aware knapsack packing (fit content to commute length)
- Priority weighting: Telegram items > fresh synced > stale
- Content type diversity — interleave music, long-form, calls
- Recency decay — boost old items, eventually auto-archive
- Skip/complete learning — deprioritize content types the user skips

## Commute Detection
- Geolocation-based commute pattern detection
- Auto-detect departure time, duration, days of week
- Pre-generate mix before commute starts
- Push notification when commute detected ("Your mix is ready")
- Adapt to traffic — pad extra content for longer commutes

## Enhanced UI
- Drag to reorder items in the queue
- Lock individual items through reshuffles
- "Now playing" view with auto-advance to next item
- Night-before review mode
- Estimated total duration display with fill bar

## Article TTS (Text-to-Speech)
- User sends a URL to an article/blog post via Telegram
- Server scrapes the article content (using readability/parser)
- Converts to speech via Web Speech API or a TTS service
- Plays as an audio item in the embedded player with progress tracking

## Telegram Bot Enhancements
- Topic-based input ("learn about stoicism") → auto-find content
- Contact name parsing for call cards with smart suggestions
- "You haven't called Dad in 3 weeks" proactive call scheduling
- Time-aware suggestions — don't suggest calls at 6am
- Voice memo support — queue as-is for playback

## Content Intelligence
- URL metadata scraping (title, duration, type, thumbnail)
- Auto-categorization of content (article, video, podcast, music)
- TTS for articles and notes
- "For Your Commute" discovery — recommend content from sources the user hasn't explicitly saved

## Offline & PWA
- Service worker for shell + last mix caching
- Pre-cache TTS audio for offline playback
- Background sync for Telegram items received while offline

## Social
- Trending content among friends
- Share your commute mix
