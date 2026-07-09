import { parse } from 'node-html-parser';
import { PrismaService } from '../prisma/prisma.service';
import {
  DataTableColumn,
  DataTableFilter,
  DataTableRow,
  DataTableSort,
} from '../data-tables/data-table.types';
import {
  applyView,
  isEmptyValue,
  ResolvedColumn,
  resolveSelectLabel,
} from './dataTableView';

/**
 * Resolve a note's stored TipTap HTML into fully-static HTML for the public
 * shared-note page. The editor persists interactive nodes as empty placeholder
 * tags whose real data lives in other tables — `<task taskid>`,
 * `<question questionid>`, `<dropdown instanceid>`, `<datatable tableid>` — so
 * here we look each up (scoped to THIS note, so a share link can never reach
 * another note's data) and replace the placeholder with read-only markup.
 *
 * `<span data-type="noteLink" data-id ...>` pills are stripped of their `data-id`
 * in a final pass over the whole tree — including links injected inside data-table
 * cells — so a shared note never leaks the ids of the owner's other notes.
 */
export async function renderSharedNoteHtml(
  content: string | null,
  noteId: string,
  prisma: PrismaService,
): Promise<string> {
  if (!content) return '';

  const root = parse(content);

  // Collect referenced ids by node type.
  const idsOf = (selector: string, attr: string): string[] =>
    root
      .querySelectorAll(selector)
      .map((el) => el.getAttribute(attr) ?? '')
      .filter(Boolean);

  const taskIds = idsOf('task', 'taskid');
  const questionIds = idsOf('question', 'questionid');
  const instanceIds = idsOf('dropdown', 'instanceid');
  const tableIds = idsOf('datatable', 'tableid');

  // Fetch every referenced entity in parallel, each scoped to this note (an
  // empty `in: []` simply returns no rows, so no per-type guard is needed).
  const [tasks, questions, instances, tables] = await Promise.all([
    prisma.task.findMany({ where: { id: { in: taskIds }, noteId, deletedAt: null } }),
    prisma.question.findMany({ where: { id: { in: questionIds }, noteId, deletedAt: null } }),
    prisma.dropdownInstance.findMany({
      where: { id: { in: instanceIds }, noteId, deletedAt: null },
      include: {
        dropdown: {
          include: { options: { where: { deletedAt: null }, orderBy: { order: 'asc' } } },
        },
      },
    }),
    prisma.dataTable.findMany({ where: { id: { in: tableIds }, noteId, deletedAt: null } }),
  ]);

  // Data-table select columns may source their options from a reusable Dropdown
  // definition — fetch those so cells render the option label + color.
  const tableDropdownIds = new Set<string>();
  for (const table of tables) {
    for (const col of asColumns(table.columns)) {
      if (col.type === 'select' && col.dropdownId) tableDropdownIds.add(col.dropdownId);
    }
  }
  const tableDropdowns = tableDropdownIds.size
    ? await prisma.dropdown.findMany({
        where: { id: { in: [...tableDropdownIds] } },
        include: { options: { where: { deletedAt: null }, orderBy: { order: 'asc' } } },
      })
    : [];
  const dropdownsById = new Map(tableDropdowns.map((d) => [d.id, d] as const));

  const tasksById = new Map(tasks.map((t) => [t.id, t] as const));
  const questionsById = new Map(questions.map((q) => [q.id, q] as const));
  const instancesById = new Map(instances.map((i) => [i.id, i] as const));
  const tablesById = new Map(tables.map((t) => [t.id, t] as const));

  // Replace each placeholder with static markup (missing entities → removed).
  for (const el of root.querySelectorAll('task')) {
    const task = tasksById.get(el.getAttribute('taskid') ?? '');
    el.replaceWith(task ? renderTask(task) : '');
  }
  for (const el of root.querySelectorAll('question')) {
    const question = questionsById.get(el.getAttribute('questionid') ?? '');
    el.replaceWith(question ? renderQuestion(question) : '');
  }
  for (const el of root.querySelectorAll('dropdown')) {
    const instance = instancesById.get(el.getAttribute('instanceid') ?? '');
    el.replaceWith(instance ? renderDropdownPill(instance) : '');
  }
  for (const el of root.querySelectorAll('datatable')) {
    const table = tablesById.get(el.getAttribute('tableid') ?? '');
    el.replaceWith(table ? renderDataTable(table, dropdownsById) : '');
  }

  // Final pass over the whole tree (note body + injected table cells): make
  // note-link pills inert and strip the linked note's id so it never leaks.
  for (const el of root.querySelectorAll('span[data-type="noteLink"]')) {
    el.removeAttribute('data-id');
    el.removeAttribute('data-type');
    const cls = el.getAttribute('class') ?? '';
    if (!cls.includes('note-link-pill')) {
      el.setAttribute('class', `${cls} note-link-pill`.trim());
    }
  }

  return root.toString();
}

// ----------------------------------------------------------------------------
// Per-node static renderers
// ----------------------------------------------------------------------------

interface TaskLike {
  title: string;
  status: string;
  completedAt: Date | null;
  dueDate: Date | null;
}

function renderTask(task: TaskLike): string {
  const done = task.status === 'COMPLETED' || task.completedAt != null;
  const title = escapeHtml(task.title || 'Untitled task');
  const due = task.dueDate
    ? `<span class="shared-task__due">${escapeHtml(formatDate(task.dueDate))}</span>`
    : '';
  return (
    `<div class="shared-task" data-checked="${done}">` +
    `<span class="shared-task__box" aria-hidden="true"></span>` +
    `<span class="shared-task__title">${title}</span>${due}` +
    `</div>`
  );
}

