/**
 * Backend port of the data-table view logic in
 * apps/ui2/src/components/Editor/plugins/DataTable/view.ts.
 *
 * The static shared-note page renders a data table exactly as its owner sees it,
 * so we apply the persisted filters + sort to the stored rows here (the rows are
 * always stored in insertion order; sort/filter are a view concern). Kept pure —
 * no Prisma, no I/O — so it mirrors the frontend behaviour line for line.
 */
import {
  DataTableCellValue,
  DataTableColumn,
  DataTableFilter,
  DataTableRow,
  DataTableSort,
} from '../data-tables/data-table.types';

export interface ResolvedSelectOption {
  /** The value stored in cells: a Dropdown option id, or the literal string. */
  value: string;
  label: string;
  /** Mantine color token (dropdown-backed options only). */
  color?: string;
}

/** A column with its select options resolved (from a linked Dropdown or its own `options`). */
export interface ResolvedColumn extends DataTableColumn {
  resolvedOptions?: ResolvedSelectOption[];
}

export const isEmptyValue = (value: DataTableCellValue | undefined): boolean =>
  value === null || value === undefined || value === '';

/**
 * The visible text of a cell value. Text cells store TipTap HTML (rich text), so
 * sorting/filtering must compare what the user sees, not the markup. Plain
 * strings and numbers pass through unchanged.
 */
export const toPlainText = (value: DataTableCellValue | undefined): string => {
  if (isEmptyValue(value)) return '';
  const raw = String(value);
  if (!raw.startsWith('<')) return raw;
  return raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
};

const selectOrder = (column: ResolvedColumn): string[] =>
  column.resolvedOptions?.map((option) => option.value) ?? column.options ?? [];

/** The label a select cell displays (= the raw value for custom options). */
export const resolveSelectLabel = (
  value: DataTableCellValue | undefined,
  column: ResolvedColumn,
): string => {
  if (isEmptyValue(value)) return '';
  const option = column.resolvedOptions?.find((o) => o.value === String(value));
  return option ? option.label : toPlainText(value);
};

const toComparable = (
  value: DataTableCellValue | undefined,
  column: ResolvedColumn,
): number | string | null => {
  if (isEmptyValue(value)) return null;
  switch (column.type) {
    case 'number': {
      const n = Number(value);
      return Number.isFinite(n) ? n : null;
    }
    case 'date': {
      const t = Date.parse(String(value));
      return Number.isNaN(t) ? null : t;
    }
    case 'select': {
      const order = selectOrder(column);
      if (order.length > 0) {
        const index = order.indexOf(String(value));
        return index === -1 ? order.length : index;
      }
      return resolveSelectLabel(value, column).toLowerCase();
    }
    default:
      return toPlainText(value).toLowerCase();
  }
};

const compareValues = (
  a: DataTableCellValue | undefined,
  b: DataTableCellValue | undefined,
  column: ResolvedColumn,
): number => {
  const ca = toComparable(a, column);
  const cb = toComparable(b, column);
  if (ca === null && cb === null) return 0;
  if (ca === null) return 1;
  if (cb === null) return -1;
  if (typeof ca === 'number' && typeof cb === 'number') return ca - cb;
  return String(ca).localeCompare(String(cb));
};

const matchesFilter = (
  value: DataTableCellValue | undefined,
  filter: DataTableFilter,
  column: ResolvedColumn,
): boolean => {
  switch (filter.op) {
    case 'isEmpty':
      return isEmptyValue(value);
    case 'isNotEmpty':
      return !isEmptyValue(value);
    default:
      break;
  }

  if (isEmptyValue(filter.value)) return true;
  if (isEmptyValue(value)) return false;

  if (filter.op === 'contains') {
    return toPlainText(value)
      .toLowerCase()
      .includes(String(filter.value).toLowerCase());
  }

  if (column.type === 'select') {
    const equal = String(value) === String(filter.value);
    if (filter.op === 'equals') return equal;
    if (filter.op === 'notEquals') return !equal;
    return true;
  }

  const cell = toComparable(value, column);
  const target = toComparable(filter.value, column);
  if (cell === null || target === null) return false;
  const diff =
    typeof cell === 'number' && typeof target === 'number'
      ? cell - target
      : String(cell).localeCompare(String(target));

  switch (filter.op) {
    case 'equals':
      return diff === 0;
    case 'notEquals':
      return diff !== 0;
    case 'gt':
      return diff > 0;
    case 'gte':
      return diff >= 0;
    case 'lt':
      return diff < 0;
    case 'lte':
      return diff <= 0;
    default:
      return true;
  }
};

/**
 * Apply the persisted filters and sort to the stored rows for rendering.
 * Non-destructive: returns a new array, stored row order is never changed.
 */
export const applyView = (
  rows: DataTableRow[],
  columns: ResolvedColumn[],
  filters: DataTableFilter[],
  sort: DataTableSort | null,
): DataTableRow[] => {
  const columnById = new Map(columns.map((column) => [column.id, column]));

  let view = rows.filter((row) =>
    filters.every((filter) => {
      const column = columnById.get(filter.columnId);
      if (!column) return true; // filter on a deleted column is ignored
      return matchesFilter(row.cells[filter.columnId], filter, column);
    }),
  );

  const sortColumn = sort ? columnById.get(sort.columnId) : undefined;
  if (sort && sortColumn) {
    const sign = sort.direction === 'desc' ? -1 : 1;
    view = [...view].sort((a, b) => {
      const diff = compareValues(
        a.cells[sort.columnId],
        b.cells[sort.columnId],
        sortColumn,
      );
      const aEmpty = isEmptyValue(a.cells[sort.columnId]);
      const bEmpty = isEmptyValue(b.cells[sort.columnId]);
      if (aEmpty || bEmpty) return diff;
      return diff * sign;
    });
  }

  return view;
};
