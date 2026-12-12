# NoelFoods Landing — Deploy Production từ VPS

## Mục tiêu

Deploy static Next.js app trong `landing/` lên Cloudflare Pages bằng Direct Upload từ
VPS `contabo_withly_vn`. CRM vẫn chạy trên Dokku app `noelfoods-crm` và phục vụ API tại
`https://manage.noelfoods.store`.

Runbook này **không** in, commit, hoặc copy Cloudflare API token ra ngoài VPS.

## Điều kiện trước khi deploy

1. CRM production đã có `GET /api/public/products` và `POST /api/public/orders` không bị
   redirect tới `/login`.
2. CRM cho phép hai origin production:

   ```bash
   ssh contabo_withly_vn \
     'dokku config:set noelfoods-crm PUBLIC_ALLOWED_ORIGINS="https://noelfoods.store,https://www.noelfoods.store"'
   ```

3. Ở VPS, checkout đúng source/branch cần deploy. Không deploy khi working tree có thay đổi
   không mong muốn.
4. Cloudflare API token có quyền Pages write cho đúng account, tại `~/.env` của user SSH.

> Token hợp lệ hiện nằm trong `/home/withlyvn/.env` dưới biến `CLOUDFLARE_API_TOKEN`.
> Không in token, không đưa vào shell history, và không commit vào repo.

## Bước 1 — Kết nối VPS và kiểm tra token

```bash
ssh contabo_withly_vn

test -s ~/.env || {
  echo 'Thiếu ~/.env — dừng deploy'
  exit 1
}

set -a
. ~/.env
set +a
wrangler whoami
```

`wrangler whoami` phải hiện đúng Cloudflare account. Không chạy `cat ~/.env`, `echo
$CLOUDFLARE_API_TOKEN`, hoặc lưu token vào `.env`/shell profile.

## Bước 2 — Chọn Cloudflare Pages project

Direct Upload và Git integration là hai mô hình khác nhau. Dùng project Direct Upload nếu
deploy từ VPS bằng Wrangler; không tạo project mới nếu project production đã tồn tại.

```bash
wrangler pages project list --json

# Chỉ khi project chưa tồn tại:
export CF_PAGES_PROJECT="noelfoods-storefront"
wrangler pages project create "$CF_PAGES_PROJECT" --production-branch main
```

Lấy đúng project name từ `pages project list` rồi đặt lại `CF_PAGES_PROJECT` trước các bước
sau. Project mới có URL `*.pages.dev`; custom domains được cấu hình trong Cloudflare Dashboard
sau khi preview đã đạt.

## Bước 3 — Build static assets

Từ thư mục repo trên VPS:

```bash
git status --short
git pull --ff-only

cd landing
npm ci

# NEXT_PUBLIC_API_URL được Next.js nhúng khi build; bắt buộc dùng CRM production.
NEXT_PUBLIC_API_URL="https://manage.noelfoods.store" npm run build

test -f out/index.html || {
  echo 'Không có landing/out/index.html — dừng deploy'
  exit 1
}
```

Nếu build lỗi do API products, dừng tại đây và sửa/deploy CRM trước. Không deploy catalog rỗng
hoặc đổi `NEXT_PUBLIC_API_URL` sang localhost.

## Bước 4 — Deploy production

Trong `landing/`, với `CLOUDFLARE_API_TOKEN` và `CF_PAGES_PROJECT` còn trong shell:

```bash
wrangler pages deploy out --project-name="$CF_PAGES_PROJECT" \
  --commit-message="$(git -C .. log -1 --pretty=%s)"
```

Với Direct Upload, deploy không có `--branch` là production deployment. Chỉ dùng
`--branch=<preview-name>` khi cần preview; không dùng nhầm branch preview cho production.

Lưu URL deployment do Wrangler in ra. Khi hoàn tất phiên SSH:

```bash
unset CLOUDFLARE_API_TOKEN
```

## Bước 5 — Kiểm tra trước DNS/custom domain

```bash
# Thay bằng URL Wrangler trả về, ví dụ https://<project>.pages.dev
export DEPLOY_URL="https://<deployment-url>"

curl -fsSI "$DEPLOY_URL/"
curl -fsSI "$DEPLOY_URL/san-pham"
curl -fsSI "$DEPLOY_URL/gio-hang/"
```

Kiểm tra bằng browser:

- Trang chủ và `/san-pham` hiển thị catalog/giá.
- Thêm giỏ → checkout → tạo một đơn test, đơn có `source=WEB` và `status=NEW` trong CRM.
- `/_headers` áp CSP, gồm `script-src 'unsafe-inline'` cần cho Next.js hydrate và `frame-src https://www.google.com` cho bản đồ tại `/lien-he`; `/gio-hang` và `/dat-hang` có `X-Robots-Tag: noindex, nofollow`.
- `/lien-he` hiển thị Google Maps theo `siteConfig.contact.address`; cập nhật địa chỉ thật trong `landing/config/site.ts` trước khi go-live.
- `/manage/*` redirect về `manage.noelfoods.store`.

## Bước 6 — Gắn production domains

Sau khi preview đạt, trong Cloudflare Dashboard → Workers & Pages → project → Custom domains:

1. Add `noelfoods.store`.
2. Add `www.noelfoods.store` và chọn redirect/canonical về apex theo cấu hình DNS hiện có.
3. Chờ Cloudflare xác nhận DNS/SSL, sau đó smoke test:

```bash
curl -fsSI https://noelfoods.store/
curl -fsSI https://noelfoods.store/san-pham
curl -fsSI https://manage.noelfoods.store/api/public/products
```

## Rollback

Cloudflare Pages giữ deployment trước đó. Trong Cloudflare Dashboard → Deployments, chọn
deployment production trước và dùng **Rollback**. Nếu cần rollback DNS, khôi phục record Vercel
đã ghi trước cutover. Không force-push, rebase, hoặc amend history đã publish vì branch sync với
Lovable.

## Tài liệu tham khảo

- [Cloudflare Pages Direct Upload](https://developers.cloudflare.com/pages/get-started/direct-upload/)
- [Wrangler Pages commands](https://developers.cloudflare.com/workers/wrangler/commands/pages/)
