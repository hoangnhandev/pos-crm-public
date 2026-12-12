// Cron trigger cho auto-post — chạy qua Dokku app.json cron (*/5 * * * *).
// POST /api/cron/auto-post với X-Cron-Token (app env). exit 0=OK, 1=fail.
// Dùng script file (KHÔNG inline node -e) để tránh quoting hell trong Dokku bashenv eval.
try {
  const res = await fetch("https://manage.noelfoods.store/api/cron/auto-post", {
    method: "POST",
    headers: { "X-Cron-Token": process.env.CRON_TOKEN ?? "" },
  });
  if (!res.ok) {
    console.error(`auto-post cron: HTTP ${res.status}`);
    process.exit(1);
  }
  process.exit(0);
} catch (e) {
  console.error("auto-post cron:", e instanceof Error ? e.message : String(e));
  process.exit(1);
}
