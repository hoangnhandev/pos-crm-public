# Background Tasks & Telegram Bot Research

## 1. Nitro Background Cron Initialization

**Mechanism**: Nitro plugins auto-register from `server/plugins/`, execute once at server startup via `definePlugin()` [nitro.build/docs/plugins](https://nitro.build/docs/plugins).

**Implementation**:

```ts
// server/plugins/cron-plugin.ts
import { definePlugin } from "nitro";

export default definePlugin((nitroApp) => {
  console.log("Nitro plugin loaded at startup");
  // Start cron jobs here - runs once per server boot
  startBackgroundJobs();
});
```

**Key Points**:

- Plugins run synchronously by filename order on first Nitro initialization
- Plugin functions must be synchronous (return `void`)
- Perfect for cron initialization in node-server preset (Dokku deployment)

**Sources**: [Nitro Plugins Docs](https://nitro.build/docs/plugins)

---

## 2. node-cron vs setInterval for Stateful Ticking

### node-cron

**Pros**:

- Cron syntax (`*/5 * * * *`) for flexible scheduling
- Built-in timezone support
- Manual start/stop control per job

**Cons**:

- External dependency (2.2k weekly downloads)
- Overkill for simple intervals
- More complex API

**When to Use**: Multiple schedules, complex cron patterns, timezone requirements

**Source**: [node-cron npm](https://www.npmjs.com/package/node-cron) | [GitHub](https://github.com/kelektiv/node-cron)

### setInterval (Native)

**Pros**:

- Zero dependencies
- Simple API (`setInterval(fn, ms)`)
- Lower memory footprint

**Cons**:

- **Drifts over time** - accumulates ~1ms delay per iteration [StackOverflow](https://stackoverflow.com/questions/8173580/setinterval-timing-slowly-drifts-away-from-staying-accurate)
- No timezone support
- Less precise for long intervals

**Drift Issue**:

- JavaScript single-threaded, blocking code delays intervals
- Each iteration's delay compounds (12ms drift over 30s reported [Node.js #21822](https://github.com/nodejs/node/issues/21822))
- Not suitable for time-critical tasks over long durations

**Recommendation**: Use `setInterval` for simple non-critical ticks (health checks). Use `node-cron` for scheduled tasks requiring precision or cron syntax. **Both require Postgres advisory locks** for multi-instance safety.

---

## 3. Telegram Bot API Minimal Notification Setup

### sendMessage Method

**Endpoint**: `POST https://api.telegram.org/bot<token>/sendMessage` [Telegram Bot API](https://core.telegram.org/bots/api)

**Required Parameters**:

- `chat_id`: Unique identifier for target chat (integer or `@username`)
- `text`: Message text (1-4096 chars after parsing)

**Authentication**: Token format `bot123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11` in URL

**Example**:

```ts
const response = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    chat_id: 123456789,
    text: "Server alert: Database backup completed",
  }),
});
```

### Getting chat_id

**Private Chat**: User sends `/start` → bot receives `message.from.id` in update

**Group/Supergroup**:

1. Add bot to group
2. Send message to group
3. Use helper bots: `@username_to_id_bot` or `@ForwardMsgGetBot` [Gist](https://gist.github.com/nafiesl/4ad622f344cd1dc3bb1ecbe468ff9f8a)
4. Extract from update: `message.chat.id` (negative for groups, e.g., `-1001234567890`)

**Channel**:

- Public: `@channelusername` → `chat_id` is username string
- Private: Use invite link with `@ForwardMsgGetBot` [StackOverflow](https://stackoverflow.com/questions/33858927/how-to-obtain-the-chat_id-of-a-private-telegram-channel)

### Rate Limits

- 30 messages/sec default per bot
- Message length: 4096 chars max
- Use `disable_notification: true` for silent alerts

---

## Unresolved Questions

1. **Multi-instance coordination**: Need to confirm if Dokku runs multiple Node.js processes simultaneously or if single instance is guaranteed. If multiple, Postgres `pg_advisory_xact_lock` required for cron deduplication.

2. **Graceful shutdown**: Need to verify Nitro's `close` hook cleanup behavior in Dokku deployments - do pending interval/cron jobs complete before termination?

3. **Chat ID persistence**: For group notifications, should chat_id be stored in DB or env config? Groups can be archived/renamed affecting username-based IDs.

4. **Error handling**: Telegram API failures (network, bot blocked by user) - should failed notifications be queued for retry or logged/discarded?
