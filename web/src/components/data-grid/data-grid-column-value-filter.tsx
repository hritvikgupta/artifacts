import type { CellData, Column, RowData } from "@tanstack/react-table";
import { SearchIcon } from "lucide-react";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { DataGridFeatures } from "@/lib/data-grid-features";
import { getColumnValueOptions } from "@/lib/data-grid-filters";
import type { FilterValue } from "@/lib/data-grid-types";
import { cn } from "@/lib/utils";

/** The most values the list draws at once; a search narrows the rest. */
const SHOWN = 500;

interface DataGridColumnValueFilterProps<TData extends RowData, TValue extends CellData> {
  column: Column<DataGridFeatures, TData, TValue>;
  /** Called after Apply or Clear, so the column's menu can close. */
  onDone: () => void;
}

/**
 * "Filter by values" in a column's menu, as a spreadsheet has it: the column's distinct values with
 * how many rows hold each, a search, Select all, and Apply. Applying keeps the rows whose value is
 * ticked (the filter `isAnyOf`, which the Filter menu shows and edits too); ticking every value
 * takes the column's filter off. It sits inside the menu, so its keys stay out of the menu's
 * keyboard handling (type-ahead, arrows), Escape aside.
 */
export function DataGridColumnValueFilter<TData extends RowData, TValue extends CellData>({
  column,
  onDone,
}: DataGridColumnValueFilterProps<TData, TValue>) {
  const options = React.useMemo(() => getColumnValueOptions(column), [column]);
  const current = column.table.atoms.columnFilters
    .get()
    .find((filter) => filter.id === column.id)?.value as FilterValue | undefined;

  // Ticked: the values the column's own values filter keeps, or every value.
  const [selected, setSelected] = React.useState<Set<string>>(() => {
    const all = options.map((option) => option.value);
    const listed = Array.isArray(current?.value) ? current.value.map(String) : null;
    if (current?.operator === "isAnyOf" && listed) return new Set(listed);
    if (current?.operator === "isNoneOf" && listed) return new Set(all.filter((value) => !listed.includes(value)));
    return new Set(all);
  });
  const [query, setQuery] = React.useState("");

  const shown = React.useMemo(() => {
    const words = query.trim().toLowerCase();
    return words ? options.filter((option) => option.label.toLowerCase().includes(words)) : options;
  }, [options, query]);
  const shownTicked = shown.filter((option) => selected.has(option.value)).length;
  const allShownTicked = shown.length > 0 && shownTicked === shown.length;

  const toggle = (value: string, on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(value);
      else next.delete(value);
      return next;
    });

  const toggleShown = (on: boolean) =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const option of shown) {
        if (on) next.add(option.value);
        else next.delete(option.value);
      }
      return next;
    });

  const apply = () => {
    const keepAll = options.every((option) => selected.has(option.value));
    column.table.setColumnFilters((prev) => [
      ...prev.filter((filter) => filter.id !== column.id),
      ...(keepAll
        ? []
        : [{ id: column.id, value: { operator: "isAnyOf", value: [...selected] } satisfies FilterValue }]),
    ]);
    onDone();
  };

  const clear = () => {
    column.table.setColumnFilters((prev) => prev.filter((filter) => filter.id !== column.id));
    onDone();
  };

  return (
    <div
      data-slot="grid-column-value-filter"
      className="flex flex-col gap-1.5 px-1 pt-1 pb-1.5"
      // The menu's own keys (type-ahead, arrows, Space) would act on its items; keep them here.
      onKeyDown={(event) => {
        if (event.key !== "Escape" && event.key !== "Tab") event.stopPropagation();
      }}
    >
      <div className="flex h-6 items-center justify-between px-1">
        <span className="text-xs font-medium text-muted-foreground">Filter by values</span>
        {current && (
          <button
            type="button"
            onClick={clear}
            className="rounded-sm px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            Clear filter
          </button>
        )}
      </div>
      <label className="flex h-8 items-center gap-2 rounded-md border border-input bg-transparent px-2 focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30 dark:bg-input/30">
        <SearchIcon className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && selected.size > 0) apply();
          }}
          placeholder="Search values"
          aria-label={`Search the values of ${column.columnDef.meta?.label ?? column.id}`}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground [&::-webkit-search-cancel-button]:hidden"
        />
      </label>
      <div className="flex flex-col rounded-md border border-input">
        {shown.length > 0 && (
          <label className="flex h-8 cursor-pointer items-center gap-2.5 border-b border-input px-2.5 text-sm hover:bg-accent/50">
            <Checkbox
              checked={allShownTicked}
              indeterminate={shownTicked > 0 && !allShownTicked}
              onCheckedChange={(on) => toggleShown(on)}
            />
            <span className="font-medium">{query.trim() ? "Select all results" : "Select all"}</span>
          </label>
        )}
        <div className="max-h-56 overflow-y-auto py-0.5" role="group" aria-label="Values">
          {shown.length === 0 ? (
            <p className="px-2.5 py-3 text-center text-sm text-muted-foreground">No values match.</p>
          ) : (
            shown.slice(0, SHOWN).map((option) => (
              <label
                key={option.value}
                className="flex h-8 cursor-pointer items-center gap-2.5 px-2.5 text-sm hover:bg-accent/50"
              >
                <Checkbox
                  checked={selected.has(option.value)}
                  onCheckedChange={(on) => toggle(option.value, on)}
                />
                <span className={cn("min-w-0 flex-1 truncate", option.value === "" && "text-muted-foreground italic")}>
                  {option.label}
                </span>
                <span className="font-mono text-xs text-muted-foreground tabular-nums">{option.count}</span>
              </label>
            ))
          )}
          {shown.length > SHOWN && (
            <p className="px-2.5 py-2 text-xs text-muted-foreground">
              Showing {SHOWN} of {shown.length}. Search to find the rest.
            </p>
          )}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
        <span className="text-xs text-muted-foreground tabular-nums">
          {selected.size} of {options.length} selected
        </span>
        <div className="flex gap-1.5">
          <Button type="button" size="sm" variant="ghost" className="h-7 px-2.5" onClick={onDone}>
            Cancel
          </Button>
          <Button type="button" size="sm" className="h-7 px-3" disabled={selected.size === 0} onClick={apply}>
            Apply
          </Button>
        </div>
      </div>
    </div>
  );
}
