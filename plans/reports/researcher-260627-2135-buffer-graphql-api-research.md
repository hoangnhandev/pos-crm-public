# Buffer GraphQL API Research Report

**Date:** 2026-06-27
**Type:** API Integration Research
**Status:** COMPLETE

## Executive Summary

Buffer migrated from REST (`bufferapp.com/1`) to GraphQL (`api.buffer.com`). The new API supports creating posts with images via the `createPost` mutation with an `assets` parameter. **Critical finding:** Image URLs are passed directly in the mutation - no separate upload endpoint required. Authentication uses Bearer tokens from `publish.buffer.com/settings/api`.

## 1. Authentication Methods

### API Key (Simplest)

**Source:** https://developers.buffer.com/guides/authentication.html

**How to get:**

1. Log in to Buffer account
2. Navigate to Settings → API
3. Create API key
4. Copy key

**Usage:**

```bash
Authorization: Bearer YOUR_API_KEY
```

**Key constraints:**

- Acts on YOUR account only
- Access to ALL organizations in your account
- No per-organization scoping
- Must include in every request header

**Security best practices:**

- Never commit to version control
- Don't expose in client-side code
- Use environment variables
- Rotate if compromised

### OAuth 2.0 (For multi-tenant apps)

**Flow:** Authorization Code with PKCE (required for all OAuth clients)

**Endpoints:**

- Authorization: `https://auth.buffer.com/auth`
- Token exchange: `https://auth.buffer.com/token`

**Scopes:**

- `posts:read` - View posts/queue
- `posts:write` - Create/manage posts (REQUIRED for posting)
- `ideas:read` - View ideas
- `ideas:write` - Create/manage ideas
- `account:read` - View account info
- `account:write` - Update settings
- `offline_access` - Get refresh token

**PKCE required** - No implicit flow, client credentials flow, or device code flow supported.

## 2. GraphQL Endpoint

**Source:** https://developers.buffer.com/guides/getting-started.html

**Endpoint:** `https://api.buffer.com`

**Method:** POST only

**Headers required:**

```
Content-Type: application/json
Authorization: Bearer YOUR_API_KEY
```

**Example curl:**

```bash
curl -X POST 'https://api.buffer.com' \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer YOUR_API_KEY' \
  -d '{"query": "..."}'
```

## 3. Channel Discovery

**Source:** https://developers.buffer.com/guides/your-first-post.html

**Step 1: Get Organization ID**

```graphql
query GetOrganizations {
  account {
    organizations {
      id
      name
    }
  }
}
```

**Step 2: Get Channels**

```graphql
query GetChannels($organizationId: ID!) {
  channels(input: { organizationId: $organizationId }) {
    id
    name
    service
  }
}
```

**Response:**

```json
{
  "data": {
    "channels": [
      { "id": "abc123", "name": "My Facebook Page", "service": "facebook" },
      { "id": "def456", "name": "@mytwitter", "service": "twitter" }
    ]
  }
}
```

**Filtering for Facebook only:**

```graphql
query GetChannels($organizationId: ID!) {
  channels(input: { organizationId: $organizationId, filter: { product: publish } }) {
    id
    name
    service
    type
  }
}
```

**Service enum values:** `instagram`, `facebook`, `twitter`, `linkedin`, `pinterest`, `tiktok`, `googlebusiness`, `mastodon`, `youtube`, `threads`, `bluesky`

## 4. CREATE POST WITH IMAGE (CRITICAL)

**Source:** https://developers.buffer.com/examples/ (Create Image Post example)

### Exact Mutation Shape

**Basic image post:**

```graphql
mutation CreateImagePost($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess {
      post {
        id
        text
        dueAt
        assets {
          id
          type
          source
          thumbnail
        }
      }
    }
    ... on MutationError {
      message
    }
  }
}
```

**Variables:**

```json
{
  "input": {
    "channelId": "FACEBOOK_CHANNEL_ID",
    "text": "Check out this amazing image!",
    "schedulingType": "automatic",
    "mode": "addToQueue",
    "assets": {
      "images": [
        {
          "url": "https://example.com/image.jpg",
          "thumbnailUrl": "https://example.com/thumb.jpg",
          "metadata": {
            "altText": "Product photo showing new features",
            "dimensions": {
              "width": 1200,
              "height": 630
            }
          }
        }
      ]
    }
  }
}
```

