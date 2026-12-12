// Buffer GraphQL — publish Facebook Page. Server-only. Phase 06 marketing.
// Schema THẬT (introspected): plans/reports/researcher-260627-2250-buffer-graphql-schema-actual.md
// KHÔNG dùng assets.images (sai) — dùng assets:[{image:{...}}] + metadata.facebook.type.
import { GraphQLClient } from "graphql-request";

// Tạo client lazy (đọc key lúc gọi) + lỗi rõ nếu thiếu → tránh "Bearer undefined" → 401 mập mờ
// khi server khởi động TRƯỚC khi .env có key (Vite không reload .env runtime → phải restart server).
function bufferClient(): GraphQLClient {
  const key = process.env.BUFFER_API_KEY;
  if (!key) {
    throw new Error("BUFFER_API_KEY chưa cấu hình — thêm vào .env rồi khởi động lại server.");
  }
  return new GraphQLClient("https://api.buffer.com", {
    headers: { Authorization: `Bearer ${key}` },
  });
}

export type BufferChannel = { id: string; name: string; service: string };

// List Facebook channels (qua organizations → channels, filter service==='facebook').
export async function getChannels(): Promise<BufferChannel[]> {
  const orgRes = (await bufferClient().request(`query { account { organizations { id } } }`)) as {
    account?: { organizations?: { id: string }[] };
  };
  const orgs = orgRes.account?.organizations ?? [];
  const results = await Promise.all(
    orgs.map((org) =>
      bufferClient().request<{ channels?: BufferChannel[] }>(
        `query($orgId: OrganizationId!) { channels(input: { organizationId: $orgId }) { id name service } }`,
        { orgId: org.id },
      ),
    ),
  );
  return results.flatMap((r) => r.channels ?? []).filter((c) => c.service === "facebook");
}

type CreatePostArgs = {
  channelId: string;
  text: string;
  imageUrl: string;
  altText: string;
  mode: "shareNow" | "customScheduled";
  dueAt?: string; // ISO UTC, bắt buộc khi mode=customScheduled
};

// Tạo post (shareNow = đăng ngay | customScheduled = lên lịch dueAt). Throw nếu Buffer reject.
export async function createPost(
  args: CreatePostArgs,
): Promise<{ postId: string; dueAt?: string }> {
  const input: Record<string, unknown> = {
    channelId: args.channelId,
    text: args.text,
    schedulingType: "automatic",
    mode: args.mode,
    assets: [
      {
        image: {
          url: args.imageUrl,
          metadata: { altText: args.altText },
        },
      },
    ],
    metadata: { facebook: { type: "post" } },
  };
  if (args.mode === "customScheduled" && args.dueAt) input.dueAt = args.dueAt;

  const query = /* GraphQL */ `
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
  `;
  const res = (await bufferClient().request(query, { input })) as {
    createPost?: { post?: { id: string; dueAt?: string | null }; message?: string };
  };
  const payload = res.createPost;
  if (payload?.post) return { postId: payload.post.id, dueAt: payload.post.dueAt ?? undefined };
  throw new Error(payload?.message ?? "Buffer từ chối post (không rõ lý do).");
}
