import { PrismaClient } from "@prisma/client";
import Typesense, { Client } from "typesense";
import { config } from "dotenv";
import { existsSync } from "fs";
import { noteSchema, taskSchema, tagSchema, questionSchema } from "../search/schemas";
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
} from "../search/indexDocuments";

/**
 * Documents per import call. Serial per-document upserts meant ~2,100 HTTP
 * round-trips for a full rebuild.
 */
const IMPORT_CHUNK_SIZE = 200;

/**
 * Bulk-upsert in chunks. `import()` reports per-document failures instead of
 * throwing, so this is where index write errors become visible at all.
 * Returns the number of documents that failed.
 */
const importAll = async (
  typesenseClient: Client,
  collectionName: string,
  documents: object[],
): Promise<number> => {
  let failed = 0;

  for (let i = 0; i < documents.length; i += IMPORT_CHUNK_SIZE) {
    const chunk = documents.slice(i, i + IMPORT_CHUNK_SIZE);
    try {
      const results = await typesenseClient
        .collections(collectionName)
        .documents()
        .import(chunk, { action: 'upsert' });

      for (const result of results as { success: boolean; error?: string }[]) {
        if (!result.success) {
          failed++;
          console.error(`Failed to index a ${collectionName} document: ${result.error}`);
        }
      }
    } catch (error) {
      failed += chunk.length;
      console.error(`Failed to import ${chunk.length} ${collectionName} documents:`, error);
    }
  }

  console.log(`Indexed ${documents.length - failed}/${documents.length} ${collectionName}`);
  return failed;
};

// Load environment variables - try .env.local first, then .env, or use existing env vars
if (existsSync('.env.local')) {
  config({ path: '.env.local' });
} else if (existsSync('.env')) {
  config({ path: '.env' });
}

// Configure console logging level
const logLevel = process.env.LOG_LEVEL || 'log';
const originalConsoleLog = console.log;
const originalConsoleError = console.error;
const originalConsoleWarn = console.warn;
const originalConsoleDebug = console.debug;

// Override console methods based on log level
if (logLevel === 'error') {
  console.log = () => {};
  console.warn = () => {};
  console.debug = () => {};
} else if (logLevel === 'warn') {
  console.log = () => {};
  console.debug = () => {};
} else if (logLevel === 'log') {
  console.debug = () => {};
}

const main = async () => {
  const prisma = new PrismaClient();
  
  // Initialize Typesense client directly
  const typesenseClient = new Typesense.Client({
    nodes: [{
      host: process.env.TYPESENSE_HOST || "localhost",
      port: parseInt(process.env.TYPESENSE_PORT || "8108"),
      protocol: process.env.TYPESENSE_PROTOCOL || "http",
    }],
    apiKey: process.env.TYPESENSE_API_KEY || 'xyz',
  });

  try {
    // Delete existing collections
    console.log('Deleting existing collections...');
    try {
      await typesenseClient.collections('notes').delete();
      console.log('Deleted notes collection');
    } catch (e) {
      console.log('Notes collection does not exist');
    }
    
    try {
      await typesenseClient.collections('tasks').delete();
      console.log('Deleted tasks collection');
    } catch (e) {
      console.log('Tasks collection does not exist');
    }
    
    try {
      await typesenseClient.collections('tags').delete();
      console.log('Deleted tags collection');
    } catch (e) {
      console.log('Tags collection does not exist');
    }

    try {
      await typesenseClient.collections('questions').delete();
      console.log('Deleted questions collection');
    } catch (e) {
      console.log('Questions collection does not exist');
    }

    // Create collections with new schema
    console.log('Creating collections with updated schema...');
    await typesenseClient.collections().create(noteSchema);
    console.log('Created notes collection');
    
    await typesenseClient.collections().create(taskSchema);
    console.log('Created tasks collection');
    
    await typesenseClient.collections().create(tagSchema);
    console.log('Created tags collection');

    await typesenseClient.collections().create(questionSchema);
    console.log('Created questions collection');

    // Notes. `include` rather than a findUnique per note — that was ~900 extra
    // queries. Notes with no searchable text get no document.
    const notes = await prisma.note.findMany({
      where: noteIndexWhere,
      include: noteIndexInclude,
    });
    console.log(`Found ${notes.length} notes in database`);
    const noteDocs = notes
      .map((note) => buildNoteDocument(note, note.notebook.userId))
      .filter(isNoteIndexable);
    let failed = await importAll(typesenseClient, 'notes', noteDocs);

    const tasks = await prisma.task.findMany({
      where: taskIndexWhere,
      include: taskIndexInclude,
    });
    console.log(`Found ${tasks.length} tasks in database`);
    failed += await importAll(
      typesenseClient,
      'tasks',
      tasks.map((task) => buildTaskDocument(task, task.userId)),
    );

    const tags = await prisma.tag.findMany({ where: tagIndexWhere });
    console.log(`Found ${tags.length} tags in database`);
    failed += await importAll(
      typesenseClient,
      'tags',
      tags.map((tag) => buildTagDocument(tag, tag.userId)),
    );

    const questions = await prisma.question.findMany({
      where: questionIndexWhere,
    });
    console.log(`Found ${questions.length} questions in database`);
    failed += await importAll(
      typesenseClient,
      'questions',
      questions.map((question) => buildQuestionDocument(question, question.userId)),
    );

    console.log(`\nSuccessfully refreshed Typesense index:`);
    console.log(`- ${noteDocs.length} notes (${notes.length - noteDocs.length} skipped as empty)`);
    console.log(`- ${tasks.length} tasks`);
    console.log(`- ${tags.length} tags`);
    console.log(`- ${questions.length} questions`);

    if (failed > 0) {
      throw new Error(`${failed} documents failed to index`);
    }
  } finally {
    await prisma.$disconnect();
  }
};

if (require.main === module) {
  main()
    .then(() => {
      console.log('Typesense refresh completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Typesense refresh failed:', error);
      process.exit(1);
    });
}

export default main;