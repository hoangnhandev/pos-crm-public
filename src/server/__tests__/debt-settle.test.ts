// Unit: settleDebtInTx — double-submit an toàn nhờ updateMany có điều kiện + count assert trong tx.
// Fake tx client (không DB thật): mô phỏng trạng thái Prisma để đo hiệu ứng rollback qua side-effect counts.
import { describe, expect, it } from "bun:test";
import type { Prisma } from "@prisma/client";
import { settleDebtInTx } from "@/server/debt-settle.server";
import type { SettleDebtInput } from "@/lib/types";

type FakeOrder = {
  id: number;
  code: string;
  customerId: number;
  payment: "DEBT" | "PAID";
  status: "PROCESSING" | "CANCELLED";
  discount: number;
  vatPct: number;
  customer: { id: number; name: string };
  items: { qty: number; price: number }[];
};

function fakeOrder(over: Partial<FakeOrder> & { id: number }): FakeOrder {
  return {
    code: `DH-${1000 + over.id}`,
    customerId: 1,
    payment: "DEBT",
    status: "PROCESSING",
    discount: 0,
    vatPct: 0,
    customer: { id: 1, name: "Khách nợ thử" },
    items: [{ qty: 2, price: 50_000 }],
    ...over,
  };
}

function makeFakeTx(initial: FakeOrder[]) {
  const orders = initial.map((o) => ({ ...o }));
  const incomes: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const tx = {
    order: {
      findMany: async ({ where }: { where: { id: { in: number[] } } }) =>
        orders.filter((o) => where.id.in.includes(o.id)),
      updateMany: async ({ where }: { where: { id: number; payment: string } }) => {
        const o = orders.find((x) => x.id === where.id);
        if (!o || o.payment !== where.payment || o.status === "CANCELLED") return { count: 0 };
        o.payment = "PAID"; // commit giả lập ngay (như row lock trong tx thật)
        return { count: 1 };
      },
    },
    transaction: { create: async ({ data }: { data: Record<string, unknown> }) => void incomes.push(data) },
    auditLog: { create: async ({ data }: { data: Record<string, unknown> }) => void audits.push(data) },
  } as unknown as Prisma.TransactionClient;
  return { tx, orders, incomes, audits };
}

const INPUT: SettleDebtInput = {
  orderIds: [11],
  date: "2026-11-23",
  paymentMethod: "TRANSFER",
  note: " CK Vietcombank",
};

describe("settleDebtInTx", () => {
  it("thu 1 đơn DEBT: PAID + 1 INCOME Thu khách + 1 audit có userId actor", async () => {
    const f = makeFakeTx([fakeOrder({ id: 11 })]);
    const res = await settleDebtInTx(f.tx, INPUT, 7);

    expect(res).toEqual({ ok: true, collected: 100_000, customerName: "Khách nợ thử", orderCount: 1 });
    expect(f.orders[0].payment).toBe("PAID");
    expect(f.incomes).toHaveLength(1);
    expect(f.incomes[0]).toMatchObject({
      type: "INCOME",
      category: "Thu khách",
      amount: 100_000,
      refType: "Order",
      refId: 11,
      createdBy: 7,
      note: "Thu nợ đơn DH-1011 (Chuyển khoản) — CK Vietcombank",
    });
    // Ngày thu giữ nguyên ngày HCM (2026-11-23 00:00+07 → 2026-11-22T17:00Z)
    expect(new Date(f.incomes[0].date as string).toISOString()).toBe("2026-11-22T17:00:00.000Z");
    expect(f.audits).toHaveLength(1);
    expect(f.audits[0]).toMatchObject({ userId: 7, action: "collect_debt", entity: "Order", entityId: "11" });
  });

  it("thu nhiều đơn cùng khách: tổng thu = tổng các đơn (đã tính discount + VAT)", async () => {
    const f = makeFakeTx([
      fakeOrder({ id: 11, items: [{ qty: 1, price: 200_000 }], discount: 20_000, vatPct: 10 }),
      fakeOrder({ id: 12, customerId: 1, items: [{ qty: 3, price: 10_000 }] }),
    ]);
    const res = await settleDebtInTx(f.tx, { ...INPUT, orderIds: [11, 12] }, 7);

    // đơn 11: (200k - 20k) × 1.1 = 198k; đơn 12: 30k
    expect(res.collected).toBe(228_000);
    expect(f.incomes.map((i) => i.amount)).toEqual([198_000, 30_000]);
    expect(f.audits).toHaveLength(2);
  });

  it("DOUBLE-SUBMIT: submit lần 2 sau khi đơn đã PAID → throw, KHÔNG tạo INCOME thứ hai", async () => {
    const f = makeFakeTx([fakeOrder({ id: 11 })]);

    const first = await settleDebtInTx(f.tx, INPUT, 7);
    expect(first.ok).toBe(true);
    expect(f.incomes).toHaveLength(1);

    // Giả lập race: submit song song vẫn đọc được đơn (findMany trả về) nhưng
    // updateMany có điều kiện payment:"DEBT" match 0 row → throw → rollback toàn bộ.
    await expect(settleDebtInTx(f.tx, INPUT, 7)).rejects.toThrow(
      "Đơn DH-1011 đã được thanh toán hoặc không phải công nợ",
    );
    expect(f.incomes).toHaveLength(1); // không double INCOME
    expect(f.audits).toHaveLength(1); // không double audit
  });

  it("đơn đã PAID ngay từ đầu (submit sau khi tab khác thu xong) → throw trước khi ghi sổ", async () => {
    const f = makeFakeTx([fakeOrder({ id: 11, payment: "PAID" })]);
    await expect(settleDebtInTx(f.tx, INPUT, 7)).rejects.toThrow("đã được thanh toán");
    expect(f.incomes).toHaveLength(0);
  });

  it("đơn khác khách → throw, không ghi gì", async () => {
    const f = makeFakeTx([fakeOrder({ id: 11 }), fakeOrder({ id: 12, customerId: 2 })]);
    await expect(settleDebtInTx(f.tx, { ...INPUT, orderIds: [11, 12] }, 7)).rejects.toThrow(
      "cùng một khách hàng",
    );
    expect(f.incomes).toHaveLength(0);
    expect(f.audits).toHaveLength(0);
    expect(f.orders.every((o) => o.payment === "DEBT")).toBe(true);
  });

  it("đơn đã hủy / đơn không tồn tại → throw, không ghi gì", async () => {
    const cancelled = makeFakeTx([fakeOrder({ id: 11, status: "CANCELLED" })]);
    await expect(settleDebtInTx(cancelled.tx, INPUT, 7)).rejects.toThrow("đã bị hủy");
    expect(cancelled.incomes).toHaveLength(0);

    const missing = makeFakeTx([fakeOrder({ id: 99 })]);
    await expect(settleDebtInTx(missing.tx, INPUT, 7)).rejects.toThrow("không tồn tại");
    expect(missing.incomes).toHaveLength(0);
  });
});
