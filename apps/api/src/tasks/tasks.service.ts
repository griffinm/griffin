import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { Prisma, Task } from '@prisma/client';
import { NotFoundException } from '@nestjs/common';
import { UpdateTaskDto } from './dto/update.dto';
import { NewTaskDto } from './dto/new.dto';
import { FilterDto } from './dto/filter.dto';
import { TaskEntity } from './dto/task.entity';
import { SearchService } from '../search/search.service';
import { buildNotePreview } from '../notes/buildNotePreview';
import { extractNoteText } from '../notes/extractNoteText';
import { pruneNoteChildren } from '../notes/pruneNoteChildren';
import {
  createDescriptionNote,
  descriptionNoteIndexSelect,
  descriptionNoteSelect,
} from './descriptionNote';

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private prisma: PrismaService,
    private searchService: SearchService,
  ) {}

  /**
   * Fetch tags for a list of tasks
   */
  private async addTagsToTasks(tasks: any[]): Promise<any[]> {
    if (tasks.length === 0) return tasks;

    const taskIds = tasks.map(task => task.id);
    
    // Fetch all object tags for these tasks
    const objectTags = await this.prisma.objectTag.findMany({
      where: {
        objectType: 'task',
        objectId: { in: taskIds },
      },
      include: {
        tag: true,
      },
    });

    // Group tags by task ID (filter out deleted tags)
    const tagsByTaskId = objectTags.reduce((acc, ot) => {
      if (!acc[ot.objectId]) {
        acc[ot.objectId] = [];
      }
      if (ot.tag && ot.tag.deletedAt === null) {
        acc[ot.objectId].push(ot.tag);
      }
      return acc;
    }, {} as Record<string, any[]>);

    // Add tags to each task
    return tasks.map(task => ({
      ...task,
      tags: tagsByTaskId[task.id] || [],
    }));
  }

  /**
   * Flatten the joined description note onto the shape the API returns.
   *
   * Every task-returning path runs through this so `descriptionNoteId` is
   * present whether the caller hit a list endpoint, a detail endpoint, or the
   * raw-Prisma POST/PATCH responses the controller does not serialize.
   *
   * `descriptionPreview` is deliberately **plain text**, unlike `Note.preview`
   * which is a well-formed HTML excerpt for note cards. Its two consumers — the
   * task row's secondary line and the dashboard hover card — both render it as
   * text, so handing them HTML would print the tags. Derived from the note's
   * preview rather than its content so the large column stays in the database.
   */
  private withDescription<
    T extends { description?: string | null; descriptionNote?: { id: string; preview: string | null } | null },
  >(task: T) {
    // `description` is the deprecated column; drop it so no response carries a
    // field that is always null and about to disappear.
    const { descriptionNote, description: _deprecated, ...rest } = task;
    const preview = descriptionNote?.preview
      ? extractNoteText(descriptionNote.preview).replace(/\s+/g, ' ').trim()
      : '';

    return {
      ...rest,
      descriptionNoteId: descriptionNote?.id ?? null,
      descriptionPreview: preview || null,
    };
  }

  async filter(userId: string, filter: FilterDto): Promise<TaskEntity[]> {
    this.logger.debug(`Filtering tasks for user ${userId}; filter: ${JSON.stringify(filter)}`);
    const whereClause = {
      deletedAt: null,
    };

    if (!filter.page) {
      filter.page = 1;
    }

    if (!filter.resultsPerPage) {
      filter.resultsPerPage = 100;
    }

    let searchClauses = [];
    if (filter.search) {
      searchClauses = [
        { title: { contains: filter.search, mode: 'insensitive' } },
        // The description lives on the joined note now. This is the Prisma
        // fallback; the Typesense `tasks` collection is still the primary path
        // and is fed the same text via buildTaskDocument.
        { descriptionNote: { content: { contains: filter.search, mode: 'insensitive' } } },
      ];
    }

    // Handle multiple statuses (comma-separated)
    let statusFilter = {};
    if (filter.status) {
      const statuses = filter.status.includes(',') 
        ? filter.status.split(',').map(s => s.trim())
        : [filter.status];
      statusFilter = statuses.length > 1 ? { status: { in: statuses } } : { status: filter.status };
    }

    // Handle tag filtering
    let tagFilter = {};
    if (filter.tags) {
      const tagIds = filter.tags.split(',').map(t => t.trim());
      // Filter tasks that have at least one of the specified tags
      tagFilter = {
        id: {
          in: await this.prisma.objectTag.findMany({
            where: {
              objectType: 'task',
              tagId: { in: tagIds },
            },
            select: { objectId: true },
          }).then(results => results.map(r => r.objectId)),
        },
      };
    }

    const tasks = await this.prisma.task.findMany({
      where: { 
        userId, 
        ...whereClause,
        ...(searchClauses.length > 0 && { OR: searchClauses }),
        ...(filter.priority && { priority: filter.priority }),
        ...(filter.startDate && { dueDate: { gte: filter.startDate } }),
        ...(filter.endDate && { dueDate: { lte: filter.endDate } }),
        ...statusFilter,
        ...tagFilter,
      },
      orderBy: this.ordering(filter.sortBy, filter.sortOrder, filter.status),
      take: filter.resultsPerPage,
      skip: (filter.page - 1) * filter.resultsPerPage,
      include: { descriptionNote: { select: descriptionNoteSelect } },
    });
    
    // Add tags to tasks
    const tasksWithTags = await this.addTagsToTasks(tasks);

    const objs = tasksWithTags.map((task) => {
      return new TaskEntity(this.withDescription(task));
    });

    return objs;
  }

  async getById(id: string, userId: string): Promise<Task> {
    const task = await this.prisma.task.findUnique({
      where: { id, userId },
      include: {
        statusHistory: {
          orderBy: {
            changedAt: 'desc',
          },
        },
        descriptionNote: { select: descriptionNoteSelect },
      },
    });
    if (!task) {
      throw new NotFoundException('Task not found');
    }
    
    // Add tags
    const tasksWithTags = await this.addTagsToTasks([task]);
    return this.withDescription(tasksWithTags[0]) as unknown as Task;
  }

  async deleteById(id: string, userId: string): Promise<Task> {
    const task = await this.prisma.task.update({
      where: { id, userId },
      data: { deletedAt: new Date() },
    });

    // The description note goes with the task, and its children go with it —
    // otherwise a question asked inside a description outlives every surface
    // that could reach it, which is §2.14 repeated on a new path.
    const descriptionNote = await this.prisma.note.findUnique({
      where: { taskId: id },
      select: { id: true, deletedAt: true },
    });

    if (descriptionNote && !descriptionNote.deletedAt) {
      // Prune before the tombstone: three of the associate* helpers scope on
      // `note: { deletedAt: null }`, and pruneNoteChildren is the delete-time
      // counterpart that does not.
      await pruneNoteChildren(descriptionNote.id, userId, this.prisma, this.logger);
      await this.prisma.note.update({
        where: { id: descriptionNote.id },
        data: { deletedAt: new Date(), shareToken: null },
      });
      this.searchService.removeNote(descriptionNote.id);
    }

    // Task delete never deindexed, so completed-and-deleted tasks stayed
    // searchable forever.
    this.searchService.removeTask(id);

    return task;
  }

  async getAllForUser(userId: string): Promise<Task[]> {
    const tasks = await this.prisma.task.findMany({
      where: { userId, deletedAt: null },
      orderBy: this.ordering(),
      include: { descriptionNote: { select: descriptionNoteSelect } },
    });
    
    // Add tags
    return this.addTagsToTasks(tasks).then((withTags) =>
      withTags.map((task) => this.withDescription(task)),
    ) as unknown as Task[];
  }

  async getCountForUser(userId: string): Promise<number> {
    const count = await this.prisma.task.count({
      where: { userId, deletedAt: null, completedAt: null },
    });
    return count;
  }

  async update(id: string, userId: string, task: UpdateTaskDto): Promise<Task> {
    // Get the existing task to check if status has changed
    const existingTask = await this.getById(id, userId);
    
    // Prepare the data to update
    const updateData: any = { ...task };
    
    // Automatically set/unset completedAt based on status changes
    if (task.status && task.status !== existingTask.status) {
      if (task.status === 'COMPLETED' && !updateData.completedAt) {
        // Task is being marked as completed, set completedAt to now
        updateData.completedAt = new Date();
      } else if (task.status !== 'COMPLETED' && existingTask.status === 'COMPLETED') {
        // Task is being unmarked from completed, clear completedAt
        updateData.completedAt = null;
      }
    }
    
    // Update the task
    const updatedTask = await this.prisma.task.update({
      where: { id, userId },
      data: updateData,
      include: { descriptionNote: { select: descriptionNoteSelect } },
    });

    // Keep the description note's title in step so the note is self-describing
    // if it is ever inspected directly.
    if (task.title && task.title !== existingTask.title && updatedTask.descriptionNote) {
      await this.prisma.note.update({
        where: { id: updatedTask.descriptionNote.id },
        data: { title: task.title },
      });
    }

    // If status has changed, create a status history entry
    if (task.status && task.status !== existingTask.status) {
      await this.prisma.taskStatusHistory.create({
        data: {
          taskId: id,
          status: task.status,
        },
      });
    }

    // Index the row we just wrote. This used to pass `existingTask` — the
    // pre-update row — so editing a task rewrote its old document and no edit
    // was ever findable.
    await this.indexTask(id, userId);

    return this.withDescription(updatedTask) as unknown as Task;
  }

  /**
   * `descriptionHtml` arrives two ways: as the third argument (the AI chat's
   * `create_task` tool, which speaks plain text and wraps it) or on the DTO
   * itself (the task modal, which posts what you typed before the task existed).
   * The argument wins where both are present.
   *
   * Destructuring it off the DTO here rather than in the controller is the point:
   * the body below spreads `task` straight into `prisma.task.create`, so leaving
   * it on would hand Prisma an unknown column — and a field named `description`
   * would have silently written the deprecated one. One place to get it right.
   */
  async create(userId: string, task: NewTaskDto, descriptionHtml?: string): Promise<Task> {
    this.logger.debug("Adding new task")
    const { descriptionHtml: bodyHtml, ...taskFields } = task;
    // `||`, not `??`: an empty string leaves the note's content NULL, the way
    // `plainTextToHtml` does, so a task saved with an untouched editor is
    // indistinguishable from one whose description was never opened.
    const initialHtml = (descriptionHtml ?? bodyHtml) || null;

    const createdTask = await this.prisma.task.create({
      data: { ...taskFields, userId },
    });

    // Create initial status history entry
    await this.prisma.taskStatusHistory.create({
      data: {
        taskId: createdTask.id,
        status: createdTask.status,
      },
    });

    // Every task owns a description note from birth, so the editor never has to
    // handle a missing one and there is no create-on-first-keystroke race.
    const descriptionNote = await createDescriptionNote(
      createdTask,
      this.prisma,
      initialHtml,
    );

    await this.indexTask(createdTask.id, userId);

    return this.withDescription({
      ...createdTask,
      descriptionNote: { id: descriptionNote.id, preview: descriptionNote.preview },
    }) as unknown as Task;
  }

  /**
   * Replace a task's description. Used by the AI chat's `update_task` tool,
   * which is the one caller that still speaks in descriptions rather than notes —
   * the UI edits the note directly through `PATCH /notes/:id`.
   */
  async setDescription(id: string, userId: string, html: string): Promise<void> {
    const task = await this.prisma.task.findUnique({
      where: { id, userId },
      select: { id: true, title: true, userId: true, descriptionNote: { select: { id: true } } },
    });

    if (!task) {
      throw new NotFoundException('Task not found');
    }

    if (task.descriptionNote) {
      await this.prisma.note.update({
        where: { id: task.descriptionNote.id },
        data: { content: html, preview: buildNotePreview(html), version: { increment: 1 } },
      });
    } else {
      await createDescriptionNote(task, this.prisma, html);
    }

    await this.indexTask(id, userId);
  }

  /**
   * Re-read the task with its description text and push it to Typesense.
   *
   * Always refetches rather than indexing a row a caller happens to be holding:
   * the description now lives on a joined note, and a caller that forgot to
   * include it would silently blank the `description` field in the index.
   */
  async indexTask(id: string, userId: string): Promise<void> {
    const task = await this.prisma.task.findFirst({
      where: { id, userId, deletedAt: null },
      include: { descriptionNote: { select: descriptionNoteIndexSelect } },
    });

    if (!task) return;

    this.searchService.addObject({ userId, type: 'task', id, object: task });
  }

  private ordering(sortBy?: string, sortOrder?: string, status?: string): Prisma.TaskOrderByWithRelationInput[] {
    // If specific sort criteria provided, use it as primary sort
    if (sortBy) {
      const order = (sortOrder || 'asc') as 'asc' | 'desc';
      const primarySort = { [sortBy]: { sort: order, nulls: 'last' } };
      
      // For completed status with completedAt sort, use createdAt desc as secondary
      if (sortBy === 'completedAt' && (status === 'COMPLETED' || status?.includes('COMPLETED'))) {
        return [
          primarySort as Prisma.TaskOrderByWithRelationInput,
          { createdAt: 'desc' },
        ];
      }
      
      // Always include priority and createdAt as secondary sorts for other cases
      return [
        primarySort as Prisma.TaskOrderByWithRelationInput,
        { priority: 'desc' },
        { createdAt: 'asc' },
      ];
    }
    
    // Default sorting based on status if no sort criteria provided
    // For completed tasks, sort by completedAt descending (newest first)
    if (status === 'COMPLETED') {
      return [
        { completedAt: { sort: 'desc', nulls: 'last' } },
        { createdAt: 'desc' },
      ];
    }
    
    // For non-completed tasks (TODO, IN_PROGRESS, or all tasks)
    // Sort by dueDate ascending (earliest first, nulls last)
    return [
      { dueDate: { sort: 'asc', nulls: 'last' } },
      { priority: 'desc' },
      { createdAt: 'asc' },
    ];
  }

}
