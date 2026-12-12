// /health — public monitoring endpoint (DB ping + uptime). Phase 01 F6.
// Bỏ qua auth guard (root beforeLoad skip /health). Render JSON thô.
import { createFileRoute } from "@tanstack/react-router";
import { healthCheck } from "@/lib/health.functions";

export const Route = createFileRoute("/health")({
  head: () => ({ meta: [{ name: "robots", content: "noindex" }] }),
  loader: async () => healthCheck(),
  component: HealthPage,
});

function HealthPage() {
  const data = Route.useLoaderData();
  return <pre>{JSON.stringify(data)}</pre>;
}
