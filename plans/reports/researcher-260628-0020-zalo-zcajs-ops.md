# zca-js@2.1.2 + Zalo Personal Account Bot Operations Research

## Scope

Practical operational guide for Zalo Personal account automation via `zca-js@2.1.2` (unofficial persistent socket). Source analysis from openclaw `zalouser` extension.

**Target implementation**: NoelFoods CRM Zalo customer-care bot using openclaw patterns.

## 1. zca-js API Surface

### Core Initialization

```typescript
import { createZalo } from "zca-js";

const zalo = await createZalo({
  logging: false,
  selfListen: false,
});
```

**Source**: openclaw/src/zalo-js.ts:750-753, 1549

### QR Login Flow

```typescript
const api = await zalo.loginQR(undefined, (event: LoginQRCallbackEvent) => {
  switch (event.type) {
    case 0: // QRCodeGenerated
      const qrImage = event.data.image; // base64 data URL
      break;
    case 1: // QRCodeExpired
      event.actions.retry(); // or abort
      break;
    case 2: // QRCodeScanned
      const { avatar, display_name } = event.data;
      break;
    case 3: // QRCodeDeclined
      break;
    case 4: // GotLoginInfo
      const { imei, cookie, userAgent } = event.data;
      // Save credentials
      break;
  }
});
```

**Callback event types** (openclaw/src/zca-constants.ts:7-13):

- `0` = QRCodeGenerated (base64 image)
- `1` = QRCodeExpired (retry or abort)
- `2` = QRCodeScanned (user info)
- `3` = QRCodeDeclined
- `4` = GotLoginInfo (credentials)

### Session Restore

```typescript
const api = await zalo.login({
  imei: stored.imei,
  cookie: stored.cookie, // Array from previous session
  userAgent: stored.userAgent,
  language: stored.language, // optional
});
```

**Source**: openclaw/src/zalo-js.ts:755-760

### Listener Events

```typescript
api.listener.on("message", (message: Message) => {
  // Handle inbound
});
api.listener.on("error", (error: Error) => {
  // Socket/transient errors
});
api.listener.on("closed", (code: number, reason: string) => {
  // Socket closed (not transient error)
});

api.listener.start({ retryOnClose: false });
api.listener.stop();
```

**Source**: openclaw/src/zalo-js.ts:1823-1828

### Message Sending

```typescript
const response = await api.sendMessage(
  message, // string | { msg: string, styles?: Style[], attachments?: [] }
  threadId, // string
  type, // ThreadType.User (0) | ThreadType.Group (1)
);
```

**ThreadType enum** (openclaw/src/zca-constants.ts:2-5):

- `ThreadType.User = 0` (DM)
- `ThreadType.Group = 1`

**Source**: openclaw/src/zalo-js.ts:1247-1250, 1227

## 2. Inbound Message Object Shape

### Core Message Structure

```typescript
interface Message {
  type: number; // ThreadType.User (0) | ThreadType.Group (1)
  threadId: string; // Conversation ID
  isSelf: boolean; // Own message detection
  data: {
    uidFrom: string; // Sender userId
    idTo: string; // Recipient ID (group or user)
    dName: string; // Display name
    content: string | object; // Message body
    ts: string | number; // Timestamp (sec or ms)
    msgId: string; // Server message ID
    cliMsgId: string; // Client message ID
    mentions: Array<{ uid: string; pos?: number; len?: number }>;
    quote?: {
      // Reply context
      ownerId: string;
      globalMsgId: string;
      msg: string;
    };
    attachments?: unknown[]; // Media presence indicator
    msgType?: string; // Message type (webchat default)
  };
}
```

**Source**: openclaw/src/zalo-js.ts:927-987, src/zca-client.ts:53-58

### Media Detection

Inbound media detected via:

- `data.attachments` array presence (non-empty = media)
- `data.content` object structure (link share, attachment metadata)
- `data.msgType` field varies by attachment type

**Own message detection**: `message.isSelf === true` (source: openclaw/src/zalo-js.ts:1795)

**Processing example**:

```typescript
if (message.isSelf) return; // Skip own messages
const data = message.data;
const content = normalizeMessageContent(data.content);
const hasMedia = Array.isArray(data.attachments) && data.attachments.length > 0;
```

## 3. Credential Persistence

### Stored Credential Shape

