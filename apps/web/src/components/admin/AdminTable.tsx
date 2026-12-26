"use client";

import * as React from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TablePagination,
  TableSortLabel,
  Paper,
  Skeleton,
  Typography,
} from "@mui/material";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import { useTranslations } from "next-intl";
import type { AdminFieldConfig } from "@project/shared";

/** Safely convert unknown to string for display - avoids no-base-to-string for objects */
function toDisplayString(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "object") return JSON.stringify(val);
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  if (typeof val === "symbol") return val.toString();
  if (typeof val === "bigint") return String(val);
  return "";
}

export interface AdminTableProps {
  data: Record<string, unknown>[];
  columns: AdminFieldConfig[];
  isLoading: boolean;
  selectedId: string | null;
  onRowSelect: (id: string) => void;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  sortField: string | null;
  sortDirection: "asc" | "desc";
  onSortChange: (field: string | null, direction: "asc" | "desc") => void;
}

/**
 * Format a cell value based on field type.
 */
function formatCellValue(
  value: unknown,
  field: AdminFieldConfig,
  t: (key: string) => string,
): React.ReactNode {
  if (value === null || value === undefined) {
    return (
      <Typography color="text.secondary" variant="body2">
        {t("noData")}
      </Typography>
    );
  }

  switch (field.type) {
    case "boolean": {
      const checked = Boolean(value);
      return checked ? (
        <CheckIcon color="success" fontSize="small" titleAccess={t("yes")} />
      ) : (
        <CloseIcon color="error" fontSize="small" titleAccess={t("no")} />
      );
    }

    case "date":
      // The kit sends a date as its ISO string (a number is a time in ms)
      if (typeof value === "string" || typeof value === "number") {
        return new Date(value).toLocaleString();
      }
      return toDisplayString(value);

    case "json":
      return (
        <Typography
          variant="body2"
          sx={{
            maxWidth: 200,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {toDisplayString(value)}
        </Typography>
      );

    case "string": {
      // Truncate long strings
      const strValue = toDisplayString(value);
      if (strValue.length > 50) {
        return (
          <Typography
            variant="body2"
            sx={{
              maxWidth: 200,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
            title={strValue}
          >
            {strValue}
          </Typography>
        );
      }
      return strValue;
    }

    case "enum":
    case "number":
    case "relation":
    default:
      return toDisplayString(value);
  }
}

/**
 * Admin data table with sorting and pagination.
 */
export function AdminTable({
  data,
  columns,
  isLoading,
  selectedId,
  onRowSelect,
  page,
  pageSize,
  total,
  onPageChange,
  onPageSizeChange,
  sortField,
  sortDirection,
  onSortChange,
}: AdminTableProps): React.ReactElement {
  const t = useTranslations("Common");
  const tAdmin = useTranslations("Admin");

  const handleSort = (field: string) => {
    if (sortField === field) {
      // Toggle direction
      onSortChange(field, sortDirection === "asc" ? "desc" : "asc");
    } else {
      // New field, default to ascending
      onSortChange(field, "asc");
    }
  };

  const handleChangePage = (_event: unknown, newPage: number) => {
    // MUI uses 0-indexed pages
    onPageChange(newPage + 1);
  };

  // Loading skeleton
  if (isLoading && data.length === 0) {
    return (
      <Paper sx={{ width: "100%", overflow: "hidden" }}>
        <TableContainer>
          <Table size="small">
            <TableHead>
              <TableRow>
                {columns.map((col) => (
                  <TableCell key={col.name}>
                    <Skeleton variant="text" width={80} />
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {[1, 2, 3, 4, 5].map((i) => (
                <TableRow key={i}>
                  {columns.map((col) => (
                    <TableCell key={col.name}>
                      <Skeleton variant="text" />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>
    );
  }

  // Empty state
  if (!isLoading && data.length === 0) {
    return (
      <Paper sx={{ width: "100%", p: 4, textAlign: "center" }}>
        <Typography color="text.secondary">{tAdmin("noEntries")}</Typography>
      </Paper>
    );
  }

  return (
    <Paper sx={{ width: "100%", overflow: "hidden", display: "flex", flexDirection: "column" }}>
      <TableContainer sx={{ flex: 1 }}>
        <Table size="small" stickyHeader>
          <TableHead>
            <TableRow>
              {columns.map((col) => (
                <TableCell
                  key={col.name}
                  sortDirection={sortField === col.name ? sortDirection : false}
                  sx={{
                    fontWeight: 600,
                    bgcolor: "background.paper",
                  }}
                >
                  {col.sortable ? (
                    <TableSortLabel
                      active={sortField === col.name}
                      direction={sortField === col.name ? sortDirection : "asc"}
                      onClick={(): void => {
                        handleSort(col.name);
                      }}
                    >
                      {col.label}
                    </TableSortLabel>
                  ) : (
                    col.label
                  )}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {data.map((row) => {
              // The kit's rows carry their id as a string
              const id = toDisplayString(row.id);
              const isSelected = selectedId === id;
              return (
                <TableRow
                  key={id}
                  hover
                  onClick={(): void => {
                    onRowSelect(id);
                  }}
                  // the keyboard's way to a row: Tab, then Enter or Space
                  tabIndex={0}
                  onKeyDown={(event): void => {
                    if (event.key !== "Enter" && event.key !== " ") return;
                    // or Space scrolls the page
                    event.preventDefault();
                    onRowSelect(id);
                  }}
                  selected={isSelected}
                  aria-selected={isSelected}
                  sx={{
                    cursor: "pointer",
                    "&.Mui-selected": {
                      bgcolor: "action.selected",
                    },
                    "&.Mui-selected:hover": {
                      bgcolor: "action.selected",
                    },
                  }}
                >
                  {columns.map((col) => (
                    <TableCell key={col.name}>{formatCellValue(row[col.name], col, t)}</TableCell>
                  ))}
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {/* MUI uses 0-indexed pages */}
      <TablePagination
        component="div"
        count={total}
        page={page - 1}
        onPageChange={handleChangePage}
        rowsPerPage={pageSize}
        rowsPerPageOptions={[10, 20, 50]}
        onRowsPerPageChange={(event): void => {
          onPageSizeChange(Number(event.target.value));
        }}
        labelRowsPerPage={tAdmin("rowsPerPage")}
        sx={{ borderTop: 1, borderColor: "divider" }}
      />
    </Paper>
  );
}
