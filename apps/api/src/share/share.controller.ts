import { Controller, Get, Param } from '@nestjs/common';
import { PublicSharedNote, ShareService } from './share.service';

/**
 * Public, UNAUTHENTICATED surface for viewing a shared note. There is no
 * `AuthGuard` here by design — access is gated solely by possession of the
 * unguessable share token. Kept in its own controller (rather than on the
 * guarded `notes` controller) so the "no guard" boundary is unmistakable.
 */
@Controller('share')
export class ShareController {
  constructor(private shareService: ShareService) {}

  @Get(':token')
  async getSharedNote(@Param('token') token: string): Promise<PublicSharedNote> {
    return this.shareService.getByToken(token);
  }
}
