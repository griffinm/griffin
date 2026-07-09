import { Module } from '@nestjs/common';
import { PrismaModule } from '../prisma/prisma.module';
import { ShareController } from './share.controller';
import { ShareService } from './share.service';

/**
 * Public note sharing. Intentionally imports only PrismaModule (no AuthModule) —
 * the share endpoint is unauthenticated and queries Prisma directly so it never
 * pulls in an authenticated service.
 */
@Module({
  imports: [PrismaModule],
  controllers: [ShareController],
  providers: [ShareService],
})
export class ShareModule {}
