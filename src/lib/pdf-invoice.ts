// PDF hóa đơn — pdfmake, A5, Be Vietnam Pro embedded, thiết kế Hoàng Nhân POS chuẩn DESIGN.md.
// Lazy dynamic import từ route (bundle pdfmake + vfs chỉ load khi cần PDF).
import type { InvoiceDTO, OrderDTO } from "@/lib/types";
import { computeOrderTotals } from "@/lib/order-totals";
import { formatVND, formatDate, formatPhoneVi, formatVndInWords } from "@/lib/format";
import { STORE_INFO } from "@/lib/store-info";
import { beVietnamProVfs } from "@/lib/pdf-fonts/vfs";

type PdfDoc = {
  download: (filename?: string) => void;
  print: () => void;
  getBuffer: () => Promise<Buffer | Uint8Array>;
};

type PdfMake = {
  virtualfs: { storage: Record<string, string> };
  addVirtualFileSystem: (vfs: Record<string, string>) => void;
  fonts?: Record<string, Record<string, string>>;
  createPdf: (doc: unknown, options?: unknown) => PdfDoc;
};

let cached: PdfMake | null = null;

// Lazy init pdfmake + Be Vietnam Pro VFS. Cache sau lần đầu tải.
async function getPdfMake(): Promise<PdfMake> {
  if (cached) return cached;
  const mod = await import("pdfmake/build/pdfmake");
  const pdfMake = (mod.default ?? mod) as unknown as PdfMake;

  if (typeof pdfMake.addVirtualFileSystem === "function") {
    pdfMake.addVirtualFileSystem(beVietnamProVfs);
  } else if (pdfMake.virtualfs) {
    pdfMake.virtualfs.storage = {
      ...(pdfMake.virtualfs.storage || {}),
      ...beVietnamProVfs,
    };
  }

  pdfMake.fonts = {
    BeVietnamPro: {
      normal: "BeVietnamPro-Regular.ttf",
      bold: "BeVietnamPro-Bold.ttf",
      italics: "BeVietnamPro-Regular.ttf",
      bolditalics: "BeVietnamPro-Bold.ttf",
    },
  };

  cached = pdfMake;
  return pdfMake;
}

// Logo HoangNhan monogram SVG string
const LOGO_MARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="64" height="64" fill="none">' +
  '<rect x="0.00" y="0.00" width="100.00" height="100.00" rx="22.00" ry="22.00" fill="#0C2440"/>' +
  '<polygon points="17.30,18.40 28.10,18.40 28.10,49.10 42.40,35.50 48.90,42.60 28.10,62.40 28.10,80.90 17.30,80.90" fill="#FFFFFF"/>' +
  '<polygon points="81.60,26.20 81.60,80.85 70.90,80.85 46.20,55.00 53.20,46.50 70.90,63.40 70.90,30.50" fill="#33868E"/>' +
  "</svg>";

// Palette tokens
const COLORS = {
  ink: "#12201C",
  ink2: "#2B3833",
  muted: "#55625D",
  primary: "#0C2440",
  line: "#E2E0D8",
  lineStrong: "#CFCCC2",
  paper: "#FFFFFF",
};