```typescript
interface StoredZaloCredentials {
  imei: string;
  cookie: Array<{
    // Cookie jar array
    key: string;
    value: string;
    domain: string;
    path?: string;
    httpOnly?: boolean;
    secure?: boolean;
    expiration?: number;
  }>;
  userAgent: string;
  language?: string;
  createdAt: string; // ISO timestamp
  lastUsedAt?: string; // ISO timestamp
}
```

**Source**: openclaw/src/zalo-js.ts:103-110, 1606-1613

### Storage Location

```
~/.openclaw/credentials/zalouser/
├── credentials.json           # Default profile
└── credentials-{profile}.json # Named profiles
```

**Source**: openclaw/src/zalo-js.ts:112-130

### Refresh-on-Login

After successful QR login or session restore, openclaw immediately writes credentials:

```typescript
writeApiCredentials(profile, api, capturedCredentials);
// Persists: imei, cookie[], userAgent, language
```

**Best-effort semantics**: Write after every successful login/restore. No incremental cookie updates during operation (only on login).

**Source**: openclaw/src/zalo-js.ts:1616, 765

## 4. Reconnection & Watchdog

### Reconnection Strategy

**Manual reconnect only**: `api.listener.start({ retryOnClose: false })` - openclaw disables built-in retry.

**Watchdog mechanism** (openclaw/src/zalo-js.ts:1834-1848):

- Interval: 30s (`LISTENER_WATCHDOG_INTERVAL_MS`)
- Gap threshold: 35s (`LISTENER_WATCHDOG_MAX_GAP_MS`)
- If event loop blocks >35s → forces reconnect

**Watchdog logic**:

```typescript
const gapMs = now - lastWatchdogTickAt;
if (gapMs > 35000) {
  failListener(new Error(`Watchdog gap (${gapMs / 1000}s): forcing reconnect`));
}
```

### Socket Lifecycle

**Error vs Closed semantics**:

- `error` event: Transient failures (network hiccup, temporary server issue)
- `closed` event: Socket disconnected (code + reason)

Both trigger cleanup + invalidate API + error callback.

**Detection**: Stale socket detected via watchdog gap or explicit `closed` event.

**Source**: openclaw/src/zalo-js.ts:1805-1821

## 5. Rate-Limit / Anti-Ban Patterns (PERSONAL Account)

### Observed Throttling

**Text chunking**: 2000 char limit (`ZALO_TEXT_LIMIT`) - enforced at send layer.

```typescript
const ZALO_TEXT_LIMIT = 2000;
const chunks = splitStyledText(text, styles, 2000, mode);
// Chunks sent sequentially without delay
```

**Source**: openclaw/src/send.ts:18, 37-46

### Inter-Message Delays

**None observed in openclaw**. Chunks sent sequentially without `sleep()`.

**Only delays found**:

- QR login polling: 150ms between status checks (openclaw/src/zalo-js.ts:1658)
- Wait-for-login: 400ms race (openclaw/src/zalo-js.ts:1708)

### Anti-Ban Guidance (README)

> **Warning:** Using Zalo automation may result in account suspension or ban. Use at your own risk. This is an unofficial integration.

**No explicit throttling guidance** in openclaw codebase beyond:

- 2000 char message limit (Zalo platform constraint, not rate limit)
- No burst detection in code
- No volume limits configured

### Ban Signals (Unknown)

**Not documented in openclaw source**. Zalo ban triggers (volume, burst patterns) are external to this integration.

**Recommendation**: Implement conservative outbound throttling (see Gotchas below).

### Hard-coded Throttle Config

**Suggested** (not in openclaw):

```typescript
const RATE_LIMIT_MS = 1000; // 1 message per second
const BURST_LIMIT = 5; // Max 5 rapid messages
```

## 6. Gotchas

### Emoji/Style Parsing

**Markdown → Zalo styles**: `parseZalouserTextStyles()` converts markdown to Zalo style spans.

```typescript
// Input: "**bold** and _italic_"
// Output: styles: [{ start: 0, len: 4, st: "b" }, { start: 9, len: 6, st: "i" }]
```

**Style constants** (openclaw/src/zca-constants.ts:27-41):

