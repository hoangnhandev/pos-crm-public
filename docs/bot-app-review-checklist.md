# Bot App Review Checklist — Facebook Messenger CSKH

Hướng dẫn submit App Review → Live Mode. Code phase-06 đã xong (privacy route + data-deletion + signed_request parser). Phần còn lại = thao tác FB Dashboard + screencast + chờ review (1-3 ngày, có thể 1-3 tuần nếu cần Business Verification).

## 1. Setup FB App (1 lần)

- [ ] Tạo **Business App** (loại Business) → add **Messenger** product.
- [ ] Generate **Page Access Token** (Page admin) → `FB_PAGE_ACCESS_TOKEN`.
- [ ] Lấy **App Secret** (Settings → Basic) → `FB_APP_SECRET`.
- [ ] Sinh **Verify Token** (≥32 chars) → `FB_VERIFY_TOKEN`.
- [ ] Webhook subscribe field `messages` (bắt buộc, #10.5) + `messaging_postbacks` (optional).
- [ ] Set `FB_BOT_ENABLED=true` + `APP_URL=https://<domain>` → deploy → restart. Boot assert secret fail-fast.

## 2. URLs khai báo trong App Dashboard

- **Privacy Policy URL**: `https://<domain>/chinh-sach-bao-mat` (public, HTTPS).
- **Data Deletion URL**: `https://<domain>/facebook/data-deletion`.
- **Terms of Service URL**: nếu chưa có route `/dieu-khoan` → thêm nếu review yêu cầu (R12-arch).

## 3. Permissions request (Advanced Access)

- [ ] `pages_messaging` — gửi tin nhắn (cần App Review).
- [ ] `pages_manage_metadata` — data-deletion callback (cần App Review).
- [ ] `pages_show_list` — Standard Access (auto).

## 4. Data handling answers — [R8-sec] TRẢ ĐÚNG (perjury nếu sai)

Copy verbatim từ `/chinh-sach-bao-mat`:

- **Thu thập**: PSID (Page-Scoped ID) + số điện thoại (user tự cung cấp khi pair).
- **Mục đích**: tra cứu đơn hàng/công nợ CSKH (read-only).
- **Lưu trữ**: PSID persist đến khi user yêu cầu xóa; SĐT server-side only (không gửi ngoài); tin nhắn ephemeral (in-memory TTL, không persist DB).
- **Chia sẻ**: **Withly = data processor** (nhận customer order data DTO, KHÔNG raw SĐT). KHÔNG bán/chia sẻ third-party khác.
- ⚠️ **KHÔNG** trả "no data stored" (PSID persist + data processor = sai nếu khai "no sharing").

## 5. Business Verification — [R12-arch]

- [ ] Upload **MST NoelFoods** (đăng ký kinh doanh).
- [ ] Domain `<domain>` verified trong Business Manager (DNS TXT record).
- [ ] Note: review có thể kéo 1-3 tuần nếu Business Verification needed.

## 6. Screencast checklist

Quay video demo đủ flow:

- [ ] Login + grant permission flow.
- [ ] Guest nhắn Page hỏi giá SP → bot reply có data (tool searchProducts).
- [ ] Guest hỏi "đơn của tôi" → bot hỏi SĐT → pair → tra cứu đơn/nợ thành công.
- [ ] cURL Send API example (Authorization Bearer header).
- [ ] Data-deletion: trigger callback → confirm PSID null.

## 7. Submit → Live

- [ ] Submit App Review → chờ 1-3 ngày (hoặc 1-3 tuần nếu Business Verification).
- [ ] Live Mode toggle ON.
- [ ] Smoke test ngay sau Live: khách thật nhắn Page → bot reply <10s.

## 8. Keep-alive + monitoring (sau Live)

- [ ] Cron server / UptimeRobot hit `/health` mỗi 5 phút.
- [ ] Dokku nginx `x-buffering off` (giảm webhook delay).
- [ ] Dokku healthcheck restart container nếu `/health` fail.
- [ ] Monitor Send API 401 spike (token revoked) → alert admin.

## 9. Admin revoke pairing — [R3-sec] MVP

Không build UI riêng (YAGNI). Admin revoke:

```sql
UPDATE "Customer" SET "facebookPsid" = NULL WHERE id = <X>;
```

- AuditLog note. Runbook đầy đủ: `docs/bot-runbook.md` (R14-arch — tạo nếu cần alert channel).

## Lưu ý quan trọng

- 24h messaging window: KHÔNG proactive outreach. Message Tags deprecated 10/02/2026 → KHÔNG rely.
- OTP SMS pairing = phase sau (out of scope MVP). SĐT-only = inherent risk, mitigate bằng rate-limit + audit.
- Nếu bot bị suspend (policy violation) → monitor 4xx spike ngay.
