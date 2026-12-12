import { describe, expect, it } from "bun:test";
import {
  calculateAgeDays,
  getAgingBucket,
  isOverdue,
  getPreviousRange,
} from "@/server/report-service.server";

describe("Aging calculation and buckets", () => {
  // Mock asOf = 2026-11-23 00:00:00 GMT+7 -> 2026-11-22 17:00:00 UTC
  const asOf = new Date(Date.UTC(2026, 10, 22, 17, 0, 0));

  it("calculates ageDays = 0 for same calendar day in HCM", () => {
    // 2026-11-23 10:00:00 HCM -> 03:00:00 UTC
    const sameDay = new Date(Date.UTC(2026, 10, 23, 3, 0, 0));
    expect(calculateAgeDays(sameDay, asOf)).toBe(0);
    expect(getAgingBucket(0)).toBe("0-30");
    expect(isOverdue(0)).toBe(false);
  });

  it("calculates exact bucket boundaries: 0, 30, 31, 60, 61, 90, 91", () => {
    // 30 days ago: 2026-10-24
    const d30 = new Date(Date.UTC(2026, 9, 23, 17, 0, 0));
    const age30 = calculateAgeDays(d30, asOf);
    expect(age30).toBe(30);
    expect(getAgingBucket(30)).toBe("0-30");
    expect(isOverdue(30)).toBe(false);

    // 31 days ago: 2026-10-23
    const d31 = new Date(Date.UTC(2026, 9, 22, 17, 0, 0));
    const age31 = calculateAgeDays(d31, asOf);
    expect(age31).toBe(31);
    expect(getAgingBucket(31)).toBe("31-60");
    expect(isOverdue(31)).toBe(true);

    // 60 days
    expect(getAgingBucket(60)).toBe("31-60");
    expect(isOverdue(60)).toBe(true);

    // 61 days
    expect(getAgingBucket(61)).toBe("61-90");
    expect(isOverdue(61)).toBe(true);

    // 90 days
    expect(getAgingBucket(90)).toBe("61-90");
    expect(isOverdue(90)).toBe(true);

    // 91 days
    expect(getAgingBucket(91)).toBe(">90");
    expect(isOverdue(91)).toBe(true);
  });

  it("crosses month boundary: 31/10 → 23/11 HCM = 23 ngày, bucket 0-30", () => {
    // 2026-10-31 10:00 HCM -> 03:00 UTC
    const d = new Date(Date.UTC(2026, 9, 31, 3, 0, 0));
    const age = calculateAgeDays(d, asOf);
    expect(age).toBe(23);
    expect(getAgingBucket(age)).toBe("0-30");
    expect(isOverdue(age)).toBe(false);
  });

  it("handles future dates safely by clamping to 0", () => {
    const future = new Date(Date.UTC(2026, 11, 1, 0, 0, 0));
    expect(calculateAgeDays(future, asOf)).toBe(0);
  });
});

describe("getPreviousRange", () => {
  it("computes previous month range for 'month' preset (Tháng này 01/11 to 23/11 -> 01/10 to 23/10)", () => {
    const res = getPreviousRange("2026-11-01", "2026-11-23", "month");
    expect(res).toEqual({
      start: "2026-10-01",
      end: "2026-10-23",
    });
  });

  it("caps previous month end if previous month has fewer days", () => {
    // 2026-03-31 -> Feb 2026 has 28 days
    const res = getPreviousRange("2026-03-01", "2026-03-31", "month");
    expect(res).toEqual({
      start: "2026-02-01",
      end: "2026-02-28",
    });
  });

  it("computes previous day for 'today' (2026-11-23 -> 2026-11-22)", () => {
    const res = getPreviousRange("2026-11-23", "2026-11-23", "today");
    expect(res).toEqual({
      start: "2026-11-22",
      end: "2026-11-22",
    });
  });

  it("computes previous 7 days for 'week' (7 days)", () => {
    // 2026-11-17 to 2026-11-23 (7 days) -> previous 7 days is 2026-11-10 to 2026-11-16
    const res = getPreviousRange("2026-11-17", "2026-11-23", "week");
    expect(res).toEqual({
      start: "2026-11-10",
      end: "2026-11-16",
    });
  });
});