export function buildDoc(order: OrderDTO, invoice?: InvoiceDTO | null): unknown {
  const isCredit = invoice ? invoice.parentInvoiceId !== null : false;
  const isVoid = invoice?.status === "VOID";

  const invoiceNumber = invoice?.code ?? order.invoiceCode ?? order.code;
  const invoiceDate = invoice?.issuedAt ? formatDate(invoice.issuedAt) : formatDate(order.date);

  const totals = computeOrderTotals({
    items: order.items.map((i) => ({ qty: i.qty, price: i.price })),
    discount: order.discount,
    vatPct: order.vatPct,
  });

  // Table items
  const tableBody: unknown[][] = [
    [
      { text: "STT", style: "th", alignment: "center" },
      { text: "Tên hàng", style: "th" },
      { text: "ĐVT", style: "th" },
      { text: "SL", style: "th", alignment: "right" },
      { text: "Đơn giá", style: "th", alignment: "right" },
      { text: "Thành tiền", style: "th", alignment: "right" },
    ],
    ...order.items.map((item, idx) => [
      { text: String(idx + 1), style: "td", alignment: "center" },
      { text: item.name, style: "tdName" },
      { text: item.unit, style: "td" },
      { text: String(item.qty), style: "td", alignment: "right" },
      { text: formatVND(item.price), style: "td", alignment: "right" },
      { text: formatVND(item.qty * item.price), style: "td", alignment: "right" },
    ]),
  ];

  // Party info
  const customerStack: unknown[] = [
    { text: "Khách hàng", style: "partyLabel" },
    { text: invoice?.customerName ?? order.customerName, style: "partyName" },
  ];
  const phone = (invoice?.customerPhone || order.customerPhone || "").trim();
  if (phone) {
    customerStack.push({ text: `SĐT ${formatPhoneVi(phone)}`, style: "partyLine" });
  }
  const address = (invoice?.customerAddress || order.deliveryAddress || "").trim();
  if (address) {
    customerStack.push({ text: address, style: "partyLine" });
  }

  // Payment info
  const isDebt = order.payment === "DEBT";
  const payStatusText = isDebt ? "Còn công nợ" : "Đã thanh toán";
  const payMethodText = order.paymentMethod === "CASH" ? "Tiền mặt" : "Chuyển khoản";

  const payStack: unknown[] = [
    { text: "Thanh toán", style: "partyLabel", alignment: "right" },
    {
      // Spacer + auto-width table so the badge sits flush right (pdfmake
      // ignores alignment:"right" on a shrink-wrapped table in a fixed column).
      columns: [
        { width: "*", text: "" },
        {
          width: "auto",
          table: {
            widths: ["auto"],
            body: [[{ text: payStatusText, style: "payStatusBadge", noWrap: true }]],
          },
          layout: {
            hLineWidth: () => 0.85,
            vLineWidth: () => 0.85,
            hLineColor: () => COLORS.ink,
            vLineColor: () => COLORS.ink,
            paddingLeft: () => 5,
            paddingRight: () => 5,
            paddingTop: () => 2,
            paddingBottom: () => 2,
          },
        },
      ],
      margin: [0, 1, 0, 0],
    },
    { text: payMethodText, style: "payMethod", alignment: "right" },
  ];

  if (isDebt) {
    payStack.push({
      text: formatVND(totals.total),
      style: "payMethod",
      alignment: "right",
    });
  }

  // Content stack
  const content: unknown[] = [
    // Header page 1
    {
      columns: [
        {
          width: "*",
          // columnGap: pdfmake ignores margin on SVG column items, so the
          // previous 8pt right margin collapsed and jammed the name into the mark.
          // 11pt ≈ 3.9mm, close to the design's 3.2mm flex gap (~9.7pt).
          columnGap: 11,
          columns: [
            { width: 30, svg: LOGO_MARK_SVG, height: 30 },
            {
              width: "*",
              // 0.6pt ≈ design padding-top 0.2mm; keep the block top-aligned
              // to the mark like after.png (flex-start), not vertically centered.
              margin: [0, 0.6, 0, 0],
              stack: [
                { text: "Hoàng Nhân POS", style: "brandName" },
                { text: STORE_INFO.subtitle, style: "brandSub", margin: [0, 2, 0, 0] },
                {
                  text: [
                    `${STORE_INFO.address}\n`,
                    { text: "Hotline ", style: "brandSub" },
                    { text: STORE_INFO.hotline, style: "brandContact" },
                  ],
                  style: "brandContact",
                  margin: [0, 3, 0, 0],
                },
              ],
            },
          ],
        },
        {
          width: "auto",
          stack: [
            { text: isCredit ? "Hóa đơn điều chỉnh giảm" : "Hóa đơn bán hàng", style: "docKicker" },
            { text: invoiceNumber, style: "docNumber", margin: [0, 2, 0, 0] },
            {
              text: `${invoiceDate}\nĐơn ${order.code}`,
              style: "docDate",
              margin: [0, 3, 0, 0],
            },
          ],
        },
      ],
    },
    // Primary divider line under header (0.5 mm = ~1.42 pt)
    {
      canvas: [
        {
          type: "line",
          x1: 0,
          y1: 10,
          x2: 351, // 419.53 - 68.04 ≈ 351.5 pt printable width
          y2: 10,
          lineWidth: 1.4,
          lineColor: COLORS.primary,
        },
      ],
      margin: [0, 0, 0, 12],
    },
    // Parties
    {
      columns: [
        { width: "*", stack: customerStack },
        { width: 120, stack: payStack },
      ],
      margin: [0, 0, 0, 10],
    },
  ];

  // Optional Note
  if (order.note && order.note.trim()) {
    content.push({
      text: [{ text: "Ghi chú: ", bold: true, color: COLORS.ink }, { text: order.note.trim() }],
      style: "noteText",
      margin: [0, 0, 0, 8],
    });
  }

  // Optional WEB delivery info
  if (
    order.source === "WEB" &&
    (order.recipientName || order.recipientPhone || order.deliveryAddress)
  ) {
    const deliveryLines: unknown[] = [
      { text: "Giao hàng", style: "partyLabel" },
      {
        text: [
          order.recipientName ? `${order.recipientName} ` : "",
          order.recipientPhone ? `(${formatPhoneVi(order.recipientPhone)})` : "",
        ]
          .join("")
          .trim(),
        style: "partyLine",
      },
    ];
    if (order.deliveryAddress) {
      deliveryLines.push({ text: order.deliveryAddress, style: "partyLine" });
    }
    content.push({
      stack: deliveryLines,
      margin: [0, 0, 0, 8],
    });
  }

  // Items Table
  content.push({
    table: {
      headerRows: 1,
      widths: [22, "*", 36, 26, 68, 68],
      body: tableBody,
    },
    layout: {
      hLineWidth: (i: number, node: { table: { body: unknown[][] } }) => {
        if (i === 0) return 0;
        if (i === 1) return 0.85; // under thead
        if (i === node.table.body.length) return 0.85; // table bottom
        return 0.4; // between body rows
      },
      vLineWidth: () => 0,
      hLineColor: (i: number, node: { table: { body: unknown[][] } }) => {
        if (i === 1) return COLORS.ink;
        if (i === node.table.body.length) return COLORS.lineStrong;
        return COLORS.line;
      },
      paddingLeft: () => 4,
      paddingRight: () => 4,
      paddingTop: () => 5,
      paddingBottom: () => 5,
    },
  });

  // Totals stack (unbreakable)
  const totalsRows: unknown[] = [
    {
      columns: [
        { text: "Tiền hàng", style: "totalLabel" },
        { text: formatVND(totals.subtotal), style: "totalVal" },
      ],
      margin: [0, 2, 0, 2],
    },
  ];

  if (totals.discount > 0) {
    totalsRows.push({
      columns: [
        { text: "Giảm giá", style: "totalLabel" },
        { text: `−${formatVND(totals.discount)}`, style: "totalVal" },
      ],
      margin: [0, 2, 0, 2],
    });
  }

  if (order.vatPct > 0 || totals.vat > 0) {
    totalsRows.push({
      columns: [
        { text: `VAT ${order.vatPct}%`, style: "totalLabel" },
        { text: formatVND(totals.vat), style: "totalVal" },
      ],
      margin: [0, 2, 0, 2],
    });
  }

  // Grand total divider + row
  totalsRows.push(
    {
      canvas: [
        {
          type: "line",
          x1: 0,
          y1: 4,
          x2: 248, // width of totals box (~88mm = ~249.4 pt)
          y2: 4,
          lineWidth: 1.4,
          lineColor: COLORS.primary,
        },
      ],
      margin: [0, 4, 0, 4],
    },
    {
      columns: [
        { text: "Tổng cộng", style: "grandTotalLabel" },
        { text: formatVND(totals.total), style: "grandTotalVal" },
      ],
      margin: [0, 2, 0, 4],
    },
    {
      text: [
        { text: "Bằng chữ: ", bold: true, color: COLORS.ink },
        { text: formatVndInWords(totals.total), color: COLORS.ink2 },
      ],
      style: "wordsText",
      margin: [0, 4, 0, 0],
    },
  );

  content.push({
    unbreakable: true,
    columns: [
      { width: "*", text: "" },
      {
        width: 248, // ~88 mm
        stack: totalsRows,
      },
    ],
    margin: [0, 8, 0, 0],
  });

  // Void reason box if VOID
  if (isVoid && (invoice?.voidedAt || invoice?.voidReason)) {
    const voidLines: unknown[] = [
      {
        text: `Hóa đơn đã hủy${invoice.voidedAt ? ` ngày ${formatDate(invoice.voidedAt)}` : ""}`,
        bold: true,
        color: COLORS.ink,
      },
    ];
    if (invoice.voidReason) {
      voidLines.push({
        text: `Lý do: ${invoice.voidReason}`,
        color: COLORS.ink2,
        margin: [0, 2, 0, 0],
      });
    }
    content.push({
      unbreakable: true,
      table: {
        widths: ["*"],
        body: [[{ stack: voidLines }]],
      },
      layout: {
        hLineWidth: () => 0.85,
        vLineWidth: () => 0.85,
        hLineColor: () => COLORS.lineStrong,
        vLineColor: () => COLORS.lineStrong,
        paddingLeft: () => 8,
        paddingRight: () => 8,
        paddingTop: () => 6,
        paddingBottom: () => 6,
      },
      margin: [0, 12, 0, 0],
    });
  }

  return {
    pageSize: "A5",
    // 12 mm margins = 34.02 pt
    pageMargins: [34, 34, 34, 34],
    defaultStyle: {
      font: "BeVietnamPro",
      fontSize: 7.5,
      color: COLORS.ink2,
    },
    header: (currentPage: number) => {
      if (currentPage === 1) return null;
      return {
        margin: [34, 18, 34, 0],
        stack: [
          {
            columns: [
              {
                width: "*",
                columnGap: 11,
                columns: [
                  { width: 20, svg: LOGO_MARK_SVG, height: 20 },
                  { text: "Hoàng Nhân POS", style: "brandName", margin: [0, 2, 0, 0] },
                ],
              },
              {
                width: "auto",
                stack: [
                  {
                    text: isCredit
                      ? "Hóa đơn điều chỉnh giảm · tiếp theo"
                      : "Hóa đơn bán hàng · tiếp theo",
                    style: "docKicker",
                  },
                  { text: invoiceNumber, style: "docNumberSmall", margin: [0, 1, 0, 0] },
                  {
                    text: `${invoiceDate} · Đơn ${order.code}`,
                    style: "docDate",
                    margin: [0, 1, 0, 0],
                  },
                ],
              },
            ],
          },
          {
            canvas: [
              {
                type: "line",
                x1: 0,
                y1: 6,
                x2: 351,
                y2: 6,
                lineWidth: 1.4,
                lineColor: COLORS.primary,
              },
            ],
            margin: [0, 0, 0, 0],
          },
        ],
      };
    },
    footer: (currentPage: number, pageCount: number) => {
      return {
        margin: [34, 0, 34, 16],
        stack: [
          {
            canvas: [
              {
                type: "line",
                x1: 0,
                y1: 0,
                x2: 351,
                y2: 0,
                lineWidth: 0.4,
                lineColor: COLORS.line,
              },
            ],
            margin: [0, 0, 0, 4],
          },
          {
            columns: [
              { text: "Cảm ơn quý khách.", style: "footerThanks" },
              {
                text: `Trang ${currentPage} / ${pageCount}`,
                style: "footerPage",
                alignment: "right",
              },
            ],
          },
        ],
      };
    },
    background: isVoid
      ? () => ({
          canvas: [
            {
              type: "rect",
              x: 0,
              y: 0,
              w: 0,
              h: 0,
            },
          ],
          // Diagonal watermark stamp
          stack: [
            {
              text: "ĐÃ HỦY",
              fontSize: 28,
              bold: true,
              color: "#12201C",
              opacity: 0.22,
              alignment: "center",
              margin: [0, 260, 0, 0],
            },
          ],
        })
      : undefined,
    content,
    styles: {
      brandName: { fontSize: 12.5, bold: true, color: COLORS.ink },
      brandSub: { fontSize: 7, color: COLORS.muted },
      brandContact: { fontSize: 7, color: COLORS.ink2 },
      docKicker: { fontSize: 7.5, color: COLORS.muted, alignment: "right" },
      docNumber: { fontSize: 13, bold: true, color: COLORS.primary, alignment: "right" },
      docNumberSmall: { fontSize: 10, bold: true, color: COLORS.primary, alignment: "right" },
      docDate: { fontSize: 7.5, color: COLORS.ink2, alignment: "right" },

      partyLabel: { fontSize: 6.5, bold: true, color: COLORS.muted },
      partyName: { fontSize: 9.5, bold: true, color: COLORS.ink, margin: [0, 1, 0, 0] },
      partyLine: { fontSize: 7.5, color: COLORS.ink2, margin: [0, 1, 0, 0] },
      payStatusBadge: {
        fontSize: 7.5,
        bold: true,
        color: COLORS.ink,
        alignment: "center",
      },
      payMethod: { fontSize: 7.5, color: COLORS.ink2, margin: [0, 2, 0, 0] },

      noteText: { fontSize: 7.5, color: COLORS.ink2 },

      th: { fontSize: 6.5, bold: true, color: COLORS.muted },
      td: { fontSize: 7.5, color: COLORS.ink2 },
      tdName: { fontSize: 7.5, bold: true, color: COLORS.ink },

      totalLabel: { fontSize: 7.5, color: COLORS.ink2 },
      totalVal: { fontSize: 7.5, color: COLORS.ink2, alignment: "right" },
      grandTotalLabel: { fontSize: 8.5, bold: true, color: COLORS.ink },
      grandTotalVal: {
        fontSize: 11,
        bold: true,
        color: COLORS.primary,
        alignment: "right",
      },
      wordsText: { fontSize: 7, color: COLORS.ink2, alignment: "left" },

      footerThanks: { fontSize: 7.5, bold: true, color: COLORS.ink2 },
      footerPage: { fontSize: 6.5, color: COLORS.muted },
    },
  };
}

// Tải file PDF hóa đơn (client, sau khi có order detail).
export async function downloadInvoicePDF(
  order: OrderDTO,
  invoice?: InvoiceDTO | null,
): Promise<void> {
  const pdfMake = await getPdfMake();
  const code = invoice?.code ?? order.invoiceCode ?? order.code;
  pdfMake.createPdf(buildDoc(order, invoice)).download(`Hoa-don-${code}.pdf`);
}

// Mở dialog in trực tiếp.
export async function printInvoicePDF(order: OrderDTO, invoice?: InvoiceDTO | null): Promise<void> {
  const pdfMake = await getPdfMake();
  pdfMake.createPdf(buildDoc(order, invoice)).print();
}