interface QuestionLike {
  question: string;
  answer: string | null;
}

function renderQuestion(question: QuestionLike): string {
  const q = escapeHtml(question.question || '');
  const a = question.answer ? escapeHtml(question.answer) : '';
  return (
    `<div class="shared-question">` +
    `<div class="shared-question__q">${q}</div>` +
    (a ? `<div class="shared-question__a">${a}</div>` : '') +
    `</div>`
  );
}

interface OptionLike {
  id: string;
  label: string;
  color: string;
  isDefault: boolean;
}
interface InstanceLike {
  selectedOptionId: string | null;
  dropdown: { name: string; options: OptionLike[] } | null;
}

function renderDropdownPill(instance: InstanceLike): string {
  const options = instance.dropdown?.options ?? [];
  const display =
    (instance.selectedOptionId
      ? options.find((o) => o.id === instance.selectedOptionId)
      : undefined) ??
    options.find((o) => o.isDefault) ??
    options[0];
  const label = display?.label ?? instance.dropdown?.name ?? '';
  const color = display?.color ?? 'gray';
  return `<span class="shared-dropdown-pill" data-color="${escapeAttr(color)}">${escapeHtml(label)}</span>`;
}

function renderDataTable(
  table: { columns: unknown; rows: unknown; sort: unknown; filters: unknown },
  dropdownsById: Map<string, { options: OptionLike[] }>,
): string {
  const columns = asColumns(table.columns).map((col) => resolveColumn(col, dropdownsById));
  const rows = asRows(table.rows);
  const sort = (table.sort ?? null) as DataTableSort | null;
  const filters = ((table.filters as DataTableFilter[]) ?? []) as DataTableFilter[];

  if (columns.length === 0) return '';

  const view = applyView(rows, columns, filters, sort);

  // Column layout mirrors the editor: every column gets its stored (or
  // default) px width and the table is exactly that wide, unless one column
  // "fills" — then that column flexes and the table is full width. Columns
  // are opaque JSON from the DB, so validate before emitting; a rounded
  // finite number cannot inject markup.
  const DEFAULT_COLUMN_WIDTH = 180;
  const colWidth = (c: ResolvedColumn) =>
    typeof c.width === 'number' && Number.isFinite(c.width) && c.width > 0
      ? Math.round(c.width)
      : DEFAULT_COLUMN_WIDTH;
  const hasFill = columns.some((c) => c.fill === true);
  const tableWidth = columns.reduce((sum, c) => (c.fill === true ? sum : sum + colWidth(c)), 0);

  const head = columns
    .map((c) =>
      c.fill === true
        ? `<th>${escapeHtml(c.name)}</th>`
        : `<th style="width:${colWidth(c)}px">${escapeHtml(c.name)}</th>`,
    )
    .join('');
  const body = view
    .map(
      (row) =>
        `<tr>${columns.map((c) => `<td>${renderCell(row.cells[c.id], c)}</td>`).join('')}</tr>`,
    )
    .join('');

  return (
    `<div class="shared-data-table-wrap">` +
    `<table class="shared-data-table shared-data-table--fixed"${hasFill ? '' : ` style="width:${tableWidth}px"`}>` +
    `<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>` +
    `</div>`
  );
}

function resolveColumn(
  col: DataTableColumn,
  dropdownsById: Map<string, { options: OptionLike[] }>,
): ResolvedColumn {
  if (col.type !== 'select') return col;
  if (col.dropdownId) {
    const dropdown = dropdownsById.get(col.dropdownId);
    if (dropdown) {
      return {
        ...col,
        resolvedOptions: dropdown.options.map((o) => ({
          value: o.id,
          label: o.label,
          color: o.color,
        })),
      };
    }
    return col;
  }
  if (col.options) {
    return { ...col, resolvedOptions: col.options.map((s) => ({ value: s, label: s })) };
  }
  return col;
}

function renderCell(value: unknown, column: ResolvedColumn): string {
  const cell = (value ?? null) as string | number | null;
  if (isEmptyValue(cell)) return '';

  switch (column.type) {
    case 'select': {
      const label = resolveSelectLabel(cell, column);
      const option = column.resolvedOptions?.find((o) => o.value === String(cell));
      if (column.dropdownId && option) {
        return `<span class="shared-dropdown-pill" data-color="${escapeAttr(option.color || 'gray')}">${escapeHtml(label)}</span>`;
      }
      return escapeHtml(label);
    }
    case 'number':
    case 'date':
      return escapeHtml(String(cell));
    default: {
      // text: TipTap HTML embeds as-is (note-links sanitized later); legacy
      // plain strings are escaped.
      const raw = String(cell);
      return raw.startsWith('<') ? raw : escapeHtml(raw);
    }
  }
}

// ----------------------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------------------

const asColumns = (value: unknown): DataTableColumn[] =>
  Array.isArray(value) ? (value as DataTableColumn[]) : [];
const asRows = (value: unknown): DataTableRow[] =>
  Array.isArray(value) ? (value as DataTableRow[]) : [];

const escapeHtml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeAttr = (text: string): string => escapeHtml(text).replace(/"/g, '&quot;');

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];
function formatDate(date: Date): string {
  const d = new Date(date);
  return `${MONTHS[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}
