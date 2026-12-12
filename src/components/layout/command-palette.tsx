import { useEffect } from "react";
import { useNavigate } from "@tanstack/react-router";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { ArrowRight } from "lucide-react";

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { NAV_GROUPS } from "./nav-config";

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate();

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange]);

  function go(to: string) {
    onOpenChange(false);
    void navigate({ to });
  }

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-foreground/20 backdrop-blur-[1px]" />
        {/* Instant open/close — keyboard-initiated command palette must never animate */}
        <DialogPrimitive.Content
          aria-label="Điều hướng nhanh"
          className="fixed left-1/2 top-[18%] z-50 w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-lg focus:outline-none"
        >
          <DialogPrimitive.Title className="sr-only">
            Tìm nhanh &amp; điều hướng
          </DialogPrimitive.Title>
          <DialogPrimitive.Description className="sr-only">
            Chọn trang hoặc thao tác để chuyển nhanh
          </DialogPrimitive.Description>
          <Command className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-muted-foreground [&_[cmdk-input-wrapper]]:border-b [&_[cmdk-input-wrapper]]:border-border [&_[cmdk-input]]:h-11">
            <CommandInput placeholder="Tìm trang hoặc thao tác nhanh…" />
            <CommandList className="max-h-[340px] p-1.5">
              <CommandEmpty className="py-8 text-center text-sm text-muted-foreground">
                Không tìm thấy kết quả phù hợp.
              </CommandEmpty>
              <CommandGroup heading="Điều hướng">
                {NAV_GROUPS.flatMap((g) => g.items).map((item) => {
                  const Icon = item.icon;
                  return (
                    <CommandItem
                      key={item.to}
                      value={`${item.label} ${item.to}`}
                      onSelect={() => go(item.to)}
                      className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm"
                    >
                      <div className="flex items-center gap-2.5">
                        <Icon className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                        <span>{item.label}</span>
                      </div>
                      <ArrowRight
                        className="h-3.5 w-3.5 text-muted-foreground/60"
                        aria-hidden="true"
                      />
                    </CommandItem>
                  );
                })}
              </CommandGroup>
              <CommandGroup heading="Thao tác nhanh">
                <CommandItem
                  value="Tạo đơn hàng mới POS bán hàng F9"
                  onSelect={() => go("/ban-hang")}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm"
                >
                  <span>Tạo đơn bán hàng tại quầy</span>
                  <span className="text-xs text-muted-foreground">Bán hàng</span>
                </CommandItem>
                <CommandItem
                  value="Xem đơn web chờ xác nhận"
                  onSelect={() => go("/don-hang")}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm"
                >
                  <span>Kiểm tra đơn hàng mới</span>
                  <span className="text-xs text-muted-foreground">Đơn hàng</span>
                </CommandItem>
                <CommandItem
                  value="Nhập kho kiểm kê tồn kho"
                  onSelect={() => go("/ton-kho")}
                  className="flex cursor-pointer items-center justify-between rounded-md px-2.5 py-2 text-sm"
                >
                  <span>Kiểm tra tồn kho &amp; nhập hàng</span>
                  <span className="text-xs text-muted-foreground">Tồn kho</span>
                </CommandItem>
              </CommandGroup>
            </CommandList>
          </Command>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
