// Report service — P&L pure + Asia/Ho_Chi_Minh date ranges (UTC+7, no DST) + DTO adapter. Phase 04.
import type { Transaction } from "@prisma/client";
import type { DebtAgingBucketKey, PnLResult, TransactionDTO } from "@/lib/types";
import { formatDateVi } from "@/lib/format";

const HCM_OFFSET_MS = 7 * 60 * 60 * 1000;

// P&L pure (DRY). revenue = net sales (sau giảm giá, chưa VAT). margin = gross/revenue (%).
export function computePnL(revenue: number, cogs: number, expenses: number): PnLResult {
  const grossProfit = revenue - cogs;
  const netProfit = grossProfit - expenses;
  const margin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
  return { revenue, cogs, grossProfit, expenses, netProfit, margin };
}

// HCM wall-clock (UTC+7) cho 1 instant — để lấy Y/M/D VN.
export function hcmWall(d: Date): Date {
  return new Date(d.getTime() + HCM_OFFSET_MS);
}

// Đầu ngày HCM "hôm nay" 00:00 → UTC instant.
export function hcmTodayStartUtc(): Date {
  const w = hcmWall(new Date());
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()) - HCM_OFFSET_MS);
}

// Đầu tháng HCM hiện tại → UTC.
export function hcmMonthStartUtc(): Date {
  const w = hcmWall(new Date());
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), 1) - HCM_OFFSET_MS);
}

// Đầu ngày HCM `days` ngày trước → UTC.
export function hcmDaysAgoStartUtc(days: number): Date {
  return new Date(hcmTodayStartUtc().getTime() - days * 24 * 60 * 60 * 1000);
}

// Parse ISO range → UTC instants [start, end). Date-only (yyyy-mm-dd) coi là đầu ngày HCM.
export function parseRangeUtc(start: string, end: string): { start: Date; end: Date } {
  const toUtc = (s: string, endOfDay: boolean): Date => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    if (m) {
      const base = Date.UTC(+m[1], +m[2] - 1, +m[3]) - HCM_OFFSET_MS;
      return new Date(endOfDay ? base + 24 * 60 * 60 * 1000 : base);
    }
    const dt = new Date(s);
    if (Number.isNaN(dt.getTime())) throw new Error("Khoảng ngày không hợp lệ");
    return dt;
  };
  return { start: toUtc(start, false), end: toUtc(end, true) };
}

// Key ngày HCM (dd/mm/yyyy) cho bucketing chart.
export function hcmDayKey(d: Date): string {
  return formatDateVi(d);
}

// Lấy đầu ngày HCM (00:00 UTC+7) dưới dạng UTC instant
export function toHcmDayStartUtc(d: Date): Date {
  const w = hcmWall(d);
  return new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), w.getUTCDate()) - HCM_OFFSET_MS);
}

// Tính ageDays = calendar days giữa phần ngày HCM của orderDate và asOf
export function calculateAgeDays(orderDate: Date, asOf: Date = hcmTodayStartUtc()): number {
  const orderStart = toHcmDayStartUtc(orderDate);
  const asOfStart = toHcmDayStartUtc(asOf);
  const diffMs = asOfStart.getTime() - orderStart.getTime();
  return Math.max(0, Math.round(diffMs / (24 * 60 * 60 * 1000)));
}

// Phân bucket tuổi nợ
export function getAgingBucket(ageDays: number): DebtAgingBucketKey {
  if (ageDays <= 30) return "0-30";
  if (ageDays <= 60) return "31-60";
  if (ageDays <= 90) return "61-90";
  return ">90";
}

// Quá hạn mốc 30 ngày
export function isOverdue(ageDays: number): boolean {
  return ageDays > 30;
}

// Tính khoảng thời gian kỳ trước (Asia/Ho_Chi_Minh)
export function getPreviousRange(
  startStr: string,
  endStr: string,
  preset?: "today" | "week" | "month" | "custom",
): { start: string; end: string } {
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const toYmd = (y: number, m: number, d: number) => `${y}-${pad2(m + 1)}-${pad2(d)}`;

  const sMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(startStr);
  const eMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(endStr);
  if (!sMatch || !eMatch) {
    throw new Error("Invalid date format, expected YYYY-MM-DD");
  }

  const sY = +sMatch[1];
  const sM = +sMatch[2] - 1;
  const sD = +sMatch[3];

  const eY = +eMatch[1];
  const eM = +eMatch[2] - 1;
  const eD = +eMatch[3];

  if (preset === "month" || (sD === 1 && sY === eY && sM === eM)) {
    // Tháng này vs Cùng kỳ tháng trước (ngày 1 -> cùng ngày eD tháng trước, capped by số ngày của tháng trước)
    let prevY = sY;
    let prevM = sM - 1;
    if (prevM < 0) {
      prevM = 11;
      prevY -= 1;
    }
    // Days in prevM
    const daysInPrevMonth = new Date(Date.UTC(prevY, prevM + 1, 0)).getUTCDate();
    const prevEndDay = Math.min(eD, daysInPrevMonth);
    return {
      start: toYmd(prevY, prevM, 1),
      end: toYmd(prevY, prevM, prevEndDay),
    };
  }

  // Hôm nay / tuần này / tùy chọn: khoảng có độ dài tương đương liền trước
  const sUtc = Date.UTC(sY, sM, sD);
  const eUtc = Date.UTC(eY, eM, eD);
  const durationDays = Math.round((eUtc - sUtc) / (24 * 60 * 60 * 1000)) + 1; // inclusive number of days

  const prevEUtc = sUtc - 24 * 60 * 60 * 1000;
  const prevSUtc = prevEUtc - (durationDays - 1) * 24 * 60 * 60 * 1000;

  const prevS = new Date(prevSUtc);
  const prevE = new Date(prevEUtc);

  return {
    start: toYmd(prevS.getUTCFullYear(), prevS.getUTCMonth(), prevS.getUTCDate()),
    end: toYmd(prevE.getUTCFullYear(), prevE.getUTCMonth(), prevE.getUTCDate()),
  };
}

export function toTransactionDTO(row: Transaction): TransactionDTO {
  return {
    id: row.id,
    type: row.type,
    category: row.category,
    amount: row.amount,
    refType: row.refType,
    refId: row.refId,
    note: row.note,
    date: row.date.toISOString(),
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
  };
}
