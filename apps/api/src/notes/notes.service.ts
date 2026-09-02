import { Injectable, Logger, NotFoundException } from "@nestjs/common";
import { randomBytes } from "crypto";
import { PrismaService } from '../prisma/prisma.service';
import { CreateDto } from "./dto/create.dto";
import { UpdateDto } from "./dto/update.dto";
import { SearchService } from "../search/search.service";
import { associateTasks } from "./associateTasks";
import { associateQuestions } from "./associateQuestions";
import { associateDropdownInstances } from "./associateDropdownInstances";
import { associateDataTables } from "./associateDataTables";
import { applyNotebookDefaultTags } from "./applyNotebookDefaultTags";
import { buildNotePreview } from "./buildNotePreview";
import { taskIndexInclude } from "../search/indexDocuments";
import { Prisma, Tag } from "@prisma/client";

// Fields returned by list endpoints — note `content` is intentionally omitted so the
// large column never leaves the database for previews; `preview` carries the excerpt.
const noteListSelect = {
  id: true,
  title: true,
  preview: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  notebookId: true,
  pinnedAt: true,
} satisfies Prisma.NoteSelect;

@Injectable()
export class NoteService {
  private readonly logger = new Logger(NoteService.name);

  constructor(
    private prisma: PrismaService,
    private searchService: SearchService,
  ) {}

  private async addTagsToNotes<T extends { id: string }>(notes: T[]): Promise<(T & { tags: Tag[] })[]> {
    if (notes.length === 0) return notes as (T & { tags: Tag[] })[];

    const noteIds = notes.map(note => note.id);
    
    // Fetch all object tags for these notes
    const objectTags = await this.prisma.objectTag.findMany({
      where: {
        objectType: 'note',
        objectId: { in: noteIds },
      },
      include: {
        tag: true,
      },
    });

    // Group tags by note ID (filter out deleted tags)
    const tagsByNoteId = objectTags.reduce((acc, ot) => {
      if (!acc[ot.objectId]) {
        acc[ot.objectId] = [];
      }
      if (ot.tag && ot.tag.deletedAt === null) {
        acc[ot.objectId].push(ot.tag);
      }
      return acc;
    }, {} as Record<string, Tag[]>);

    // Add tags to each note
    return notes.map(note => ({
      ...note,
      tags: tagsByNoteId[note.id] || [],
    }));
  }

  async findAllForUser(userId: string) {
    const notes = await this.prisma.note.findMany({
      where: {
        deletedAt: null,
        taskId: null,
        notebook: {
          user: { id: userId },
          deletedAt: null,
        },
      },
      select: noteListSelect,
    });

    return this.addTagsToNotes(notes);
  }