### Image Asset Input Structure

**Source:** https://developers.buffer.com/reference.html (ImageAssetInput)

```typescript
interface ImageAssetInput {
  url: string; // REQUIRED - Direct URL to image
  thumbnailUrl: string; // REQUIRED - Thumbnail URL
  metadata: ImageMetadataInput;
}

interface ImageMetadataInput {
  altText: string; // REQUIRED - Accessibility
  dimensions?: ImageDimensionsInput;
  userTags?: UserTagInput[];
  animatedThumbnail?: string;
}

interface ImageDimensionsInput {
  width: number;
  height: number;
}
```

### Supported Image Formats

- JPG, PNG, HEIC, WebP (all networks)
- GIF (Facebook, X/Twitter, Mastodon, Bluesky, Pinterest only)

### Facebook-Specific Constraints

**Source:** https://support.buffer.com/article/615-attaching-images-videos-and-other-media-to-your-posts

- **Up to 10 images per post**
- Image size limits apply (see Buffer docs for specifics)
- Alt text supported for accessibility
- Can reorder images via drag-and-drop (UI feature)

### Scheduled Image Post

**For specific publish time:**

```json
{
  "input": {
    "channelId": "FACEBOOK_CHANNEL_ID",
    "text": "Scheduled image post",
    "schedulingType": "automatic",
    "mode": "customScheduled",
    "dueAt": "2026-07-01T15:00:00.000Z",
    "assets": {
      "images": [
        {
          "url": "https://example.com/image.jpg",
          "thumbnailUrl": "https://example.com/thumb.jpg",
          "metadata": {
            "altText": "Description"
          }
        }
      ]
    }
  }
}
```

### No Separate Upload Endpoint

**KEY FINDING:** Buffer does NOT have a separate image upload mutation. Images are referenced by URL directly in the `createPost` mutation. Your image must be:

- Hosted publicly accessible URL
- Valid image format (JPG, PNG, etc.)
- Reasonable file size (Buffer will validate)

## 5. Scheduling Controls

**Source:** https://developers.buffer.com/guides/your-first-post.html

### Scheduling Types

**`schedulingType` enum:**

- `automatic` - Buffer auto-publishes at scheduled time
- `notification` - Sends push notification to user to manually post

**`mode` enum:**

- `addToQueue` - Add to next available slot (based on posting schedule)
- `shareNow` - Publish immediately
- `customScheduled` - Set specific `dueAt` timestamp
- `shareNext` - Publish at next available slot
- `recommendedTime` - Use AI-recommended time

### Queue Management

**Get posting schedule:**

```graphql
query GetChannelSchedule($channelId: ID!) {
  channel(input: { id: $channelId }) {
    postingSchedule {
      day
      times
      paused
    }
  }
}
```

**Check queue status:**

```graphql
query GetScheduledPosts($orgId: ID!, $channelId: ID!) {
  posts(
    input: { organizationId: $orgId, filter: { channelIds: [$channelId], status: [scheduled] } }
  ) {
    edges {
      node {
        id
        dueAt
        text
      }
    }
  }
}
```

## 6. Rate Limits & Plan Constraints

**Source:** https://buffer.com/pricing, https://support.buffer.com/article/615-attaching-images-videos-and-other-media-to-your-posts

### Free Plan Limits (2025-2026)

**Channels:**

- **3 channels maximum** (any social platforms)

**Scheduled Posts:**

- **10 scheduled posts per channel**
- Max 30 total scheduled posts (10 × 3 channels)

**Queue behavior:**

- Once post publishes → slot frees up
- Must "top up" queue regularly
- Cannot batch-schedule weeks in advance

**What's NOT included:**

- Analytics (paid feature)
- Advanced scheduling features
- Team collaboration features

### API Rate Limits

**Documented limits:** None publicly documented in official docs

**Best practices:**

