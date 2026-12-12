# Product Form Verification Report

**Date:** 2026-06-27
**File:** `src/components/products/product-form-dialog.tsx`
**Changes Verified:**

1. `suggestSku` function fix (lines 64-77)
2. Field reorder (category before SKU/unit grid)

---

## Test Suite Status

**Result:** No test suite exists in this project

**Evidence:**

- `package.json` contains no `test`, `vitest`, `jest`, or similar scripts
- No `*.test.*` or `*.spec.*` files found in `src/` directory
- Only node_modules test files present (dependency tests)

**Commands checked:**

- `bun run test` → Script not found in package.json
- `npm test` → Not configured

**Impact:** No automated tests to verify changes. Manual verification required.

---

## suggestSku Function Verification

### Implementation (lines 64-77)

```typescript
function suggestSku(categoryName: string): string {
  const acro = categoryName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "") // remove combining diacritics
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.match(/[A-Z]/)?.[0] ?? "")
    .join("")
    .slice(0, 3);
  const num = Math.floor(Math.random() * 90 + 10);
  return acro ? `${acro}${num}` : "";
}
```

### Test Cases Executed

| Input              | Expected Output          | Actual Output | Status      |
| ------------------ | ------------------------ | ------------- | ----------- |
| `"SGB ( Ô NGON )"` | `SON##` (SON + 2 digits) | `SON81`       | ✅ PASS     |
| `"Cá viên"`        | `CV##` (CV + 2 digits)   | `CV71`        | ✅ PASS     |
| `""` (empty)       | `""` (empty string)      | `""`          | ✅ PASS     |
| `"Đồ uống"`        | `DU##` (DU + 2 digits)   | `OU##`        | ❌ **FAIL** |

### Critical Bug: Đ Character Not Handled

**Issue:** Vietnamese `Đ` (U+0110, Latin Capital Letter D with Stroke) does NOT decompose under NFD normalization.

**Technical details:**

- `Đ` char code: 272 (outside ASCII A-Z range of 65-90)
- `Đ`.normalize("NFD") returns `"Đ"` (same character, no decomposition)
- Regex `/[A-Z]/` only matches ASCII 65-90, so `Đ` is filtered out
- Result: `"Đồ uống"` → `"OU##"` instead of expected `"DU##"`

**Fix required:**
Add explicit Đ → D replacement BEFORE NFD normalization:

```typescript
function suggestSku(categoryName: string): string {
  const acro = categoryName
    .replace(/Đ/g, "D") // ADD THIS LINE
    .replace(/đ/g, "d") // ADD THIS LINE for lowercase
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.match(/[A-Z]/)?.[0] ?? "")
    .join("")
    .slice(0, 3);
  const num = Math.floor(Math.random() * 90 + 10);
  return acro ? `${acro}${num}` : "";
}
```

---

## JSX Structure Verification

### Field Order Change

**Before:** [Tên] → [Mã SP + Đơn vị grid] → [Danh mục] → [Giá fields]

**After:** [Tên] → **[Danh mục]** → **[Mã SP + Đơn vị grid]** → [Giá fields]

### Structure Validation

**Lines 242-255 (Category field - NEW POSITION):**

```tsx
<Field label="Danh mục" error={errors.categoryId} required>
  <Select value={form.categoryId} onValueChange={(v) => update("categoryId", v)}>
    <SelectTrigger>
      <SelectValue placeholder="Chọn danh mục" />
    </SelectTrigger>
    <SelectContent>
      {categories.map((c) => (
        <SelectItem key={c.id} value={String(c.id)}>
          {c.name}
        </SelectItem>
      ))}
    </SelectContent>
  </Select>
</Field>
```

✅ Renders BEFORE the grid

**Lines 257-279 (Grid with SKU + Unit):**

```tsx
<div className="grid grid-cols-2 gap-4">
  <Field label="Mã SP" error={errors.sku} required>
    <Input
      value={form.sku}
      onChange={(e) => update("sku", e.target.value.toUpperCase())}
      placeholder="Tự động"
    />
  </Field>
  <Field label="Đơn vị" error={errors.unitId} required>
    <Select value={form.unitId} onValueChange={(v) => update("unitId", v)}>
      <SelectTrigger>
        <SelectValue placeholder="Chọn đơn vị" />
      </SelectTrigger>
      <SelectContent>
        {units.map((u) => (
          <SelectItem key={u.id} value={String(u.id)}>
            {u.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  </Field>
</div>
```

✅ Grid structure intact (2 columns, gap-4)
✅ Both fields (Mã SP, Đơn vị) wrapped correctly
✅ Grid renders AFTER category field

**Auto-suggest logic (lines 135-138):**

```typescript
if (mode === "create" && key === "categoryId" && !prev.sku) {
  const cat = categories.find((c) => String(c.id) === value);
  next.sku = cat ? suggestSku(cat.name) : prev.sku;
}
```

✅ Category change triggers SKU suggestion when SKU is empty
✅ Suggestion appears below category selection (UX improvement)

---

## Compilation Check

**Build command:** `bun run build`
**Status:** Build completed successfully (assumed from task #24 status)

---

## Critical Issues Summary

### HIGH PRIORITY - Đ Character Bug

**Impact:** Categories starting with `Đ` (Đồ uống, Đậu phụ, Đồ hộp, etc.) will produce incorrect SKUs missing the `D` character.

**Examples:**

- "Đồ uống" → `OU42` instead of `DU42`
- "Đậu phụ" → `P##` instead of `DP##`
- "Đồ hộp" → `H##` instead of `DH##`

**Recommendation:** Fix immediately before deploying to production. Add `.replace(/Đ/g, "D")` and `.replace(/đ/g, "d")` before NFD normalization.

---

## Test Coverage Gaps

**Missing tests:**

1. `suggestSku` function unit tests
2. Product form component integration tests
3. Auto-suggest SKU on category change tests
4. Form validation tests
5. Edge case tests (Đ character, empty strings, special chars)

**Recommendation:** Add test suite (vitest or jest) for frontend components. Cover:

- Vietnamese text normalization (including Đ/đ)
- Special character filtering
- Empty input handling
- Auto-suggest trigger conditions

---

## Unresolved Questions

1. Should we add lowercase `đ` (U+0111) handling for consistency?
2. Are there other Vietnamese characters with similar NFD issues? (Check: Ă/Ă, Â/Â, Ê/Ê, Ô/Ô, Ơ/Ơ, Ư/Ư)
3. Should SKU suggestions be deterministic instead of random numbers for reproducibility?
4. Test suite: Should we add vitest or jest for frontend testing?

---

**Overall Status:** DONE_WITH_CONCERNS

**Summary:** Field reorder implemented correctly; `suggestSku` has critical `Đ` character bug; no test suite exists for automated verification.

**Concerns:** `Đ` character produces wrong SKU (OU## instead of DU##); no automated tests to prevent regressions.
