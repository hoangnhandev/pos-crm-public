export function formatVND(value: number): string {
  const formatted = new Intl.NumberFormat("vi-VN").format(Math.round(value || 0));
  return `${formatted}\u00A0₫`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value || 0);
}

export function formatDate(d: Date | string): string {
  return formatDateVi(d);
}

// Format theo Asia/Ho_Chi_Minh (UTC+7, không DST) — đúng ngày VN bất kể tz server (#25).
export function formatDateVi(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

// Format YYYY-MM-DD theo Asia/Ho_Chi_Minh (UTC+7, không DST) cho dayKey và date input
export function formatDateIsoVi(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function formatDateTimeVi(d: Date | string): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/**
 * Định dạng số điện thoại Việt Nam cho hiển thị (display-only grouping).
 * - 10 chữ số bắt đầu bằng 0 -> 0000 000 000
 * - 11 chữ số bắt đầu bằng 0 -> 0000 000 0000 (legacy)
 * - Đã có khoảng trắng hoặc định dạng khác -> giữ nguyên bản đã trim.
 */
export function formatPhoneVi(raw: string): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (trimmed.includes(" ")) return trimmed;

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 10)}`;
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7, 11)}`;
  }
  return trimmed;
}

/**
 * Đọc số tiền nguyên VNĐ thành chữ tiếng Việt (Bằng chữ).
 * Chữ cái đầu viết hoa, kết thúc bằng "đồng".
 * Sử dụng "linh" cho hàng chục = 0 khi có hàng trăm.
 * Quy chuẩn: 15 -> Mười lăm, 21 -> Hai mươi mốt, 105 -> Một trăm linh năm.
 */
export function formatVndInWords(n: number): string {
  const rounded = Math.round(n || 0);
  if (rounded === 0) return "Không đồng";
  if (rounded < 0) {
    const positiveWords = formatVndInWords(Math.abs(rounded));
    return `Âm ${positiveWords.charAt(0).toLowerCase()}${positiveWords.slice(1)}`;
  }

  const digits = ["không", "một", "hai", "ba", "bốn", "năm", "sáu", "bảy", "tám", "chín"];
  const units = ["", "nghìn", "triệu", "tỷ", "nghìn tỷ", "triệu tỷ"];

  function readGroup(g: number, hasHigher: boolean): string {
    const h = Math.floor(g / 100);
    const t = Math.floor((g % 100) / 10);
    const u = g % 10;

    const res: string[] = [];
    if (h > 0 || hasHigher) {
      res.push(`${digits[h]} trăm`);
    }

    if (t > 1) {
      res.push(`${digits[t]} mươi`);
      if (u === 1) {
        res.push("mốt");
      } else if (u === 5) {
        res.push("lăm");
      } else if (u > 0) {
        res.push(digits[u]);
      }
    } else if (t === 1) {
      res.push("mười");
      if (u === 1) {
        res.push("một");
      } else if (u === 5) {
        res.push("lăm");
      } else if (u > 0) {
        res.push(digits[u]);
      }
    } else {
      // t === 0
      if (u > 0) {
        if (h > 0 || hasHigher) {
          res.push("linh");
        }
        res.push(digits[u]);
      }
    }

    return res.join(" ");
  }

  const groups: number[] = [];
  let temp = rounded;
  while (temp > 0) {
    groups.push(temp % 1000);
    temp = Math.floor(temp / 1000);
  }

  const words: string[] = [];
  let hasHigher = false;
  for (let i = groups.length - 1; i >= 0; i--) {
    const g = groups[i];
    if (g > 0) {
      const gWords = readGroup(g, hasHigher);
      words.push(gWords);
      if (units[i]) {
        words.push(units[i]);
      }
      hasHigher = true;
    }
  }

  const fullStr = words.join(" ").trim();
  return `${fullStr.charAt(0).toUpperCase()}${fullStr.slice(1)} đồng`;
}
