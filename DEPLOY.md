# Deploying Commute Thing

## Prerequisites

- Docker installed on your server
- A domain name with HTTPS (required for Telegram webhooks)
- A Telegram bot token from [@BotFather](https://t.me/BotFather)

## 1. Create the Telegram Bot

1. Open Telegram on your phone and search for **@BotFather** (it has a blue checkmark)
2. Tap **Start** or send `/start`
3. Send `/newbot`
4. BotFather will ask: **"Alright, a new bot. How are we going to call it?"**
   - Type a display name, e.g. `My Commute Queue`
5. BotFather will ask: **"Good. Now let's choose a username for your bot."**
   - This must end in `bot`, e.g. `my_commute_queue_bot`
   - If taken, try variations until one works
6. BotFather will reply with a message containing your **bot token** — it looks like:
   ```
   7123456789:AAF1x2y3z4-abcDEFghiJKLmnoPQRstu
   ```
   Copy this token. This is your `TELEGRAM_BOT_TOKEN`.

**Optional but recommended — set bot commands and description:**

Send these messages to @BotFather one at a time:

```
/setdescription
```
Select your bot, then type:
```
Send me stuff for your commute — links, notes, or "call Mom"
```

```
/setcommands
```
Select your bot, then type:
```
start - Get started
login - Get a link to open the web app
```

This gives users a nice command menu when they open your bot.

## 2. Configure Environment

```bash
cp .env.example .env
```

Edit `.env`:

```
TELEGRAM_BOT_TOKEN=123456:ABC-DEF...
APP_URL=https://your-domain.com
WEBHOOK_SECRET=some-random-string-here
DB_PATH=/app/data/commute.db
PORT=3000
```

Generate a random webhook secret:

```bash
openssl rand -hex 20
```

## 3. Build and Run with Docker

```bash
# Build the image
docker build -t commute-thing .

# Run the container
docker run -d \
  --name commute-thing \
  --restart unless-stopped \
  --env-file .env \
  -p 3000:3000 \
  -v commute-data:/app/data \
  commute-thing
```

The `-v commute-data:/app/data` mount ensures your SQLite database persists across container restarts.

## 4. Set Up HTTPS Reverse Proxy

Telegram requires HTTPS for webhooks. Use nginx or Caddy in front of the container.

**Caddy (simplest):**

```
your-domain.com {
    reverse_proxy localhost:3000
}
```

**nginx:**

```nginx
server {
    listen 443 ssl;
    server_name your-domain.com;

    ssl_certificate /path/to/cert.pem;
    ssl_certificate_key /path/to/key.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
    }
}
```

## 5. Register the Telegram Webhook

Once your server is running with HTTPS, register the webhook:

```bash
curl -X POST "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{"url": "https://your-domain.com/telegram/webhook/<YOUR_WEBHOOK_SECRET>"}'
```

You should get `{"ok": true, "result": true}`.

Verify it's working:

```bash
curl "https://api.telegram.org/bot<YOUR_BOT_TOKEN>/getWebhookInfo"
```

## 6. Log In

1. Open Telegram and message your bot
2. Send `/login`
3. Tap the login link — this opens the web app and sets your session
4. Add the page to your iOS home screen for a native app feel

## Docker Compose (Alternative)

```yaml
services:
  commute-thing:
    build: .
    restart: unless-stopped
    env_file: .env
    ports:
      - "3000:3000"
    volumes:
      - commute-data:/app/data

volumes:
  commute-data:
```

```bash
docker compose up -d
```

## Useful Commands

```bash
# View logs
docker logs -f commute-thing

# Restart
docker restart commute-thing

# Rebuild and redeploy
docker build -t commute-thing . && docker restart commute-thing

# Back up the database
docker cp commute-thing:/app/data/commute.db ./commute-backup.db
```
