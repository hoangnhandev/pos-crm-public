# Phase 04 — Frontend Page + Navbar Item

## Context

- Phase 03 done (server fns). Pattern route: `src/routes/ban-hang.tsx`. Navbar: `src/components/layout/app-shell.tsx` (mảng `NAV`).
- Client-call rule: fn có validator → `fn({ data: {...} })`.

## Overview

- Priority: P1. Status: pending. Effort: 8h.
- Route `/dang-bai` + form component + navbar item. Preview ảnh, mode toggle (now/schedule), loading, error per-step.

## Key insights

- Loader gọi `listBufferChannels()` (GET, bare) → populate channel select (hoặc dùng `BUFFER_CHANNEL_ID` default).
- Đọc file upload → base64 client-side (`FileReader.readAsDataURL` → strip prefix).
- Gemini ~15s + R2 + Buffer ~20-30s tổng → loading UI rõ + disable button.
- "Tạo ảnh" (gen preview) tách khỏi "Đăng" (publish) → preview = cổng duyệt.

## Requirements

- Form: 2 file input (product, template) → base64; prompt textarea; caption textarea; mode radio (Đăng ngay / Lên lịch + datetime-local); channel select; altText input.
- "Tạo ảnh": preview base64, regenerate (giữ input).
- "Đăng": gọi publishAdPost → toast success/fail (báo bước fail).
- Client size cap (~8MB/ảnh) + MIME check (png/jpg/webp).
- Navbar item `/dang-bai`.

## Architecture

```
src/routes/dang-bai.tsx                  createFileRoute, loader(listBufferChannels), component
src/components/marketing/ad-generator-form.tsx   form logic + preview + state machine (idle/generating/preview/publishing)
src/components/layout/app-shell.tsx      + NAV item
```

## Related code files

- **Create**: `src/routes/dang-bai.tsx`, `src/components/marketing/ad-generator-form.tsx`.
- **Edit**: `src/components/layout/app-shell.tsx` (+1 NAV item, icon `Megaphone` từ lucide-react).
- **Read**: `src/routes/ban-hang.tsx` (route pattern), `src/components/products/product-form-dialog.tsx` (form pattern), `src/components/ui/*` (input/textarea/button/select/tabs/sonner).

## Implementation steps

1. **app-shell.tsx**: thêm `{ to:"/dang-bai", label:"Đăng bài", icon: Megaphone }` vào `NAV` (sau "Cài đặt" hoặc trước). Import `Megaphone` từ lucide-react.
2. **ad-generator-form.tsx** (<200 dòng, tách sub-component nếu quá):
   - State: `product`/`template` {b64,mime} | `prompt` | `caption` | `mode` | `dueAt` | `channelId` | `altText` | `previewB64` | `status` (idle|generating|preview|publishing) | `error`.
   - `onFile(file)`: validate MIME + size ≤8MB → `FileReader` → set `{b64,mime}`.
   - `generate()`: `generateAdImage({data:{...}})` → set previewB64, status=preview.
   - `publish()`: `publishAdPost({data:{ imageB64:previewB64, imageMime, caption, channelId, altText, mode, dueAt }})` → toast (success: "Đã đăng/đã lên lịch"; fail: báo step từ result).
   - UI: shadcn Card + Tabs optional; 2 dropzone (hoặc Input type=file); Textarea prompt/caption/altText; RadioGroup mode + DatePicker/`datetime-local` khi schedule; Select channel; Button "Tạo ảnh" + "Đăng"; Spinner khi loading; Alert lỗi.
3. **dang-bai.tsx**:
   - `export const Route = createFileRoute("/dang-bai")({ head: () => ({ meta:[{title:"Đăng bài — NoelFoods CRM"}] }), loader: async () => ({ channels: await listBufferChannels() }), component: AdPage })`.
   - Component render header + `<AdGeneratorForm channels={data.channels} />`.
4. Typecheck + lint.

## Todo list

- [ ] app-shell.tsx +NAV Megaphone
- [ ] ad-generator-form.tsx (state machine + handlers)
- [ ] file→base64 + size/MIME cap client
- [ ] dang-bai.tsx route + loader
- [ ] preview + regenerate
- [ ] publish + toast + error per-step
- [ ] loading UI (disable + spinner)
- [ ] tsc --noEmit + eslint

## Success criteria

- `/dang-bai` render, navbar có item "Đăng bài", requireAdmin (fn chặn nếu STAFF).
- Upload → Tạo ảnh → preview → Đăng → toast. Mode "Lên lịch" hiện datetime.
- File >8MB hoặc sai MIME → chặn client + message.
- Loading rõ trong suốt gen/publish. Button disable khi đang xử lý.
- `bunx tsc --noEmit` exit 0.

## Risk assessment

| Risk                              | Severity | Mitigation                                                  |
| --------------------------------- | -------- | ----------------------------------------------------------- |
| Gen/publish 20-30s → user bấm lại | Med      | Disable button + spinner + status text                      |
| datetime-local timezone           | Med      | Convert HCM→UTC trước gửi (dueAt ISO UTC); hiển thị lại HCM |
| Base64 lớn payload chậm           | Med      | Cap 8MB; progress hint                                      |
| User quên chọn channel            | Low      | Default BUFFER_CHANNEL_ID từ loader; validate trước publish |

## Security

- requireAdmin qua server fn. Route không expose data nếu STAFF (fn throw).
- KHÔNG render base64 user input qua dangerouslySetInnerHTML (React tự escape).
- altText input → Buffer metadata (a11y).

## Next steps

- → Phase 05 (integration test + polish + docs).
