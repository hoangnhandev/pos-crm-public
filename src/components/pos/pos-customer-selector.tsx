import { useState } from "react";
import { User, UserRound, Phone, ChevronsUpDown, Check } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import type { CustomerDTO } from "@/lib/types";

const WALKIN_NAME = "Khách lẻ";

export function POSCustomerSelector({
  customers,
  value,
  onChange,
}: {
  customers: CustomerDTO[];
  value: CustomerDTO | undefined;
  onChange: (c: CustomerDTO) => void;
}) {
  const [open, setOpen] = useState(false);
  const isWalkIn = value?.name === WALKIN_NAME;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Chọn khách hàng"
          className="flex h-11 w-full cursor-pointer items-center gap-2.5 rounded-lg border border-border bg-background px-3 text-left transition-colors duration-150 hover:border-primary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
            {isWalkIn ? (
              <UserRound className="h-4 w-4" aria-hidden="true" />
            ) : (
              <User className="h-4 w-4" aria-hidden="true" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-foreground">{value?.name ?? "—"}</p>
            {value?.phone ? (
              <p className="flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
                <Phone className="h-3 w-3" aria-hidden="true" />
                {value.phone}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Khách mua tại quầy</p>
            )}
          </div>
          <ChevronsUpDown
            className="h-4 w-4 flex-shrink-0 text-muted-foreground"
            aria-hidden="true"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[340px] max-w-[90vw] p-0" align="start">
        <Command>
          <CommandInput placeholder="Tìm khách hàng theo tên hoặc SĐT…" />
          <CommandList>
            <CommandEmpty>Không tìm thấy khách hàng</CommandEmpty>
            <CommandGroup>
              {customers.map((c) => (
                <CommandItem
                  key={c.id}
                  value={`${c.name} ${c.phone ?? ""}`}
                  onSelect={() => {
                    onChange(c);
                    setOpen(false);
                  }}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{c.name}</p>
                      {c.phone && (
                        <p className="text-xs text-muted-foreground tabular-nums">{c.phone}</p>
                      )}
                    </div>
                    {value?.id === c.id && (
                      <Check className="h-4 w-4 flex-shrink-0 text-primary" aria-hidden="true" />
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
