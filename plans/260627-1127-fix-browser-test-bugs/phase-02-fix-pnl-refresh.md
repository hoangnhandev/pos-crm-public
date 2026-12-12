# Phase 02 — Fix BUG-2: P&L không auto-refresh sau CRUD giao dịch

**Priority:** MEDIUM | **Status:** completed | **Risk:** THẤP (pure frontend) | **Completed:** 2026-06-27

## Overview

Tạo/sửa/xóa giao dịch (Transaction) phải invalidate P&L query để "Chi phí"/"Lợi nhuận ròng" update ngay, không cần F5.

## Key insights

- `qk.pnl = (range: string) => ["pnl", range] as const` (query-keys.ts:16).
- TanStack `invalidateQueries` match **partial key** → `{queryKey:["pnl"]}` refetch mọi range.
- 3 mutation trong dong-tien.tsx: create (line ~102), update (~112), delete (~122) — onSuccess hiện invalidate `qk.transactions`+`qk.summary`, thiếu pnl.
- Summary cards (top) đã update đúng → chỉ P&L block stale.

## Requirements

- Sau create/update/delete transaction → P&L "Chi phí" + "Lợi nhuận ròng" + "Biên lợi nhuận" refetch tự động.
- Không phá summary cards (đã đúng).

## Related code files

**Modify:**

- `src/lib/query-keys.ts` — thêm `pnlAll` prefix
- `src/routes/dong-tien.tsx` — 3 mutation onSuccess += invalidate pnl

## Implementation steps

1. **query-keys.ts**: thêm sau line 16 (gần `pnl`):
   ```ts
   pnlAll: ["pnl"] as const, // prefix — invalidate mọi range
   ```
2. **dong-tien.tsx** — 3 `onSuccess` (create ~104, update ~114, delete ~124), mỗi cái thêm 1 dòng sau `qc.invalidateQueries({ queryKey: qk.summary })`:
   ```ts
   qc.invalidateQueries({ queryKey: qk.pnlAll });
   ```

## Todo

- [x] query-keys.ts: thêm pnlAll
- [x] dong-tien.tsx: 3 mutation += invalidate pnlAll
- [x] Compile check (tsc)

## Success criteria

- Tạo giao dịch Chi 50.000 → P&L "Chi phí" = 50.000, "Lợi nhuận ròng" giảm tương ứng **ngay** (không F5).
- Sửa amount → P&L update theo.
- Xóa giao dịch → P&L "Chi phí" về giá trước đó ngay.

## Risk assessment

- **Rất thấp**: chỉ thêm 1 dòng invalidate ×3. Không đổi logic query.
- Extra refetch: P&L query rẻ (aggregate), perf không đáng kể.

## Security

- Không liên quan (frontend cache invalidation).

## Next steps

- Phase 03 re-test browser (test cụ thể flow create/sửa/xóa giao dịch).

**Completion note (2026-06-27):** Done. Added qk.pnlAll prefix, 3 mutations invalidate pnlAll. Compile PASS. Browser verified: create/edit/delete transactions all refresh P&L live (chi 50k→80k→90k→50k).
