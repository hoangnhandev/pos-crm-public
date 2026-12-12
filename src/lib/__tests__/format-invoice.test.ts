import { describe, it, expect } from "bun:test";
import { formatPhoneVi, formatVndInWords } from "@/lib/format";

describe("formatPhoneVi", () => {
  it("formats 10-digit phone starting with 0 into 0000 000 000", () => {
    expect(formatPhoneVi("0918442710")).toBe("0918 442 710");
    expect(formatPhoneVi("0903812456")).toBe("0903 812 456");
  });

  it("formats 11-digit phone starting with 0 into 0000 000 0000", () => {
    expect(formatPhoneVi("01234567890")).toBe("0123 456 7890");
  });

  it("preserves already grouped phones or non-standard inputs", () => {
    expect(formatPhoneVi("0867 184 631")).toBe("0867 184 631");
    expect(formatPhoneVi("12345")).toBe("12345");
    expect(formatPhoneVi("")).toBe("");
  });
});

describe("formatVndInWords", () => {
  it("matches required test cases from IMPLEMENTATION-BRIEF.md", () => {
    expect(formatVndInWords(0)).toBe("Không đồng");
    expect(formatVndInWords(15)).toBe("Mười lăm đồng");
    expect(formatVndInWords(21)).toBe("Hai mươi mốt đồng");
    expect(formatVndInWords(105)).toBe("Một trăm linh năm đồng");
    expect(formatVndInWords(1704240)).toBe(
      "Một triệu bảy trăm linh bốn nghìn hai trăm bốn mươi đồng",
    );
    expect(formatVndInWords(4435560)).toBe(
      "Bốn triệu bốn trăm ba mươi lăm nghìn năm trăm sáu mươi đồng",
    );
  });

  it("handles round hundreds and thousands", () => {
    expect(formatVndInWords(1000)).toBe("Một nghìn đồng");
    expect(formatVndInWords(1000000)).toBe("Một triệu đồng");
  });
});
