# Phase 01 — User Menu Dropdown + Logout

## Overview

- Priority: High
- Status: ✅ Complete
- Thêm dropdown menu ở topbar `AppShell`: hiển thị username thật + nút "Đăng xuất"

## Context

- `logout()` server fn đã có: `src/lib/auth.functions.ts:80` (POST, revoke session + xóa cookie + audit)
- `getSession()` server fn đã có: `src/lib/auth.functions.ts:73` (GET, trả `{ user: SafeUser | null }`)
- `SafeUser` = `Omit<User, "passwordHash">` → có `id, username, role, createdAt`
- `UserRole` enum: `ADMIN | STAFF`
- Root guard `__root.tsx:93` redirect `/login` khi không session → logout xong router tự điều hướng
- Avatar "Admin" tĩnh hiện tại: `app-shell.tsx:161-166`

## Requirements

**Functional:**

- Click avatar → mở dropdown
- Dropdown header: username thật + role label (ADMIN→"Quản trị", STAFF→"Nhân viên")
- Item "Đăng xuất" (icon LogOut) → gọi `logout()` → về `/login`
- Loading state: nút disabled + spinner khi đang logout
- Error: toast (sonner) nếu logout thất bại

**Non-functional:**

- Tuân thủ dev rule: file < 200 dòng → tách `UserMenu` riêng
- Giữ style avatar gradient orange hiện tại

## Implementation Steps

### 1. Thêm session query key

`src/lib/query-keys.ts` — thêm:

```ts
session: ["session"] as const,
```

### 2. Tạo `src/components/layout/user-menu.tsx`

- Import: `useQuery`, `useMutation`, `useQueryClient` từ `@tanstack/react-query`; `useNavigate` từ router; `logout`, `getSession` từ `@/lib/auth.functions`; `qk` từ `@/lib/query-keys`; `DropdownMenu*`, `Avatar*` từ shadcn; `LogOut` từ lucide; `toast` từ sonner
- `useQuery({ queryKey: qk.session, queryFn: getSession })` → lấy user
- `useMutation` gọi `logout({})`:
  - onSuccess: `queryClient.clear()`, `router.invalidate()`, `navigate({ to: "/login" })`
  - onError: `toast.error(...)`
- Role label helper: `ADMIN → "Quản trị"`, fallback `"Nhân viên"`
- Render: DropdownMenu trigger = avatar gradient (giữ block hiện tại), content = header + Separator + item "Đăng xuất"
- Avatar fallback = chữ cái đầu username (uppercase)
- Đang logout: nút disabled + Loader2 spinner

### 3. Sửa `src/components/layout/app-shell.tsx`

- Xóa block avatar tĩnh dòng 161-166
- Thay bằng `<UserMenu />`
- Thêm import `import { UserMenu } from "./user-menu"`

## Todo

- [ ] Thêm `session` query key
- [ ] Tạo `user-menu.tsx`
- [ ] Thay avatar trong `app-shell.tsx`
- [ ] Build check (`bun run build` hoặc typecheck)
- [ ] Lint check (`bun run lint`)

## Success Criteria

- Avatar topbar → dropdown đúng user
- Logout → `/login`, không còn session
- Build + lint pass, không có type error

## Risk

- `getSession` trả null khi dropdown mở (race) → fallback an toàn "Tài khoản"
- Logout race với query khác → `queryClient.clear()` xóa hết cache, an toàn
