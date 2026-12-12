// Postgres advisory lock per job — chặn double-fire (tick) + cross-schedule pick race.
// pg_try_advisory_xact_lock: lock tự release khi txn commit/rollback (xact-scoped).
// Binding: researcher-260628-cron-timing-telegram §2 (multi-instance safe via PG).
import crypto from "node:crypto";
import { type Prisma } from "@prisma/client";
import { prisma } from "./db.server";

// Stable int64 key from job name (advisory lock key space = bigint).
export function hashJobKey(jobName: string): bigint {
  const buf = crypto.createHash("sha1").update(jobName).digest();
  return buf.readBigInt64BE(0);
}

// Acquire advisory lock cho job, run fn TRONG cùng txn (cùng connection → lock serialize fn).
// Return null nếu lock không lấy được (job khác đang chạy) — KHÔNG throw (caller return 200 skip).
// fn nhận tx để mọi DB op dùng chung connection với lock (xact-scoped: release khi commit).
export async function withAdvisoryLock<T>(
  jobName: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T | null> {
  const key = hashJobKey(jobName);
  return await prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ locked: boolean }>>`
      SELECT pg_try_advisory_xact_lock(${key}) AS locked
    `;
    if (!rows[0]?.locked) return null;
    return await fn(tx);
  });
}
