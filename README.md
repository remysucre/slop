# Slop HN

A userscript that adds a **slop** button to Hacker News, plus a small Cloudflare Worker that counts the votes. Each story shows how many readers flagged it.

## Install the button

1. Install a userscript manager, such as Tampermonkey, Violentmonkey, or Userscripts (Safari on macOS and iOS).
2. Open https://slop-hn.remywang.workers.dev and install the script.

## Run locally

```sh
npm install
echo "IP_KEY=dev" > .dev.vars
npm run dev          # http://localhost:8787
```

## Deploy

```sh
npx wrangler login
npx wrangler d1 create slop      # copy the database_id into wrangler.toml
npx wrangler d1 execute slop --remote --file schema.sql
npm run deploy
openssl rand -hex 32 | npx wrangler secret put IP_KEY
```

## How it works

| Route | What it does |
|---|---|
| `GET /` | Redirects to the userscript |
| `GET /slop.user.js` | The userscript, with the Worker's address filled in |
| `GET /scores?ids=1,2,3` | Slop counts for up to 100 IDs |
| `POST /slop/:id` | Flags a story. Needs `Content-Type: application/json`. Limited to about 20 per minute per IP |

- One vote per IP per story (per /64 for IPv6), so people sharing a network share a vote.
- IPs are stored only as hashes keyed with `IP_KEY`. Changing the key lets everyone vote again.
