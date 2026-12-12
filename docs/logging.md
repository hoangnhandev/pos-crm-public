# Logging & Log Drain

## Vì sao cần

Console logs (`console.log/error` → `dokku logs`) mặc định lưu trong Docker container
json-log của **app container đang chạy**. Mỗi `git push` deploy = Dokku tạo container mới,
container cũ bị xóa → **log console cũ mất hoàn toàn sau mỗi deploy**.

Bảng tổng quan các kênh log:

| Kênh                                     | Nơi lưu                                   | Mất khi deploy?                          |
| ---------------------------------------- | ----------------------------------------- | ---------------------------------------- |
| Console (`console.*`) → **vector drain** | File host `/var/log/dokku/apps/dokku.log` | **Không** (file host, logrotate 30 ngày) |
| `AuditLog` (Prisma)                      | PostgreSQL                                | Không                                    |
| `AutoPostRun` (Prisma)                   | PostgreSQL                                | Không                                    |
| Telegram notify (job)                    | Telegram chat                             | Không                                    |

## Kiến trúc

```
app container (noelfoods-crm.web.1)  ──┐
demo container                       ──┤  docker socket
staging/inbox containers             ──┤
                                      ▼
                              ┌────────────────┐
                              │ vector-vector-1│   (container RIÊNG,
                              │  (timberio/     │    không phải app →
                              │   vector:0.55)  │    deploy không động)
                              └───────┬────────┘
                                      │  JSON (1 dòng / log line)
                                      ▼
                          /var/log/dokku/apps/dokku.log   ← host filesystem
                                      │
                              logrotate daily (su root root + copytruncate)
                                      ▼
                          dokku.log.1 → .2.gz → ... → .30.gz  (30 ngày)
```

Vector là **container riêng** (`vector-vector-1`), độc lập với app container. Deploy/restart
chỉ swap app container — vector và file host không bị động → log persist.

## Setup đã thực hiện (Dokku 0.38, VPS Contabo)

Thực hiện qua 2 SSH alias: `dokku_contabo_withly_vn` (dokku user) và `contabo_withly_vn`
(withlyvn, có passwordless sudo).

```bash
# 1. Global vector sink → ship ra file host, JSON encoding (mỗi dòng có app-name)
ssh dokku_contabo_withly_vn logs:set --global vector-sink \
  "file://?encoding[codec]=json&path=/var/log/dokku/apps/dokku.log"

# 2. Start vector container
ssh dokku_contabo_withly_vn logs:vector-start

# 3. Logrotate (file sink owned root:root — phải có `su root root`, fix Dokku bug #6633)
#    /etc/logrotate.d/dokku-vector:
#    /var/log/dokku/apps/*.log {
#        daily
#        rotate 30
#        compress
#        delaycompress
#        missingok
#        notifempty
#        copytruncate
#        su root root
#    }
```

## Query log (qua withlyvn + sudo)

File `/var/log/dokku/apps/dokku.log` owned `root:root` → phải đọc qua `sudo` với user `withlyvn`.
Mỗi dòng là JSON: `{container_name, label.com.dokku.app-name, message, stream, timestamp, image}`.

```bash
# Live tail (raw JSON)
ssh contabo_withly_vn 'sudo tail -f /var/log/dokku/apps/dokku.log'

# Pretty: timestamp [app] stream: message
ssh contabo_withly_vn 'sudo cat /var/log/dokku/apps/dokku.log | jq -r "\"\(.timestamp) [\(.label[\"com.dokku.app-name\"])] \(.stream): \(.message)\""'

# Chỉ 1 app (vd noelfoods-crm)
ssh contabo_withly_vn 'sudo cat /var/log/dokku/apps/dokku.log | jq -r "select(.label[\"com.dokku.app-name\"]==\"noelfoods-crm\") | .message"'

# Chỉ lỗi (prefix quen thuộc: [server-error], [fb-send], [bot], [audit])
ssh contabo_withly_vn 'sudo cat /var/log/dokku/apps/dokku.log | jq -r "select(.message|test(\"\\[server-error\\]|\\[fb-send\\]|\\[bot\\]\")) | .message"'

# Chỉ stderr (error stream)
ssh contabo_withly_vn 'sudo cat /var/log/dokku/apps/dokku.log | jq -r "select(.stream==\"stderr\") | .message"'

# Tìm trong archive đã rotate (gzip)
ssh contabo_withly_vn 'sudo zcat /var/log/dokku/apps/dokku.log.*.gz | jq -r "select(.label[\"com.dokku.app-name\"]==\"noelfoods-crm\") | .message"'
ssh contabo_withly_vn 'sudo zgrep -l "server-error" /var/log/dokku/apps/dokku.log*'

#grep nhanh không cần jq (text match trên nguyên dòng JSON)
ssh contabo_withly_vn 'sudo grep "noelfoods-crm" /var/log/dokku/apps/dokku.log | grep server-error'
```

Song song, log trong DB vẫn query được qua `psql`:
`AuditLog` (action của user), `AutoPostRun` (kết quả auto-post).

## Thay đổi retention

```bash
ssh contabo_withly_vn 'sudo sed -i "s/    rotate 30/    rotate 14/" /etc/logrotate.d/dokku-vector'
# (30 = 30 ngày, 14 = 14 ngày, v.v.)
```

## Rollback

```bash
ssh dokku_contabo_withly_vn logs:set --global vector-sink      # xóa sink (empty value)
ssh dokku_contabo_withly_vn logs:vector-stop                   # dừng + xóa vector container
ssh contabo_withly_vn 'sudo rm /etc/logrotate.d/dokku-vector'
```

## Lưu ý

- **Scope global**: sink áp dụng cho **mọi app** trên Dokku host (noelfoods-crm, noelfoods-crm-demo,
  shp-paytrim-staging, shp-withly-inbox, …). Phân biệt qua `label.com.dokku.app-name`.
- **PII**: file nằm trên server (tự host), PII khách hàng không rời VPS. App đã mask SĐT/email
  trong bot logs (`src/bot/log-mask.ts`); các log khác có thể chưa mask — cẩn thận khi share raw.
- **Vector capture từ thời điểm start**: log cũ trước khi vector start (2026-06-29 ~16:19 UTC)
  KHÔNG được drain (chỉ có trong `dokku logs` container, đã mất nếu deploy).
- **Off-site**: hiện chỉ file host — nếu VPS hỏng thì mất. Cần backup off-site sau này → thêm
  sink thứ 2 (Telegram/SaaS) qua cùng `logs:set`.
