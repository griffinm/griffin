import { Injectable, Logger, NotFoundException, Inject, forwardRef } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateQuestionDto } from './dto/create.dto';
import { UpdateQuestionDto } from './dto/update.dto';
import { QuestionEntity } from './dto/question.entity';
import { plainToInstance } from 'class-transformer';
import { Prisma } from '@prisma/client';
import { SearchService } from '../search/search.service';

@Injectable()
export class QuestionsService {
  private readonly logger = new Logger(QuestionsService.name);

  constructor(
    private prisma: PrismaService,
    @Inject(forwardRef(() => SearchService))
    private searchService: SearchService,
  ) {}

  async getMany(userId: string, includeAnswered = false): Promise<QuestionEntity[]> {
    this.logger.debug(`Getting questions for user ${userId}, includeAnswered: ${includeAnswered}`);
    const questions = await this.prisma.question.findMany({
      where: {
        userId,
        deletedAt: null,
        note: {
          deletedAt: null,
          // A question asked inside a task's description belongs to that task.
          // Without this it lands on the dashboard's unanswered card linking to
          // /notes/:id — a route that renders a bare description note.
          taskId: null,
        },
        ...this.getAnsweredWhereClause(includeAnswered),
      },
      include: {
        note: {
          select: {
            title: true,
            notebook: {
              select: {
                title: true,
              },
            },
          },
        },
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
    this.logger.debug(`Found ${questions.length} questions for user ${userId}`);

    const objs = questions.map((question) => {
      return plainToInstance(QuestionEntity, {
        ...question,
        noteTitle: question.note?.title,
        notebookName: question.note?.notebook?.title,
      });
    });
    return objs;
  }

  /**
   * Every question on one note, answered or not. The `<question>` node views
   * hydrate from this — they hold a copy of the question and answer in note
   * HTML, and the row is the side that the dashboard and the questions view
   * write to. Scoped by userId as well as noteId so it cannot read across users.
   */
  async getManyForNote(userId: string, noteId: string): Promise<QuestionEntity[]> {
    const questions = await this.prisma.question.findMany({
      where: {
        userId,
        noteId,
        deletedAt: null,
      },
      orderBy: {
        createdAt: 'asc',
      },
    });
    this.logger.debug(`Found ${questions.length} questions on note ${noteId}`);
    return questions.map((question) => plainToInstance(QuestionEntity, question));
  }

  async create(
    userId: string,
    noteId: string,
    createQuestionDto: CreateQuestionDto,
  ): Promise<QuestionEntity> {
    this.logger.debug(`Creating question for user ${userId}`);
    const note = await this.prisma.note.findFirst({
      where: {
        id: noteId,
        notebook: {
          userId,
        },
      },
    });

    if (!note) {
      this.logger.warn(`Note not found for user ${userId} and noteId ${noteId}`);
      throw new NotFoundException('Note not found');
    }

    const question = await this.prisma.question.create({
      data: {
        ...createQuestionDto,
        noteId,
        userId,
      },
    });

    this.searchService.addQuestion(question, userId);

    this.logger.debug(`Question ID: ${question.id} created for user ${userId}`);
    return plainToInstance(QuestionEntity, question);
  }

  async delete(
    userId: string,
    questionId: string,
  ): Promise<QuestionEntity> {
    this.logger.debug(`Deleting question ${questionId} for user ${userId}`);
    const question = await this.prisma.question.update({
      where: {
        id: questionId,
        userId,
      },
      data: {
        deletedAt: new Date(),
      },
    });

    this.searchService.removeQuestion(questionId);

    this.logger.debug(`Question ${questionId} deleted for user ${userId}`);

    return plainToInstance(QuestionEntity, question);
  }

  async update(
    userId: string,
    questionId: string,
    noteId: string,
    updateQuestionDto: UpdateQuestionDto,
  ): Promise<QuestionEntity> {
    this.logger.debug(`Updating question ${questionId} for user ${userId} noteId ${noteId}`);
    const question = await this.prisma.question.update({
      where: {
        id: questionId,
        userId,
        noteId,
      },
      data: updateQuestionDto,
    });

    this.searchService.addQuestion(question, userId);

    this.logger.debug(`Question ${questionId} updated for user ${userId}`);
    return plainToInstance(QuestionEntity, question);
  }

  private getAnsweredWhereClause(includeAnswered: boolean): Prisma.QuestionWhereInput {
    if (includeAnswered) {
      return {};
    }
    this.logger.debug('Getting unanswered questions');
    return {
      OR: [
        { answer: null },
        { answer: '' },
      ],
    };
  }
}
