import {
  ClassSerializerInterceptor,
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { SearchService } from './search.service';
import { AuthGuard } from '../auth/auth.guard';
import type { RequestWithUser } from "@griffin/types";
import { SearchResultsDto } from "./dto/search-results.dto";

@Controller('search')
@UseInterceptors(ClassSerializerInterceptor)
export class SearchController {
  constructor(private readonly searchService: SearchService) {}
  
  @Get()
  @UseGuards(AuthGuard)
  async search(
    @Query('query') query: string,
    @Query('collection') collection: 'notes' | 'tasks' | 'questions' | 'all' = 'notes',
    @Query('notebookId') notebookId: string,
    @Req() req: RequestWithUser
  ): Promise<SearchResultsDto> {
    return this.searchService.search(query, req.user.id, collection, notebookId);
  }

  // Guarded like every other route here. AuthGuard reads the `jwt` cookie, so
  // a signed-in browser can still hit this — which matters, because
  // Dockerfile.api does not copy src/scripts, making this the only reindex
  // path that exists in production.
  @Get('rebuild')
  @UseGuards(AuthGuard)
  async rebuildIndex() {
    return this.searchService.rebuildIndex();
  }
}
