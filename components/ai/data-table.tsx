"use client";

import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Download,
  Table as TableIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { cn } from "@/lib/utils";

export function DataTable({
  title,
  caption,
  columns,
  rows,
  className,
  compact = false,
  highlightFirstColumn = false,
}: {
  title?: string;
  caption?: string;
  columns: string[];
  rows: string[][];
  className?: string;
  compact?: boolean;
  highlightFirstColumn?: boolean;
}) {
  const [sort, setSort] = useState<{ index: number; direction: "asc" | "desc" } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);

  const sorted = useMemo(() => {
    if (!sort) return rows;
    const copy = [...rows];
    copy.sort((a, b) => {
      const left = a[sort.index] ?? "";
      const right = b[sort.index] ?? "";
      const leftNumber = Number(left.replace(/[$,%\s]/g, ""));
      const rightNumber = Number(right.replace(/[$,%\s]/g, ""));
      const numeric =
        Number.isFinite(leftNumber) &&
        Number.isFinite(rightNumber) &&
        left.trim() !== "" &&
        right.trim() !== "";
      const result = numeric
        ? leftNumber - rightNumber
        : left.localeCompare(right, undefined, { numeric: true });
      return sort.direction === "asc" ? result : -result;
    });
    return copy;
  }, [rows, sort]);

  function toggleSort(index: number) {
    setSort((current) => {
      if (!current || current.index !== index) {
        return { index, direction: "asc" };
      }
      if (current.direction === "asc") return { index, direction: "desc" };
      return null;
    });
  }

  function tsv() {
    return [columns, ...rows]
      .map((row) => row.map((cell) => cell.replace(/\t/g, " ")).join("\t"))
      .join("\n");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(tsv());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard can be unavailable in insecure contexts.
    }
  }

  function download() {
    const csv = [columns, ...rows]
      .map((row) =>
        row
          .map((cell) => `"${cell.replace(/"/g, '""')}"`)
          .join(","),
      )
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(title || "table").toLowerCase().replace(/[^a-z0-9]+/g, "-")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div
      className={cn(
        "not-prose overflow-hidden rounded-xl border bg-card shadow-xs/5",
        className,
      )}
      data-slot="data-table"
    >
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <TableIcon aria-hidden="true" className="size-3.5 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-medium text-foreground">
            {title || "Data table"}
          </p>
          {caption ? (
            <p className="truncate text-[11px] text-muted-foreground">{caption}</p>
          ) : null}
        </div>
        <span className="font-mono text-[10px] text-muted-foreground">
          {rows.length}×{columns.length}
        </span>
        <Button
          aria-label={copied ? "Copied" : "Copy as TSV"}
          className="size-7 text-muted-foreground"
          onClick={copy}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
        <Button
          aria-label="Download CSV"
          className="size-7 text-muted-foreground"
          onClick={download}
          size="icon-xs"
          type="button"
          variant="ghost"
        >
          <Download aria-hidden="true" />
        </Button>
      </div>
      <div className={cn("overflow-x-auto", compact && "text-[12px]")}>
        <Table>
          <TableHeader>
            <TableRow>
              {columns.map((column, index) => (
                <TableHead
                  className={cn(
                    "whitespace-normal align-top",
                    index === 0 && highlightFirstColumn && "text-foreground",
                  )}
                  key={`${column}-${index}`}
                  scope="col"
                >
                  <button
                    className="inline-flex items-center gap-1 rounded-sm text-left outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => toggleSort(index)}
                    type="button"
                  >
                    {column}
                    {sort?.index === index ? (
                      sort.direction === "asc" ? (
                        <ArrowUp aria-hidden="true" className="size-3" />
                      ) : (
                        <ArrowDown aria-hidden="true" className="size-3" />
                      )
                    ) : null}
                  </button>
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((row, rowIndex) => (
              <TableRow key={rowIndex}>
                {columns.map((_, columnIndex) => (
                  <TableCell
                    className={cn(
                      "whitespace-normal align-top text-[13px] leading-relaxed",
                      columnIndex === 0 && highlightFirstColumn && "font-medium text-foreground",
                    )}
                    key={columnIndex}
                  >
                    {row[columnIndex] ?? "—"}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
