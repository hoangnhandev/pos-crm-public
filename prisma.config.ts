// Prisma 7 config — datasource URL chuyển từ schema sang đây (migrate).
// Runtime dùng driver adapter trong src/server/db.ts.
// DATABASE_URL đọc từ process env (local: export; Dokku: env var).
import { defineConfig, env } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: env("DATABASE_URL"),
  },
});
