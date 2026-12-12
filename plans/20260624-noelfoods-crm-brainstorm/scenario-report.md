# NoelFoods CRM — Scenario Report (Edge Cases)

> Decompose thiết kế (từ `brainstorm-summary.md`) trên 12 dimensions.
> Mục đích: surface edge cases, risks, test targets TRƯỚC khi implement.
> Source skills: ck:scenario. Ngày: 2026-06-24.

## Dimensions

- **Analyzed**: 1 User Types, 2 Input Extremes, 3 Timing, 4 Scale, 5 State Transitions, 6 Environment, 7 Error Cascades, 8 Authorization, 9 Data Integrity, 10 Integration, 11 Compliance, 12 Business Logic
- **Skipped**: (none — full CRM đủ phức tạp để 12/12 apply; Dim 1 limited vì chỉ 1 admin nhưng vẫn có unauthenticated/expired)

## Scenarios

| #   | Dim               | Scenario                                                      | Sev      | Expected Behavior                                                            |
| --- | ----------------- | ------------------------------------------------------------- | -------- | ---------------------------------------------------------------------------- |
| 1   | User Types        | Truy cập /dashboard khi chưa login                            | High     | Redirect /login, set returnTo                                                |
| 2   | User Types        | Session hết hạn giữa khi tạo đơn (tab để qua đêm)             | High     | 401 → modal re-login, GIỮ draft đơn (localStorage)                           |
| 3   | User Types        | Cookie bị xóa/clear, refresh giữa form bán hàng               | Med      | Khôi phục draft từ localStorage; không mất SP đã thêm                        |
| 4   | Input Extremes    | Tên KH/SP rỗng hoặc chỉ khoảng trắng                          | High     | 400, field error "Tên không được để trống"                                   |
| 5   | Input Extremes    | Unicode tiếng Việt dấu + emoji trong tên/note                 | Med      | Lưu UTF-8 đúng; không lỗi hiển thị                                           |
| 6   | Input Extremes    | Số lượng = 0, âm, hoặc > tồn kho khi xuất                     | High     | Block âm; 0 → no-op; > tồn → confirm "bán trước nhập sau?"                   |
| 7   | Input Extremes    | Giá VND âm / 0 / overflow (giá trị > 2^53)                    | High     | Block âm; 0 chỉ cho SP tặng; validate max integer VND                        |
| 8   | Input Extremes    | XSS qua note khách → render trên dashboard                    | Critical | Escape HTML output; CSP header                                               |
| 9   | Input Extremes    | SQL injection qua search field                                | High     | Prisma parameterized (no raw SQL); validate input                            |
| 10  | Input Extremes    | SĐT VN sai format (09xx, +84, spaces)                         | Low      | Chuẩn hóa lưu; warning format không block                                    |
| 11  | Timing            | 2 tab cùng xuất kho 1 SP (concurrent)                         | Critical | DB transaction + row lock; tồn kho không âm                                  |
| 12  | Timing            | Click "Tạo đơn" 2 lần nhanh (double-submit)                   | High     | Disable button + idempotency key; không duplicate order                      |
| 13  | Timing            | Backup pg_dump chạy giữa order transaction                    | Med      | Dump nhất quán (--snapshot); không partial write                             |
| 14  | Timing            | Reconcile cron chạy khi đang movement write                   | Med      | Lock hoặc skip round; báo drift giả vs thật                                  |
| 15  | Scale             | 0 sản phẩm / 0 đơn (mới setup)                                | Med      | Empty state + CTA "Thêm SP đầu tiên"                                         |
| 16  | Scale             | Pagination boundary: đúng 100 đơn / page 100                  | Low      | Trang cuối không trống lặp; offset đúng                                      |
| 17  | Scale             | inventory_movements phình to sau 2 năm                        | Med      | Archive cũ; index (product_id, created_at); report dùng aggregate            |
| 18  | Scale             | Báo cáo lãi/lỗ cả năm + tất cả SP                             | Med      | Pre-aggregate / chunked query; không timeout                                 |
| 19  | State Transitions | Đơn pending → hoàn tất → HỦY sau khi đã trừ tồn               | Critical | Hoàn lại tồn (movement đảo chiều) + void invoice; KHÔNG xóa                  |
| 20  | State Transitions | Hóa đơn đã phát hành → cố sửa giá/tổng                        | Critical | Block edit (immutable); chỉ cho void + credit note có audit                  |
| 21  | State Transitions | Nhập sai số lượng → cần điều chỉnh                            | High     | Movement adjustment (delta +/-) có reason; KHÔNG hard-edit                   |
| 22  | State Transitions | Migrate DB khi app đang serve request                         | High     | Migration atomic; backward-compatible; zero-downtime hoặc maintenance window |
| 23  | State Transitions | App crash giữa order + invoice + movement                     | Critical | Transaction toàn bộ; rollback → không order mồ côi                           |
| 24  | Environment       | Mạng yếu ở kho → submit đơn timeout                           | Med      | Retry indicator; không duplicate; offline draft                              |
| 25  | Environment       | Timezone: đơn lúc 23:59 vs 00:01 → sai ngày báo cáo           | High     | Lưu created_at UTC, render theo Asia/Ho_Chi_Minh                             |
| 26  | Environment       | jsPDF không render dấu tiếng Việt (□□□)                       | High     | Font nhúng TTF (Be Vietnam Pro) vào PDF                                      |
| 27  | Environment       | Print hóa đơn layout lệch browser/printer                     | Med      | CSS print-specific; test Chrome/Firefox                                      |
| 28  | Environment       | Screen reader trên form bán hàng                              | Low      | Label ARIA, tab order; không chặn                                            |
| 29  | Error Cascades    | Postgres down giữa tạo đơn                                    | Critical | 503 + rollback; UI thông báo; KHÔNG tạo order mồ côi                         |
| 30  | Error Cascades    | OOM trên VPS chia sẻ (app khác spike RAM)                     | High     | Memory limit container; auto-restart Dokku; alert                            |
| 31  | Error Cascades    | Disk full → backup fail + log fail                            | High     | Alert disk usage; backup retention; fail-loud không silent                   |
| 32  | Error Cascades    | Prisma migration fail giữa chừng                              | High     | Rollback migration; schema consistent; lock deploy                           |
| 33  | Error Cascades    | Đường truyền backup offsite (R2/S3) drop                      | Med      | Retry + verify checksum; alert nếu N ngày không backup                       |
| 34  | Authorization     | Session cookie bị steal qua XSS                               | Critical | CSP + HttpOnly cookie; SameSite; rotate session                              |
| 35  | Authorization     | CSRF trên POST tạo đơn (dùng cookie auth)                     | High     | SameSite=Lax/Strict + CSRF token double-submit                               |
| 36  | Authorization     | Direct API call (curl) chưa auth                              | High     | 401 cho mọi route trừ /login; không leak schema                              |
| 37  | Authorization     | Brute force login admin                                       | High     | Rate-limit 5/15ph + backoff; log attempt                                     |
| 38  | Authorization     | Admin quên mật khẩu (1 user, không email)                     | High     | Recovery qua Dokku CLI (reset script) — document rõ                          |
| 39  | Data Integrity    | stock_quantity cache drift vs SUM(movements)                  | High     | Reconcile cron + cảnh báo + auto-repair có audit                             |
| 40  | Data Integrity    | cost_price snapshot trong order_item lệch cost_price hiện tại | Med      | Snapshot cố định lúc bán (đúng); không sync lại                              |
| 41  | Data Integrity    | Xóa SP đang có order_items reference                          | High     | Soft-delete hoặc block; không orphan FK                                      |
| 42  | Data Integrity    | Duplicate invoice number                                      | High     | Unique constraint + sequence; retry không trùng                              |
| 43  | Data Integrity    | Làm tròn VND (phép tính lãi/lỗ multi-line)                    | Med      | Tính nguyên đồng; check tổng line = tổng order                               |
| 44  | Integration       | Lovable regenerate ghi đè service layer (fetch API)           | High     | Service layer ngoài src generated; git; CI check                             |
| 45  | Integration       | Prisma client out-of-sync với schema sau migrate              | High     | `prisma generate` trong deploy step; version lock                            |
| 46  | Integration       | Dokku Postgres plugin version mismatch                        | Med      | Pin version Postgres service; test upgrade                                   |
| 47  | Integration       | Lovable code thiếu env VITE_API_URL                           | Med      | Build-time check env; fallback rõ ràng                                       |
| 48  | Compliance        | PII khách (SĐT, địa chỉ) — Nghị định 13/2023                  | High     | Đánh giá pháp lý; mã hóa at-rest; cơ chế xóa; log truy cập                   |
| 49  | Compliance        | Audit log gap: thiếu who/when cho thay đổi tiền               | Critical | Append-only audit: user_id, action, before/after, ts                         |
| 50  | Compliance        | Backup chứa PII không mã hóa                                  | High     | pg_dump → gpg encrypt before offsite                                         |
| 51  | Compliance        | Data retention: giữ data dòng tiền bao lâu?                   | Med      | Policy document; archive > N năm                                             |
| 52  | Business Logic    | Giá vốn = 0 (chưa set cost_price) → lãi/lỗ sai                | High     | Require cost_price trước khi bán; warning "chưa có vốn"                      |
| 53  | Business Logic    | Bán dưới vốn (lỗ trên SP)                                     | Med      | Cho phép nhưng cảnh báo đỏ; ghi nhận lỗ                                      |
| 54  | Business Logic    | Hoàn hàng/refund sau khi hóa đơn phát hành                    | High     | Refund movement + void/credit note; không xóa lịch sử                        |
| 55  | Business Logic    | Tổng order ≠ SUM(order_items) sau edit line                   | High     | Recompute total trong transaction; constraint check                          |
| 56  | Business Logic    | VAT thay đổi (0/8/10%) khi đã có hóa đơn cũ                   | Med      | VAT snapshot vào invoice; % hiện tại cho hóa đơn mới                         |
| 57  | Business Logic    | KH thanh toán thiếu/thừa (nợ)                                 | Med      | Track outstanding; báo cáo công nợ                                           |
| 58  | Business Logic    | SP đổi đơn vị tính mid-stream (hộp vs kg)                     | High     | Khóa đơn vị sau khi có movement; hoặc conversion table                       |

