import { Tag } from './tag';

export interface Note {
  id: string;
  title: string;
  content?: string;
  preview?: string;
  notebookId: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  pinnedAt?: string | null;
  tags?: Tag[];
  // Present (to the owner) when the note is publicly shared; the token is the
  // public URL slug. `null`/absent means not shared.
  shareToken?: string | null;
}

/**
 * The public, read-only projection of a shared note returned by `GET /share/:token`.
 * `contentHtml` is server-rendered, fully-static HTML (interactive nodes already
 * resolved into static markup) — it carries no ids or owner identity.
 */
export interface PublicNote {
  title: string | null;
  contentHtml: string;
  updatedAt: string;
}

export interface NoteFilters {
  notebookId?: string;
  page?: number;
  resultsPerPage?: number;
  search?: string;
}

export interface PagedNoteList {
  page: number;
  resultsPerPage: number;
  totalPages: number;
  totalRecords: number;
  data: Note[];
}

