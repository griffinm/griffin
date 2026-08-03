import { Injectable, Logger, OnModuleInit, Inject, forwardRef } from "@nestjs/common";
import Typesense from "typesense";
import { noteSchema, taskSchema, tagSchema, questionSchema } from "./schemas";
import { Note, Tag, Question } from "@prisma/client";
import { SearchResultsDto, NoteResult, TaskResult, QuestionResult } from "./dto/search-results.dto";
import { PrismaService } from "../prisma/prisma.service";
import { NotebookService } from "../notebooks/notebook.service";
import {
  buildNoteDocument,
  buildQuestionDocument,
  buildTagDocument,
  buildTaskDocument,
  isNoteIndexable,
  noteIndexInclude,
  noteIndexWhere,
  questionIndexWhere,
  tagIndexWhere,
  taskIndexInclude,
  taskIndexWhere,
  TaskWithDescription,
} from "./indexDocuments";

const collectionNames = {
  note: 'notes',
  task: 'tasks',
  tag: 'tags',
  question: 'questions',
}

/** Documents per `documents().import()` call during a full rebuild. */
const IMPORT_CHUNK_SIZE = 200;

@Injectable()
export class SearchService implements OnModuleInit {
  private readonly logger = new Logger(SearchService.name);
  private typesenseClient;

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => NotebookService))
    private notebookService: NotebookService,
  ) {}

  async onModuleInit() {
    this.logger.log('Initializing search service');
    this.typesenseClient = new Typesense.Client({
      nodes: [{
        host: process.env.TYPESENSE_HOST || "localhost",
        port: parseInt(process.env.TYPESENSE_PORT || "8108"),
        protocol: process.env.TYPESENSE_PROTOCOL || "http",
      }],
      apiKey: process.env.TYPESENSE_API_KEY || 'xyz',
    });

    this.createCollections();
  }

  private async createCollections() {

    const collections = await this.typesenseClient.collections().retrieve();
    const existingSchemaNames = collections.map(collection => collection.name);

    // Try and create the collections if it don't exist
    if (!existingSchemaNames.includes(noteSchema.name)) {
      this.logger.log(`Creating collection ${noteSchema.name}`);
      await this.typesenseClient.collections().create(noteSchema);
    } else {
      this.logger.log(`Collection ${noteSchema.name} already exists`);
    }

    if (!existingSchemaNames.includes(taskSchema.name)) {
      this.logger.log(`Creating collection ${taskSchema.name}`);
      await this.typesenseClient.collections().create(taskSchema);
    } else {
      this.logger.log(`Collection ${taskSchema.name} already exists`);
    }

    if (!existingSchemaNames.includes(tagSchema.name)) {
      this.logger.log(`Creating collection ${tagSchema.name}`);
      await this.typesenseClient.collections().create(tagSchema);
    } else {
      this.logger.log(`Collection ${tagSchema.name} already exists`);
    }

    if (!existingSchemaNames.includes(questionSchema.name)) {
      this.logger.log(`Creating collection ${questionSchema.name}`);
      await this.typesenseClient.collections().create(questionSchema);
    } else {
      this.logger.log(`Collection ${questionSchema.name} already exists`);
    }
  }
  
  async search(query: string, userId: string, collection: 'notes' | 'tasks' | 'questions' | 'all' = 'notes', notebookId?: string): Promise<SearchResultsDto> {
    const searchResults = new SearchResultsDto();
    searchResults.query = query;
    searchResults.hits = 0;

    // Search notes if requested
    if (collection === 'notes' || collection === 'all') {
      let filterBy = `userId:${userId}`;

      // If notebookId is provided, filter by notebook and its descendants
      if (notebookId) {
        const notebookIds = await this.notebookService.getDescendantNotebookIds(notebookId, userId);
        filterBy += ` && notebookId:=[${notebookIds.join(',')}]`;
      }

      const noteSearchParams = {
        q: query,
        query_by: 'title, content',
        num_typos: 4,
        typo_tokens_threshold: 1,
        per_page: 10,
        filter_by: filterBy,
        highlight_affix_num_tokens: 4,
      };
      this.logger.debug(`Searching notes: ${JSON.stringify(noteSearchParams)}`);

      const noteResult = await this.typesenseClient.collections(["notes"]).documents().search(noteSearchParams);
      
      searchResults.noteResults = noteResult.hits.map((hit) => {
        const noteResult = new NoteResult();
        noteResult.id = hit.document.id;
        noteResult.title = hit.document.title;
        noteResult.notebookId = hit.document.notebookId;
        noteResult.matchedTokens = hit.matched_tokens;
        noteResult.snippet = hit.highlights[0]?.snippet;
        noteResult.matchedField = hit.highlights[0]?.field;
        return noteResult;
      });
      searchResults.hits += noteResult.hits.length;
    }

    // Search tasks if requested
    if (collection === 'tasks' || collection === 'all') {
      const taskSearchParams = {
        q: query,
        query_by: 'title, description',
        num_typos: 4,
        typo_tokens_threshold: 1,
        per_page: 10,
        filter_by: `userId:${userId}`,
        highlight_affix_num_tokens: 4,
      };
      this.logger.debug(`Searching tasks: ${JSON.stringify(taskSearchParams)}`);

      const taskResult = await this.typesenseClient.collections(["tasks"]).documents().search(taskSearchParams);
      
      searchResults.taskResults = taskResult.hits.map((hit) => {
        const taskResult = new TaskResult();
        taskResult.id = hit.document.id;
        taskResult.title = hit.document.title;
        taskResult.description = hit.document.description;
        taskResult.status = hit.document.status;
        taskResult.priority = hit.document.priority;
        taskResult.dueDate = hit.document.dueDate;
        taskResult.matchedTokens = hit.matched_tokens;
        taskResult.snippet = hit.highlights[0]?.snippet;
        taskResult.matchedField = hit.highlights[0]?.field;
        return taskResult;
      });
      searchResults.hits += taskResult.hits.length;
    }

    // Search questions if requested
    if (collection === 'questions' || collection === 'all') {
      const questionSearchParams = {
        q: query,
        query_by: 'question, answer',
        num_typos: 4,
        typo_tokens_threshold: 1,
        per_page: 10,
        filter_by: `userId:${userId}`,
        highlight_affix_num_tokens: 4,
      };
      this.logger.debug(`Searching questions: ${JSON.stringify(questionSearchParams)}`);

      const questionResult = await this.typesenseClient.collections(["questions"]).documents().search(questionSearchParams);

      searchResults.questionResults = questionResult.hits.map((hit) => {
        const questionResult = new QuestionResult();
        questionResult.id = hit.document.id;
        questionResult.question = hit.document.question;
        questionResult.answer = hit.document.answer;
        questionResult.noteId = hit.document.noteId;
        questionResult.matchedTokens = hit.matched_tokens;
        questionResult.snippet = hit.highlights[0]?.snippet;
        questionResult.matchedField = hit.highlights[0]?.field;
        return questionResult;
      });
      searchResults.hits += questionResult.hits.length;
    }

    return searchResults;
  }

  public async rebuildIndex() {
    this.logger.debug(`Rebuilding search index`);
    
    this.logger.debug(`Deleting collections ${noteSchema.name}, ${taskSchema.name}, ${tagSchema.name}, and ${questionSchema.name}`);
    await this.typesenseClient.collections(collectionNames.note).delete();
    await this.typesenseClient.collections(collectionNames.task).delete();
    await this.typesenseClient.collections(collectionNames.tag).delete();
    await this.typesenseClient.collections(collectionNames.question).delete();
    this.logger.debug(`Creating collections ${noteSchema.name}, ${taskSchema.name}, ${tagSchema.name}, and ${questionSchema.name}`);
    await this.typesenseClient.collections().create(noteSchema);
    await this.typesenseClient.collections().create(taskSchema);
    await this.typesenseClient.collections().create(tagSchema);
    await this.typesenseClient.collections().create(questionSchema);

    // Notes. A note with no searchable text simply gets no document — the
    // separate "remove all empty notes" sweep this replaced could only delete
    // documents it had just written, and never caught a note emptied later.
    const notes = await this.prisma.note.findMany({
      where: noteIndexWhere,
      include: noteIndexInclude,
    });
    const noteDocs = notes
      .map((note) => buildNoteDocument(note, note.notebook.userId))
      .filter(isNoteIndexable);
    let failed = await this.importAll(collectionNames.note, noteDocs);

    const tasks = await this.prisma.task.findMany({
      where: taskIndexWhere,
      include: taskIndexInclude,
    });
    failed += await this.importAll(
      collectionNames.task,
      tasks.map((task) => buildTaskDocument(task, task.userId)),
    );

    const tags = await this.prisma.tag.findMany({ where: tagIndexWhere });
    failed += await this.importAll(
      collectionNames.tag,
      tags.map((tag) => buildTagDocument(tag, tag.userId)),
    );

    const questions = await this.prisma.question.findMany({
      where: questionIndexWhere,
    });
    failed += await this.importAll(
      collectionNames.question,
      questions.map((question) =>
        buildQuestionDocument(question, question.userId),
      ),
    );

    this.logger.log(
      `Rebuilt index: ${noteDocs.length} notes, ${tasks.length} tasks, ` +
        `${tags.length} tags, ${questions.length} questions, ${failed} failed`,
    );

    return true;
  }

  /**
   * Bulk-upsert documents in chunks.
   *
   * `import()` returns a per-document `{ success, error }` array rather than
   * throwing, so this is also the only place index write errors are actually
   * visible. Returns the number of documents that failed.
   */
  private async importAll(
    collectionName: string,
    documents: object[],
  ): Promise<number> {
    let failed = 0;

    for (let i = 0; i < documents.length; i += IMPORT_CHUNK_SIZE) {
      const chunk = documents.slice(i, i + IMPORT_CHUNK_SIZE);
      try {
        const results = await this.typesenseClient
          .collections(collectionName)
          .documents()
          .import(chunk, { action: 'upsert' });

        for (const result of results as { success: boolean; error?: string }[]) {
          if (!result.success) {
            failed++;
            this.logger.error(
              `Failed to index a ${collectionName} document: ${result.error}`,
            );
          }
        }
      } catch (error) {
        failed += chunk.length;
        this.logger.error(
          `Failed to import a chunk of ${chunk.length} ${collectionName} documents: ${error}`,
        );
      }
    }

    return failed;
  }

  public async addObject({
    type,
    id,
    object,
    userId,
  }: {
    type: 'note' | 'task' | 'tag' | 'question';
    id: string;
    object: Note | TaskWithDescription | Tag | Question;
    userId: string,
  }): Promise<boolean> {
    this.logger.debug(`Adding ${type} ${id.substring(0, 7)} to search index`);

    // Notes delegate so there is exactly one note-indexing path. This branch
    // used to store raw TipTap HTML while addNote stripped it, so whichever
    // rebuild you ran decided what your index contained.
    if (type === 'note') {
      await this.addNote(object as Note, userId);
      return true;
    }

    const collectionName = collectionNames[type];

    let params: object;
    if (type === 'task') {
      params = buildTaskDocument(object as TaskWithDescription, userId);
    } else if (type === 'tag') {
      params = buildTagDocument(object as Tag, userId);
    } else {
      params = buildQuestionDocument(object as Question, userId);
    }

    this.upsert(collectionName, params);

    return true;
  }

  /**
   * Fire-and-forget upsert with the rejection observed.
   *
   * Every index write in the running app is deliberately not awaited (awaiting
   * them is T1-8's job). But nothing in apps/api installs an
   * `unhandledRejection` handler and the image is node:20-slim, whose default
   * is `--unhandled-rejections=throw` — so a dropped rejection here exits the
   * API. A Typesense restart during ordinary editing was enough.
   */
  private upsert(collectionName: string, document: object) {
    this.typesenseClient
      .collections(collectionName)
      .documents()
      .upsert(document)
      .catch((error) =>
        this.logger.error(
          `Failed to index a ${collectionName} document: ${error}`,
        ),
      );
  }

  /** Fire-and-forget delete, with the rejection observed. See `upsert`. */
  private remove(collectionName: string, id: string) {
    this.typesenseClient
      .collections(collectionName)
      .documents(id)
      .delete()
      .catch((error) => {
        // Deleting a document that was never indexed is normal — an empty note,
        // or a row created and removed between rebuilds.
        const notFound = `${error}`.includes('404') || error?.name === 'ObjectNotFound';
        const message = `Failed to remove ${collectionName} ${id.substring(0, 7)} from search index: ${error}`;
        if (notFound) this.logger.debug(message);
        else this.logger.error(message);
      });
  }

  public async removeObject({
    type,
    id,
  }: {
    type: 'note' | 'task' | 'tag' | 'question';
    id: string;
  }): Promise<boolean> {
    this.logger.debug(`Removing ${type} ${id.substring(0, 7)} from search index`);

    this.remove(collectionNames[type], id);

    return true;
  }

  async removeNote(noteId: string) {
    this.logger.debug(`Removing note ${noteId.substring(0, 7)} from search index`);

    this.remove(collectionNames.note, noteId);
  }

  async removeTask(taskId: string) {
    this.logger.debug(`Removing task ${taskId.substring(0, 7)} from search index`);

    this.remove(collectionNames.task, taskId);
  }

  async addNote(note: Note, userId: string) {
    this.logger.debug(`Adding note ${note.id.substring(0, 7)} to search index`);

    // A task's description is a note, but it is not findable *as* a note — it
    // surfaces as its task, via buildTaskDocument. This mirrors the `taskId:
    // null` in noteIndexWhere for the incremental path, which does not read it.
    if (note.taskId) {
      this.logger.debug(`Note ${note.id.substring(0, 7)} is a task description; not indexed as a note`);
      this.remove(collectionNames.note, note.id);
      return;
    }

    const document = buildNoteDocument(note, userId);

    // A note with no searchable text gets no document — and loses the one it
    // had, which is the case emptying a note used to leave behind forever.
    if (!isNoteIndexable(document)) {
      this.logger.debug(`Note ${note.id.substring(0, 7)} has no searchable text`);
      this.remove(collectionNames.note, note.id);
      return;
    }

    this.upsert(collectionNames.note, document);
  }

  async addQuestion(question: Question, userId: string) {
    this.logger.debug(`Adding question ${question.id.substring(0, 7)} to search index`);

    this.upsert(collectionNames.question, buildQuestionDocument(question, userId));
  }

  async removeQuestion(questionId: string) {
    this.logger.debug(`Removing question ${questionId.substring(0, 7)} from search index`);

    this.remove(collectionNames.question, questionId);
  }
}
