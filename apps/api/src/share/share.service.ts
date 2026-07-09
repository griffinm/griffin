import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { renderSharedNoteHtml } from './renderSharedNoteHtml';

/**
 * The public shape of a shared note. Deliberately minimal — only what a static
 * read-only page needs. No id, notebookId, userId, tags, preview, or owner
 * identity ever leaves the server.
 */
export interface PublicSharedNote {
  title: string | null;
  contentHtml: string;
  updatedAt: Date;
}

@Injectable()
export class ShareService {
  constructor(private prisma: PrismaService) {}

  async getByToken(token: string): Promise<PublicSharedNote> {
    // `id` is selected only to scope the embedded-entity lookups; it is never returned.
    const note = await this.prisma.note.findFirst({
      where: { shareToken: token, deletedAt: null },
      select: { id: true, title: true, content: true, updatedAt: true },
    });

    // 404 for not-found, unshared (revoked), or soft-deleted — never reveal which.
    if (!note) {
      throw new NotFoundException();
    }

    const contentHtml = await renderSharedNoteHtml(note.content, note.id, this.prisma);
    return { title: note.title, contentHtml, updatedAt: note.updatedAt };
  }
}
