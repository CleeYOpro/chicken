"use client";

import { useState } from "react";
import type { DateRange } from "react-day-picker";
import { CalendarRange, Check, ChevronDown, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { RANGE_PRESETS } from "@/lib/domain/events";
import { formatShortDayKey } from "@/lib/format";
import { cn } from "@/lib/utils";

export type PresetId = (typeof RANGE_PRESETS)[number]["id"];
export type RangeSelection = { preset: PresetId } | { fromKey: string; toKey: string };

export function rangeLabel(r: RangeSelection): string {
  if ("preset" in r) return RANGE_PRESETS.find((p) => p.id === r.preset)?.label ?? r.preset;
  return r.fromKey === r.toKey ? formatShortDayKey(r.fromKey) : `${formatShortDayKey(r.fromKey)} – ${formatShortDayKey(r.toKey)}`;
}

function dateToKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function keyToDate(key: string) {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

/** Date-range control: preset rows plus a custom range on a calendar. */
export function RangePicker({ value, onChange }: { value: RangeSelection; onChange: (r: RangeSelection) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange | undefined>(
    "fromKey" in value ? { from: keyToDate(value.fromKey), to: keyToDate(value.toKey) } : undefined,
  );
  const [today] = useState(() => new Date());
  const earliest = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 89);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="secondary" size="sm" className="gap-2 rounded-full">
          <CalendarRange className="text-muted-foreground" />
          {rangeLabel(value)}
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <div className="flex flex-col sm:flex-row">
          <ul className="flex flex-col border-b p-1 sm:w-44 sm:border-r sm:border-b-0" role="listbox" aria-label="Preset ranges">
            {RANGE_PRESETS.map((p) => {
              const selected = "preset" in value && value.preset === p.id;
              return (
                <li key={p.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={selected}
                    onClick={() => {
                      onChange({ preset: p.id });
                      setOpen(false);
                    }}
                    className={cn(
                      "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-accent",
                      selected && "font-medium",
                    )}
                  >
                    <Check className={cn("size-4", selected ? "opacity-100" : "opacity-0")} strokeWidth={2.5} />
                    {p.label}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="p-2">
            <Calendar
              mode="range"
              selected={draft}
              onSelect={setDraft}
              numberOfMonths={1}
              disabled={{ before: earliest, after: today }}
              defaultMonth={draft?.from ?? today}
              className="bg-transparent"
            />
            <div className="flex items-center justify-between gap-2 border-t px-1 pt-2">
              <span className="text-xs text-muted-foreground">Custom range · up to 90 days</span>
              <Button
                size="sm"
                disabled={!draft?.from}
                onClick={() => {
                  if (!draft?.from) return;
                  onChange({ fromKey: dateToKey(draft.from), toKey: dateToKey(draft.to ?? draft.from) });
                  setOpen(false);
                }}
              >
                Apply
              </Button>
            </div>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export interface FilterOption {
  value: string;
  label: string;
  group?: string;
}

/** Multi-select dimension filter. An empty selection means "all". */
export function MultiSelectFilter({
  label,
  icon: Icon,
  options,
  selected,
  onChange,
}: {
  label: string;
  icon: LucideIcon;
  options: FilterOption[];
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const groups = [...new Set(options.map((o) => o.group ?? ""))];
  const summary =
    selected.length === 0
      ? `All ${label.toLowerCase()}`
      : selected.length === 1
        ? (options.find((o) => o.value === selected[0])?.label ?? selected[0])
        : `${selected.length} ${label.toLowerCase()}`;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="secondary" size="sm" className={cn("gap-2 rounded-full", selected.length > 0 && "ring-1 ring-primary/60")}>
          <Icon className="text-muted-foreground" />
          {summary}
          <ChevronDown className="text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-80 w-60 overflow-y-auto">
        {groups.map((g, gi) => (
          <div key={g || gi}>
            {gi > 0 && <DropdownMenuSeparator />}
            {g && <DropdownMenuLabel className="text-xs text-muted-foreground">{g}</DropdownMenuLabel>}
            {options
              .filter((o) => (o.group ?? "") === g)
              .map((o) => (
                <DropdownMenuCheckboxItem
                  key={o.value}
                  checked={selected.includes(o.value)}
                  onSelect={(e) => e.preventDefault()}
                  onCheckedChange={(checked) =>
                    onChange(checked ? [...selected, o.value] : selected.filter((v) => v !== o.value))
                  }
                >
                  {o.label}
                </DropdownMenuCheckboxItem>
              ))}
          </div>
        ))}
        {selected.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => onChange([])}>Clear selection</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