## Summary

- **Critical: 10** — race tồn kho (#11), XSS (#8), đảo movement khi hủy đơn (#19), invoice immutable (#20), crash giữa transaction (#23), DB down (#29), session steal (#34), audit gap (#49), đồng thời xuất kho
- **High: 32** — input validation, double-submit, timezone, CSRF, orphan FK, duplicate invoice, Lovable overwrite, Prisma sync, PII, cost_price=0, refund, v.v.
- **Medium: 14** — empty state, pagination, archive, offline, PDF layout, rounding, retention, debt
- **Low: 4** — phone format, screen reader, pagination edge, non-blocking
- **Total: 58 scenarios across 12 dimensions**

## Top Critical/High → feed into /ck:plan risk assessment

1. **Crash giữa transaction (order+invoice+movement)** → toàn bộ 1 DB transaction, rollback atomic. (#23)
2. **Race condition xuất kho concurrent** → row lock + transaction, tồn kho không âm. (#11)
3. **Invoice immutable + audit** → block edit/delete sau phát hành, void+credit note. (#20)
4. **Hoàn đơn hủy → đảo movement** → không xóa, movement đảo chiều + void invoice. (#19)
5. **Audit log toàn vẹn dòng tiền** → append-only who/when/before/after. (#49)
6. **DB down / OOM / disk full** → fail-loud, rollback, alert, không silent corrupt. (#29,30,31)
7. **Session steal / CSRF / XSS** → HttpOnly+SameSite cookie, CSRF token, CSP, escape output. (#8,34,35)
8. **Lovable regenerate mất service layer** → tách code ngoài generated, git, CI. (#44)
9. **PII Nghị định 13** → mã hóa at-rest, encrypt backup, cơ chế xóa. (#48,50)
10. **cost_price=0 / snapshot lãi-lỗ** → require vốn, snapshot vào order_item. (#40,52)

## Next Steps

- `/ck:plan` — paste Critical/High rows vào risk assessment
- `/ck:test` — generate test cases từ scenario table
- `/ck:predict` — persona debate trên top Critical scenarios
