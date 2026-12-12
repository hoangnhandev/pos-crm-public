# Buffer GraphQL — ACTUAL schema (introspected 2026-06-27, spike GATE PASS)

**Status:** COMPLETE · **Verified:** spike `6a3ff79d08ab52e3fdf83b32` (scheduled, FB "Panda B Sport")

> Sửa sai report cũ `researcher-260627-2135-buffer-graphql-api-research.md` (đoán `assets.images[]`, `ID!` — SAI). Dùng file này cho Phase 03.

## Endpoint + Auth (verified)

- `POST https://api.buffer.com` · `Authorization: Bearer <PAT>` · `Content-Type: application/json`
- Rate-limit header: `3000-in-30days` (≈100/ngày — dư cho single-admin CRM).

## Channel discovery

```graphql
query {
  account {
    organizations {
      id
      name
    }
  }
}
query ($orgId: OrganizationId!) {
  # ← OrganizationId! KHÔNG phải ID!
  channels(input: { organizationId: $orgId }) {
    id
    name
    service
  }
}
```

Filter `service === "facebook"`. Account này: org `6a3fec7197647411a6ade446` → FB channel `6a3ff6365ab6d2f1067b7715` ("Panda B Sport").

## CreatePostInput (full, introspected)

```
channelId: ChannelId!        schedulingType: SchedulingType!    mode: ShareMode!
assets: [AssetInput!]!       text: String                       dueAt: DateTime
metadata: PostInputMetaData  tagIds:[TagId!]  source:String  aiAssisted:Boolean  saveToDraft:Boolean
ideaId/draftId optional
```

**Assets là LIST of OneOf AssetInput** — KHÔNG phải `assets.images`:

```ts
assets: [{ image: { url, thumbnailUrl?, metadata: { altText } } }]
// AssetInput OneOf: image | video | document | link
```

## metadata (BẮT BUỘC cho Facebook)

`PostInputMetaData` = OneOf theo kênh. FB cần `{ facebook: { type: "post" } }`.

```ts
metadata: {
  facebook: {
    type: "post";
  }
} // type: PostTypeFacebook = post | story | reel
// FacebookPostMetadataInput: type!, annotations?, linkAttachment?, firstComment?
```

Thiếu → lỗi `Invalid post: Facebook posts require a type (post, story, or reel)`.

## Enums (verified)

- `ShareMode`: addToQueue | shareNow | shareNext | customScheduled
- `SchedulingType`: automatic | notification
- `PostTypeFacebook`: post | story | reel

## Mutation (pass spike)

```graphql
mutation ($input: CreatePostInput!) {
  createPost(input: $input) {
    ... on PostActionSuccess {
      post {
        id
        dueAt
        status
      }
    }
    ... on MutationError {
      message
    }
    ... on LimitReachedError {
      message
    }
  }
}
```

- `mode: shareNow` → đăng ngay (status sẽ là `posted`/`sent`). `mode: customScheduled` + `dueAt` ISO-UTC → `status: scheduled`.
- dueAt lưu **UTC**, Buffer hiển thị theo timezone org.

## Input hoàn chỉnh mẫu (Phase 03 reference)

```ts
{
  channelId, text, schedulingType: "automatic", mode,            // shareNow | customScheduled
  assets: [{ image: { url, thumbnailUrl: url, metadata: { altText } } }],
  metadata: { facebook: { type: "post" } },
  ...(mode === "customScheduled" ? { dueAt } : {}),
}
```

## Unresolved

- TTL cache ảnh Buffer (khi nào Buffer fetch lại)? — spike URL vẫn còn trên R2 nên an toàn.
- Free plan 10 scheduled/channel — xoá post test thủ công.
