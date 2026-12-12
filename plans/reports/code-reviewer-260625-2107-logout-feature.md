# Code Review — Logout Feature (NoelFoods CRM)

## Scope

- **Files:** `src/components/layout/user-menu.tsx` (NEW, 86 LOC), `src/components/layout/app-shell.tsx` (MODIFIED, 173 LOC), `src/lib/query-keys.ts` (MODIFIED, 19 LOC)
- **Focus:** Recent logout UI feature (TanStack Start + Prisma)
- **Backend (NOT reviewed, pre-existing Phase 01):** `logout`/`getSession` server fns, root guard

## Overall Assessment

Đặc điểm logout sạch, đúng pattern codebase, type-safe. UI dùng shadcn `DropdownMenu` + lucide icons đúng cách. Cache invalidation đầy đủ: `queryClient.clear()` + `router.invalidate()` + full reload (`window.location.href="/login"`) — nhất quán với pattern `login.tsx:70` dùng full reload để `beforeLoad` chạy lại. Không có leak thông tin nhạy cảm (chỉ render `username` + `role` từ `SafeUser`, không có `passwordHash`). Backend `logout` có `getCurrentUser()` default-deny + revoke session + audit log — secure by default.

## Critical Issues

**0.**

## High Priority

Không có.

## Medium Priority

### M1 — `roleLabel(user.role)` type không chặt (`user-menu.tsx:19, 67`)

`roleLabel(role?: string)` nhận `string` thay vì `UserRole`. `user.role` thực tế là union `"ADMIN" | "STAFF"`. Nếu backend thêm role mới (vd `"MANAGER"`), TS không báo — silently rơi vào nhánh "Nhân viên".
**Fix:**

```ts
import type { UserRole } from "@prisma/client"; // hoặc từ schema
function roleLabel(role?: UserRole): string {
  return role === "ADMIN" ? "Quản trị" : "Nhân viên";
}
```

### M2 — Thiếu loading state cho query session (`user-menu.tsx:28-29`)

`useQuery` không destructure `isLoading`/`isPending`. Lần đầu mount, `data` undefined → `user` null → hiển thị "Admin" fallback + "Tài khoản" rồi mới nhảy sang username thật (flash). Cosmetically jarring.
**Fix:** Dùng `isPending` để hiển thị skeleton/initial tĩnh, hoặc ít nhất giữ fallback im lặng (đã làm) — chấp nhận được nhưng nên nhận thức.

## Low Priority

### L1 — `logout({})` truyền object rỗng dư thừa (`user-menu.tsx:33`)

`logout` server fn không khai báo `.validator()` (xem `auth.functions.ts:80`), nên arg bị ignore. `logout({})` chạy được nhưng `{}` là noise. Kiểm tra TanStack Start RPC: nếu fn không có validator, có thể gọi `logout()` không arg. Nếu type bắt buộc data, `{}` OK.
**Recommendation:** Kiểm tra signature — nếu TS bắt `{}`, giữ nguyên; nếu không, gọi `logout()` cho gọn.

### L2 — `window.location.href` vs `router.navigate` (`user-menu.tsx:38`)

Dùng hard navigation (full reload) là cố ý + nhất quán với `login.tsx:70`. Tuy nhiên đã có `router.invalidate()` ngay trước — sau full reload, `invalidate()` trở nên thừa (page reload xóa hết state anyway). Không sai, chỉ redundant.
**Note:** `queryClient.clear()` cũng redundant trước full reload, nhưng nên giữ để đề phòng trường hợp đổi sang client-side nav sau này. Comment giải thích đã có — OK.

### L3 — Không có confirm dialog trước logout

Click "Đăng xuất" logout ngay không confirm. Với admin CRM, có thể muốn confirm để tránh misclick. YAGNI — nếu UX chấp nhận, skip. Đánh giá thấp.

## Edge Cases Analysis

### Race condition / Double-click

- **Double-click:** `DropdownMenuItem disabled={loggingOut}` (`user-menu.tsx:73`) chặn click thứ 2 khi mutation pending. **OK.**
- **Race logout/logout:** Nhiều tab — mỗi tab revoke session riêng (token trong cookie). Tab 2 logout sau tab 1 sẽ `getCurrentUser()` fail (session đã revoke) → default-deny throw → `onError` toast. Chấp nhận được (không silent fail, không bypass).
- **Race logout/protected-action:** Nếu user click logout rồi ngay action khác — action đó gọi server fn, backend `getCurrentUser()` sẽ throw nếu session đã revoke. Default-deny bảo vệ. **OK.**

### Session null / chưa load

- `data?.user ?? null` (`user-menu.tsx:29`) → `displayName = "Admin"`, role label "Tài khoản". Khong crash. **OK.**
- Tuy nhiên: root guard (`__root.tsx:93`) đã redirect `/login` khi `getSession()` trả null → component này mount chỉ khi đã có session. Vậy fallback "Admin" thực tế không bao giờ hit (trừ SSR hydration window). Fallback hợp lý như defensive code.