  async recentNotes(userId: string, limit = 5) {
    const notes = await this.prisma.note.findMany({
      where: {
        deletedAt: null,
        taskId: null,
        notebook: {
          user: { id: userId },
          deletedAt: null,
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
      take: limit,
      select: noteListSelect,
    });

    return this.addTagsToNotes(notes);
  }

  async findAllForNotebook(notebookId: string, userId: string) {
    const notes = await this.prisma.note.findMany({
      where: {
        notebook: { id: notebookId, user: { id: userId } },
        deletedAt: null,
        taskId: null,
      },
      select: noteListSelect,
    });

    return this.addTagsToNotes(notes);
  }

  async findOneForUser(id: string, userId: string) {
    const note = await this.prisma.note.findFirst({
      where: {
        id,
        deletedAt: null,
        notebook: {
          user: { id: userId },
        },
      },
    });

    if (!note) return note;

    // Add tags
    const notesWithTags = await this.addTagsToNotes([note]);
    return notesWithTags[0];
  }

  async update(id: string, data: UpdateDto, userId: string) {
    this.logger.debug(`Updating note ${id.substring(0, 7)} for user ${userId.substring(0, 7)}`);

    // First verify the note belongs to the user and is not deleted. Without the
    // deletedAt check, an autosave debounce firing after a delete PATCHes the
    // tombstone and re-indexes it — which is how soft-deleted notes kept
    // reappearing in search.
    const existingNote = await this.prisma.note.findFirst({
      where: {
        id,
        deletedAt: null,
        notebook: {
          user: { id: userId },
        },
      },
    });

    if (!existingNote) {
      throw new NotFoundException('Note not found or access denied');
    }

    // If moving to a new notebook, verify the target notebook belongs to the user
    if (data.notebookId && data.notebookId !== existingNote.notebookId) {
      const targetNotebook = await this.prisma.notebook.findFirst({
        where: {
          id: data.notebookId,
          user: { id: userId },
        },
      });

      if (!targetNotebook) {
        throw new Error('Target notebook not found or access denied');
      }
    }

    // Bump the version only when the content actually changes
    const contentChanged =
      data.content !== undefined && data.content !== existingNote.content;

    // Now update the note
    const updatedNote = await this.prisma.note.update({
      where: { id },
      data: {
        ...data,
        ...(contentChanged ? { version: { increment: 1 } } : {}),
        ...(data.content !== undefined ? { preview: buildNotePreview(data.content) } : {}),
      },
    });

    // A description note is findable as its task, never as a note. addNote
    // already refuses to index it; this is the other half — pushing the new text
    // into the task's document so editing a description stays searchable.
    if (updatedNote.taskId) {
      await this.reindexOwningTask(updatedNote.taskId, userId);
    } else {
      this.searchService.addNote(updatedNote, userId);
    }

    associateTasks(updatedNote, userId, this.prisma, this.logger);
    associateQuestions(updatedNote, userId, this.prisma, this.logger);
    associateDropdownInstances(updatedNote, this.prisma, this.logger);
    associateDataTables(updatedNote, this.prisma, this.logger);

    // Hydrated so PATCH and GET return the same entity. They did not: `findOne`
    // ran its row through addTagsToNotes and this returned prisma's raw output,
    // so a client writing the PATCH response into its note cache silently
    // dropped `tags` — and with a 5-minute staleTime and `key={noteId}`
    // preventing a remount, the tags stayed gone for the rest of the session.
    // Fixing it here rather than merging on the client means there is one shape
    // to reason about instead of two (docs/note-editing.md §2.8).
    const [noteWithTags] = await this.addTagsToNotes([updatedNote]);
    return noteWithTags;
  }

  /**
   * Re-index the task that owns a description note.
   *
   * Deliberately re-derived here rather than injected from TasksService:
   * TasksModule already imports SearchModule, and reaching back into it from
   * NotesModule would close a cycle for four lines of query.
   */
  private async reindexOwningTask(taskId: string, userId: string) {
    const task = await this.prisma.task.findFirst({
      where: { id: taskId, userId, deletedAt: null },
      include: taskIndexInclude,
    });

    if (task) {
      this.searchService.addObject({ userId, type: 'task', id: task.id, object: task });
    }
  }

  async create(data: CreateDto, notebookId: string, userId: string) {
    this.logger.debug(`Creating note for user ${userId.substring(0, 7)}`);

    this.logger.debug(`Locating notebook ${notebookId.substring(0, 7)} for user ${userId.substring(0, 7)}`);
    const notebook = await this.prisma.notebook.findFirst({
      where: {
        id: notebookId,
        user: { id: userId },
      },
    });
    
    const note =  await this.prisma.note.create({
      data: {
        ...data,
        notebookId: notebook.id,
        preview: buildNotePreview(data.content ?? null),
      },
    });

    this.searchService.addNote(note, userId);

    // Seed default tags inherited from the notebook and its ancestors. Awaited (unlike
    // the fire-and-forget associate* calls in update) so the tags are present when the
    // client refetches the note.
    await applyNotebookDefaultTags(note, this.prisma, this.logger);

    this.logger.debug(`Note ${note.id.substring(0, 7)} created`);

    return note;
  }

  async delete(id: string, userId: string) {
    this.logger.debug(`Deleting note ${id.substring(0, 7)} for user ${userId.substring(0, 7)}`);

    // deletedAt in the where makes a second delete a 404 rather than silently
    // re-stamping the tombstone.
    const deleted = await this.prisma.note.update({
      where: { id, deletedAt: null, notebook: { user: { id: userId } } },
      data: {
        deletedAt: new Date(),
        // Kill any public share link when the note is deleted.
        shareToken: null,
      },
    }).catch(() => {
      throw new NotFoundException('Note not found or access denied');
    });

    // After the write, not before: removing the document first left a window
    // where an in-flight PATCH could re-index the note we were deleting.
    this.searchService.removeNote(id);

    return deleted;
  }

  /**
   * Enable (or regenerate) public sharing for a note the user owns. Mints a fresh
   * unguessable token — the public URL slug — invalidating any previous link.
   */
  async enableShare(id: string, userId: string) {
    const note = await this.prisma.note.findFirst({
      where: { id, deletedAt: null, notebook: { user: { id: userId } } },
    });
    if (!note) {
      throw new NotFoundException('Note not found or access denied');
    }

    const shareToken = randomBytes(24).toString('base64url');
    await this.prisma.note.update({ where: { id }, data: { shareToken } });

    const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:4200';
    return { shareToken, shareUrl: `${frontendUrl}/share/${shareToken}` };
  }

  /** Revoke public sharing for a note the user owns (the public URL stops working). */
  async disableShare(id: string, userId: string) {
    const note = await this.prisma.note.findFirst({
      where: { id, deletedAt: null, notebook: { user: { id: userId } } },
    });
    if (!note) {
      throw new NotFoundException('Note not found or access denied');
    }

    await this.prisma.note.update({ where: { id }, data: { shareToken: null } });
  }
}
