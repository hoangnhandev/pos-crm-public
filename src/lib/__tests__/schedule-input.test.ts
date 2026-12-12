// Unit: scheduleInputSchema zod — reject invalid (times/days/prompt).
import { describe, it, expect } from "bun:test";
import { scheduleInputSchema } from "@/lib/types";

const valid = {
  channelId: "ch1",
  prompt: "Prompt quảng cáo đủ dài",
  frequency: "DAILY" as const,
  daysOfWeek: [] as number[],
  times: ["09:00"],
};

describe("scheduleInputSchema", () => {
  it("accepts valid DAILY", () => {
    expect(() => scheduleInputSchema.parse(valid)).not.toThrow();
  });

  it("accepts valid WEEKLY with days", () => {
    expect(() =>
      scheduleInputSchema.parse({ ...valid, frequency: "WEEKLY", daysOfWeek: [1, 3] }),
    ).not.toThrow();
  });

  it("rejects empty times", () => {
    expect(() => scheduleInputSchema.parse({ ...valid, times: [] })).toThrow();
  });

  it("rejects invalid time format 25:99", () => {
    expect(() => scheduleInputSchema.parse({ ...valid, times: ["25:99"] })).toThrow();
  });

  it("rejects WEEKLY with no days", () => {
    expect(() =>
      scheduleInputSchema.parse({ ...valid, frequency: "WEEKLY", daysOfWeek: [] }),
    ).toThrow();
  });

  it("rejects prompt < 10 chars", () => {
    expect(() => scheduleInputSchema.parse({ ...valid, prompt: "ngắn" })).toThrow();
  });

  it("rejects > 4 times", () => {
    expect(() =>
      scheduleInputSchema.parse({ ...valid, times: ["01:00", "02:00", "03:00", "04:00", "05:00"] }),
    ).toThrow();
  });
});
