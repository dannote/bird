# bird 🐦 — X/Twitter CLI using official API v2

A fast CLI for searching, reading tweets, and exploring user profiles using the **official X/Twitter API v2**.

## Features

- 🔍 **Search** recent tweets (last 7 days)
- 📖 **Read** individual tweets by ID or URL
- 👤 **User profiles** with follower/following counts
- 📜 **User tweets** timeline
- 👥 **Followers/Following** lists
- 📄 **JSON output** for scripting

## Install

```bash
npm install -g @dannote/bird
# or
pnpm add -g @dannote/bird
# or
bun add -g @dannote/bird
```

## Authentication

This CLI uses **Bearer Token (App-Only)** authentication. Get your token from the [X Developer Portal](https://developer.x.com/).

```bash
export X_BEARER_TOKEN="your-bearer-token"
```

Or set `TWITTER_BEARER_TOKEN` as an alternative.

## Commands

### Search

Search recent tweets (last 7 days):

```bash
bird search "Claude AI" -n 10
bird search "from:elonmusk" -n 5
bird search "#bitcoin" --json
```

### Read Tweet

Read a single tweet by ID or URL:

```bash
bird read 1585841080431321088
bird read https://x.com/elonmusk/status/1585841080431321088 --json
```

### User Profile

Get user profile information:

```bash
bird user elonmusk
bird user @anthropic --json
```

### User Tweets

Get tweets from a user's timeline:

```bash
bird user-tweets elonmusk -n 20
bird user-tweets @anthropic --no-retweets --json
```

Options:
- `-n, --count <number>` — Number of results (default: 10)
- `--no-replies` — Exclude replies
- `--no-retweets` — Exclude retweets
- `--cursor <token>` — Pagination cursor

### Followers

Get a user's followers:

```bash
bird followers elonmusk -n 100
bird followers @anthropic --json
```

### Following

Get users that someone follows:

```bash
bird following elonmusk -n 100
bird following @anthropic --json
```

### Check Credentials

Verify your API token is configured:

```bash
bird check
```

## Output Formats

### Human-Readable (default)

```
@elonmusk (Elon Musk)
the bird is freed
❤️ 2211634  🔁 301545  💬 123566
📅 10/28/2022, 6:49:11 AM
```

### JSON

Add `--json` to any command for structured output:

```bash
bird user elonmusk --json
```

```json
{
  "id": "44196397",
  "username": "elonmusk",
  "name": "Elon Musk",
  "followersCount": 232696510,
  "followingCount": 1273,
  "tweetCount": 94848,
  "verified": true
}
```

## Pagination

Commands that return lists include a `nextCursor` for pagination:

```bash
bird search "AI" -n 10
# ... results ...
# Next page: bird search "AI" --cursor b26v89c19zqg8o3...

bird search "AI" -n 10 --cursor b26v89c19zqg8o3...
```

## API Limits

- **Search**: Recent tweets only (last 7 days)
- **Rate limits**: Varies by endpoint and access level
- **Mentions**: Requires User Context (OAuth 1.0a), not supported in App-Only mode

See [X API v2 documentation](https://developer.x.com/en/docs/twitter-api) for details.

## Library Usage

```typescript
import { XApiV2Client } from '@dannote/bird';

const client = new XApiV2Client({ 
  bearerToken: process.env.X_BEARER_TOKEN! 
});

// Search tweets
const results = await client.searchRecentTweets('Claude AI', { maxResults: 10 });

// Get user
const user = await client.getUserByUsername('elonmusk');

// Get user's tweets
const tweets = await client.getUserTweets(user.user!.id, { maxResults: 20 });
```

## Development

```bash
pnpm install
pnpm run build:dist
pnpm test
```

## License

MIT