### Cache leak sau logout

- `queryClient.clear()` (`user-menu.tsx:35`) — xóa toàn bộ cache (users, audit, products, orders...). **Đủ.** Không có query key nào sót.
- `router.invalidate()` — trigger refetch loaders (mỗi loader sẽ fail vì session revoked → guard redirect). **OK.**
- Full reload `window.location.href="/login"` — nuclear option, đảm bảo clean state. **OK.**
- **Nhận xét:** Triple-clear có phần overkill nhưng safe. Nếu muốn tối ưu, bỏ `router.invalidate()` (redundant sau `window.location`). Giữ `queryClient.clear()` phòng sau đổi sang SPA nav.

### XSS

- `user.username` render qua JSX (`{displayName}`, `{initial}`) — React auto-escape. **OK.**
- Username đi qua Prisma + không allow HTML trong schema → không có vector injection. **OK.**
- Không có `dangerouslySetInnerHTML`. **OK.**

### CSRF

- `logout` là POST server fn (TanStack Start RPC). Backend `loginAdmin` có `checkCSRFOrigin(getRequest())` (`auth.functions.ts:53`) — **nhưng `logout` KHÔNG có `checkCSRFOrigin`**. Đây là gap backend (ngoài scope review, nhưng đáng flag).
- Impact: CSRF logout (force-logout attack) — annoyance, không data loss. Thấp Severity.
- **Recommendation (backend, out of scope):** thêm `checkCSRFOrigin(getRequest())` vào `logout` + `revokeAllDevices` handler. Flag cho backend owner.

## Positive Observations

- Backend default-deny (`getCurrentUser()` đầu handler) — đúng principle.
- Audit log logout (`auth.functions.ts:85`) — compliance-ready.
- `disabled={loggingOut}` + `Loader2` spinner — UX tốt, chặn double-submit.
- Dùng `qk.session` centralized query key — DRY, tránh magic string.
- `roleLabel` Vietnamese localization — nhất quán với UI tiếng Việt.
- Comment giải thích rõ intent (cache clear, full reload, beforeLoad guard).
- File size: `user-menu.tsx` 86 LOC, `app-shell.tsx` 173 LOC — cả hai dưới 200 LOC threshold. **OK.**
- Avatar initial dynamic từ `username[0]` — tốt hơn hardcode "A".

## Spec Compliance Check

- **Avatar topbar mở dropdown đúng user:** YES — `getSession()` query → `user.username`.
- **Click "Đăng xuất" → /login:** YES — `window.location.href="/login"`.
- **Session bị revoke:** YES — `logout` server fn gọi `revokeSession(token)` + `deleteCookie`.
- **Type-safe:** YES (với note M1 về `roleLabel` type).
- **Loading/error handling:** YES — `isPending` disable + spinner, `onError` toast via sonner.
- **Pattern TanStack Query/Router + shadcn:** YES.

## Metrics

- Type Coverage: ~95% (gap: `roleLabel(role?: string)` nên là `UserRole`)
- Test Coverage: N/A (UI component, không có test file —Phase 07 sẽ cover)
- Linting Issues: 0 (visual review, không chạy ESLint)
- File sizes: all < 200 LOC

## Recommended Actions

1. (M1) Narrow `roleLabel` param type `string` → `UserRole`.
2. (Backend flag) Thêm `checkCSRFOrigin` vào `logout` + `revokeAllDevices` handler.
3. (Optional L1) Verify `logout({})` vs `logout()` signature.
4. (Optional) Phase 07 test: happy-path logout + double-click + session-null fallback.

## Unresolved Questions

- (L1) TanStack Start RPC có bắt buộc `{}` cho fn không validator không? Cần check type hoặc chạy `tsc`.
- (Backend) Có chủ ý không thêm `checkCSRFOrigin` vào `logout` không? (force-logout CSRF severity thấp nhưng nên confirm.)

---

**Verdict:** APPROVED
**Spec satisfied:** YES
**Quality:** PASS
**Critical issues:** 0
**Summary:** Logout feature sạch, secure, đúng pattern codebase. Backend default-deny + revoke + audit đảm bảo logout thực sự; UI chặn double-click, full reload đảm bảo clean state. Một note type-safety nhỏ (M1: `roleLabel` nên dùng `UserRole`) và một flag backend (CSRF trên `logout`) — không block landing.
**Issues (if any):**

- `user-menu.tsx:19,67` (M1) — `roleLabel(role?: string)` nên là `UserRole` để TS bắt role mới. Fix: `function roleLabel(role?: UserRole)`.
- `user-menu.tsx:33` (L1) — `logout({})` có thể là `logout()` nếu RPC cho phép; verify signature.
- `user-menu.tsx:36` (L2) — `router.invalidate()` redundant trước `window.location.href` full reload; giữ cũng OK.
- `auth.functions.ts:80` (backend flag, ngoài scope) — `logout` thiếu `checkCSRFOrigin` như `loginAdmin`; thêm để chặn CSRF force-logout.
