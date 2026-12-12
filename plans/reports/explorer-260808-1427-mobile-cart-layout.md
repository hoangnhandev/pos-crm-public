---
type: scout-report
scope: landing cart mobile layout
date: 2026-08-08
---

# Mobile Cart Layout Scout Report

## Summary

`CartItemRow` is a single, unresponsive horizontal flex row. At phone widths its fixed children alone require more width than the cart card provides, so the product-information flex item collapses or the row overflows. The quantity and remove controls also miss a robust touch-target size and lack visible keyboard focus styling.

## Relevant Files

- `landing/components/cart-item-row.tsx` — all item content, quantity controls, price, and remove control are one fixed horizontal row.
- `landing/app/gio-hang/page.tsx` — gives the page 16px side padding and the item-list card another 16px horizontal padding; it otherwise does not adapt the row.
- `landing/components/ui/button.tsx` — confirms the shared button component has no focus-visible ring; the cart row uses raw buttons.

## Findings

1. **Overflow at mobile widths** — `cart-item-row.tsx:18` has five direct flex children and `gap-4`. Fixed-width content is approximately image 64px + quantity group 80px + line total 96px + remove icon 16px + four 16px gaps = 320px, before allowing any product information. On a 320px viewport, the page/card paddings leave only 256px for this row. Long names make it worse because the information flex item (`:27`) does not have `min-w-0`.
2. **Controls are too small for touch** — increment/decrement are 32×32 (`:36`, `:44`) and remove has only the icon’s visual 16×16 footprint (`:56`). Make each interactive target at least 40–44px square.
3. **No explicit focus-visible treatment** — raw cart buttons only specify hover styles. Add a consistent `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2` treatment; preserve existing `aria-label`s.
4. **Quantity has no grouping context** — the quantity value is visible but is not announced as a grouped quantity control. A labeled `role="group"` (e.g., `aria-label={`Số lượng ${item.name}`}`) gives assistive technology context while retaining the individual button labels.

## Minimal Responsive Structure

Keep the desktop row if desired, but use a phone-first grid/stack through `sm`, then switch to the existing flex layout at `sm` or `md`:

```text
mobile row (grid: 64px minmax(0, 1fr) 44px)
[image] [name + unit price, min-w-0] [44px remove]
[full-width actions: quantity group            line total]

sm+ row
[image] [name/unit] [quantity] [line total] [remove]
```

Implementation details: use `min-w-0` and `break-words` (or line-clamp only if truncation is intentional) on the info block; move quantity and total into a full-width, wrapping actions area below the title on mobile; make the total `whitespace-nowrap`; and use `flex-wrap`/a vertical fallback in that actions area for exceptionally narrow devices or very large totals. The parent page can remain `max-w-3xl px-4`; no horizontal scroll wrapper is needed once the row reflows.

## Unresolved Questions

- None for the layout fix. Product name truncation is a product-design choice; wrapping to two lines is the safest default for commerce.