- `b` = Bold, `i` = Italic, `u` = Underline, `s` = Strike
- `c_db342e` = Red, `c_f27806` = Orange (color codes)
- `f_13` = Small font, `f_18` = Big font
- `ind_$` = Indent (with `indentSize`)

**Clamping required**: Styles clamped to text length to prevent overflow.

**Source**: openclaw/src/zalo-js.ts:168-199, src/text-styles.ts

### Attachment Sending

**Shape requires Buffer**:

```typescript
attachments: [
  {
    data: Buffer.from(media), // Required
    filename: "image.jpg", // `${string}.${string}`
    metadata: { totalSize: buffer.length },
  },
];
```

**Audio/voice special handling**:

1. Upload attachment → get asset URL
2. Send via `api.sendVoice({ voiceUrl })`

**Source**: openclaw/src/zalo-js.ts:1244-1284

### Typing/Reaction Events

**Typing**: `api.sendTypingEvent(threadId, type, destType)`
**Reaction**: `api.addReaction(icon, { data: { msgId, cliMsgId }, threadId, type })`

**Reaction icons** (openclaw/src/zca-constants.ts:15-23):

- `/-heart`, `/-strong` (like)
- `:>`, `:o`, `:-((` (cry), `:-h` (angry)

**Source**: openclaw/src/zalo-js.ts:1400-1462

### Delivery Acks

Silent failures possible. acks sent via:

- `sendDeliveredEvent(isSeen, messages, type)`
- `sendSeenEvent(messages, type)`

**Swallowed errors** (openclaw/src/zalo-js.ts:317-319):

```typescript
try {
  await sendZalouserDeliveryAcks(...);
} catch (err) {
  logVerbose(...);  // Logged, not propagated
}
```

### Silent Breaks

1. **Own messages not filtered** → Loop if `isSelf` check missing
2. **Style overflow** → Styles beyond text length truncated
3. **Media URL 404** → Throws, no retry
4. **Socket stall** → Watchdog detects after 35s gap
5. **Mention parsing** → Empty `uidFrom` drops message

## 7. Version/Lock

**Confirmed**: `zca-js@2.1.2` (openclaw/package.json:12)

**Public npm**: Yes (zca-js on npm registry)

**Pin recommendation**:

```json
{
  "dependencies": {
    "zca-js": "2.1.2"
  }
}
```

**Source**: openclaw/extensions/zalouser/package.json:12

## 8. Deploy Caveats

### Persistent Socket in Dokku Worker

**Proxy/Region considerations**:

- **Vietnam IP preferred**: Zalo may flag non-VN IPs as suspicious
- **Proxy required**: If deploying outside VN, use VN exit IP
- **WebSocket stable connection**: Worker process needs persistent socket (not short-lived HTTP requests)

**Process type**:

```
# Procfile
worker: node zalo-listener.js
```

**Graceful shutdown**:

```typescript
abortSignal.addEventListener("abort", () => {
  api.listener.stop();
  process.exit(0);
});
```

**Source**: openclaw/src/zalo-js.ts:1852-1858

## Implementation Recommendation

Ranked for NoelFoods CRM context:

1. **Use openclaw patterns as ground truth** - Proven in production
2. **Pin zca-js@2.1.2** - Stable version
3. **Implement conservative throttling** - 1msg/sec, 5msg burst (not in openclaw)
4. **Add explicit Vietnam proxy** - If deploying outside VN
5. **Extend watchdog gap** - 35s may be too aggressive for mobile networks

## Unresolved

1. **Zalo ban signals**: What volume/frequency triggers account suspension? (Not documented in openclaw)
2. **Cookie refresh strategy**: Does zca-js auto-refresh cookies during long-lived sessions?
3. **Group mention detection**: How to reliably detect `@all` mentions in groups?
4. **Media type detection**: What `msgType` values indicate photo vs voice vs file?
5. **WebSocket proxy config**: How to configure proxy for zca-js WebSocket connection?
6. **Multi-account scaling**: Does zca-js support parallel instances or single-socket-per-process?
7. **Message deduplication**: Are `msgId` + `cliMsgId` globally unique for dedup?
8. **Regional rate limits**: Are Zalo rate limits different for VN vs non-VN IPs?

---

**Report date**: 2026-06-28  
**Source analysis**: openclaw/zalouser@2026.6.10 (zca-js@2.1.2)  
**Confidence**: High (grounded in production code, docs gaps noted)