- Implement exponential backoff on errors
- Respect `429 Too Many Requests` responses
- Cache organization/channel data
- Don't poll for changes (use webhooks if available)

### Organization Limits Query

Check current limits via API:

```graphql
query GetOrgLimits($orgId: ID!) {
  organizations(filter: { organizationId: $orgId }) {
    limits {
      channels
      members
      scheduledPosts
      scheduledThreadsPerChannel
      scheduledStoriesPerChannel
    }
  }
}
```

## 7. Node.js SDK Availability

**Sources:** npm search, Buffer docs

### Official SDK Status

**NO official Buffer GraphQL SDK exists on npm.**

### Community Options

**1. buffer-node** (Community)

- Repo: https://github.com/matthistuff/buffer-node
- Install: `npm install buffer-node`
- **Warning:** Likely REST-based, NOT GraphQL
- Not actively maintained (use at own risk)

### Recommended Approach

**Use standard GraphQL client with Buffer's API:**

**Option 1: graphql-request (lightweight)**

```bash
npm install graphql-request graphql
```

```typescript
import { GraphQLClient } from "graphql-request";

const client = new GraphQLClient("https://api.buffer.com", {
  headers: {
    Authorization: `Bearer ${process.env.BUFFER_API_KEY}`,
  },
});

const mutation = `
  mutation CreateImagePost($input: CreatePostInput!) {
    createPost(input: $input) {
      ... on PostActionSuccess {
        post { id dueAt }
      }
      ... on MutationError {
        message
      }
    }
  }
`;

const result = await client.request(mutation, {
  input: {
    channelId: "xxx",
    text: "Hello from Node.js!",
    schedulingType: "automatic",
    mode: "addToQueue",
    assets: {
      images: [
        {
          url: "https://example.com/image.jpg",
          thumbnailUrl: "https://example.com/thumb.jpg",
          metadata: { altText: "My image" },
        },
      ],
    },
  },
});
```

**Option 2: Apollo Client (feature-rich)**

```bash
npm install @apollo/client graphql
```

Better for caching, subscriptions, complex queries. Overkill for simple posting.

**Option 3: node-fetch (zero dependencies)**

```bash
npm install node-fetch
```

```typescript
const response = await fetch('https://api.buffer.com', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${process.env.BUFFER_API_KEY}`,
  },
  body: JSON.stringify({
    query: `mutation { createPost(input: {...}) { ... } }`,
    variables: { input: {...} }
  })
});
```

### CLI Tool

Buffer provides official CLI:

- Documentation mentioned in examples
- For terminal-based access
- Not Node.js SDK, but alternative interface

## 8. Error Handling

**Source:** https://developers.buffer.com/reference.html

### Error Types

```graphql
union PostActionPayload =
  | PostActionSuccess
  | NotFoundError
  | UnauthorizedError
  | UnexpectedError
  | RestProxyError
  | LimitReachedError
  | InvalidInputError
```

**Always handle:**

```graphql
... on MutationError {
  message
}
... on LimitReachedError {
  message
}
... on UnauthorizedError {
  message
}
```

**Common errors:**

- `Channel not found` - Invalid channelId
- `Queue limit reached` - Free plan 10-post limit
- `Invalid image URL` - Image not accessible
- `401 Unauthorized` - Missing/invalid API key

## 9. Architecture Recommendations

### For Your Node.js Integration

**Pattern 1: Simple Direct Client (Recommended)**

```typescript
class BufferClient {
  private client: GraphQLClient;

