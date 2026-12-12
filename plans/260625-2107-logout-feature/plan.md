# Plan: Thêm tính năng Logout

## Tổng quan

Thêm UI đăng xuất cho NoelFoods CRM. **Backend đã hoàn chỉnh 100%** (`logout`, `revokeAllDevices`, `getSession` server fns), chỉ thiếu phần UI.

## Phạm vi (chốt với user)

- ✅ Nút **Đăng xuất** trong user menu dropdown (topbar `AppShell`)
- ✅ Hiển thị **username thật** từ session (thay avatar "Admin" hardcode)
- ❌ Bỏ qua "Đăng xuất mọi thiết bị" (YAGNI — user không yêu cầu)

## Kiến trúc

- **User info:** `getSession()` (GET server fn) qua TanStack Query trong `UserMenu`
- **Logout:** `useMutation` gọi `logout({})` → `queryClient.clear()` + `router.invalidate()` → router guard tự redirect `/login`
- **Modularization:** Tách `UserMenu` component riêng → giữ `app-shell.tsx` < 200 dòng (dev rule)

## Phases

| Phase                            | File                             | Trạng thái  |
| -------------------------------- | -------------------------------- | ----------- |
| 01 — User menu dropdown + logout | `phase-01-user-menu-dropdown.md` | ✅ Complete |

## Files

**Sửa:**

- `src/lib/query-keys.ts` — thêm `session` key
- `src/components/layout/app-shell.tsx` — thay avatar tĩnh bằng `<UserMenu />`

**Tạo:**

- `src/components/layout/user-menu.tsx` — dropdown + session query + logout mutation

**Không động (backend đã sẵn):**

- `src/lib/auth.functions.ts`, `src/server/auth-service.server.ts`, `src/server/cookies.server.ts`

## Success Criteria

- Click avatar topbar → dropdown hiện username + role + "Đăng xuất"
- Click "Đăng xuất" → session bị revoke, cookie xóa, redirect `/login`
- `/login` không render `AppShell` (đã đúng)
- Build + lint pass