  constructor(apiKey: string) {
    this.client = new GraphQLClient('https://api.buffer.com', {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
  }

  async createImagePost(params: {
    channelId: string;
    text: string;
    imageUrl: string;
    scheduledAt?: Date;
  }) {
    const mutation = /* ... */;
    return this.client.request(mutation, { input: params });
  }
}
```

**Pattern 2: With Queue Management**

```typescript
class BufferQueueManager {
  async checkQueueCapacity(channelId: string): Promise<number> {
    // Query scheduled posts count
  }

  async postWhenAvailable(params: PostParams) {
    // Check limit → post or queue
  }
}
```

### Image Hosting Strategy

**Since Buffer requires public URLs:**

**Option A: Use your existing CDN**

- Upload image to your S3/Cloudinary/etc.
- Pass CDN URL to Buffer
- Best for: Already hosting images

**Option B: Temporary hosting service**

- Upload to Cloudinary/imgbb/tempfiles
- Pass temporary URL
- Risk: URL expires before Buffer publishes
- Best for: Immediate posts only

**Option C: Buffer's media handling**

- Buffer may cache/proxy images
- Not well-documented
- Test with your image URLs

### Integration Flow

```
1. Auth: Get API key from publish.buffer.com/settings/api
2. Discover: Query channels → Filter for Facebook Pages → Get channelId
3. Check limits: Query org limits → Ensure queue capacity
4. Prepare: Host image → Get public URL → Generate thumbnail
5. Create: Call createPost mutation with assets.images
6. Verify: Query post by ID → Check status/dueAt
7. Monitor: Listen for publishing errors/handling
```

## 10. Critical Implementation Notes

### MUST HAVE

- Public URL for images (Buffer doesn't host)
- Alt text for accessibility (required field)
- Channel ID (not channel name)
- Organization ID for channel queries
- Error handling for limit errors

### GOTCHAS

1. **No image upload endpoint** - Pass URLs directly
2. **Free plan = 10 scheduled posts per channel** - Not 10 total
3. **No official Node.js SDK** - Use graphql-request
4. **API key = account-wide** - No per-org scoping
5. **Queue fills up** - Need to regularly top up

### UNRESOLVED QUESTIONS

1. **Image URL TTL** - Does Buffer cache images? When? How long before publish is safe?
2. **Webhooks** - Are webhooks available for post state changes? (Not found in docs)
3. **Exact image size limits** - Found "varies by network" but no specific MB/pixel limits
4. **Rate limits** - No documented rate limits for API calls
5. **Video handling** - docs show video assets but mention "not supported via public API"

## 11. Quick Start Template

```typescript
import { GraphQLClient } from "graphql-request";

const client = new GraphQLClient("https://api.buffer.com", {
  headers: { Authorization: `Bearer ${process.env.BUFFER_API_KEY}` },
});

// 1. Get Facebook channel
const CHANNELS = `
  query($orgId: ID!) {
    channels(input: { organizationId: $orgId }) {
      id
      service
      name
    }
  }
`;

// 2. Create image post
const CREATE_POST = `
  mutation($input: CreatePostInput!) {
    createPost(input: $input) {
      ... on PostActionSuccess {
        post { id dueAt status }
      }
      ... on MutationError {
        message
      }
    }
  }
`;

async function postToFacebook(orgId: string, channelId: string, imageUrl: string) {
  return await client.request(CREATE_POST, {
    input: {
      channelId,
      text: "New product announcement!",
      schedulingType: "automatic",
      mode: "addToQueue",
      assets: {
        images: [
          {
            url: imageUrl,
            thumbnailUrl: imageUrl, // Can be same URL
            metadata: { altText: "Product photo" },
          },
        ],
      },
    },
  });
}
```

## Sources

- **Authentication:** https://developers.buffer.com/guides/authentication.html
- **Quick Start:** https://developers.buffer.com/guides/getting-started.html
- **Your First Post:** https://developers.buffer.com/guides/your-first-post.html
- **API Reference:** https://developers.buffer.com/reference.html
- **Examples:** https://developers.buffer.com/examples/
- **Media Support:** https://support.buffer.com/article/615-attaching-images-videos-and-other-media-to-your-posts
- **Pricing/Limits:** https://buffer.com/pricing
- **Community SDK:** https://github.com/matthistuff/buffer-node

## Status: DONE

**Summary:** Buffer's GraphQL API is well-documented and production-ready. Key constraint: Must host images publicly before posting (no upload endpoint). No official Node.js SDK, but graphql-request provides clean integration. Free plan limits (3 channels × 10 scheduled posts) may impact bulk scheduling workflows.

**Next steps for integration:**

1. Test image URL hosting strategy
2. Implement queue capacity checking
3. Add error handling for limit errors
4. Test scheduling modes for your use case
