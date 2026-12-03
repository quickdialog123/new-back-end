import { Module } from '@nestjs/common';

import { RealtimeModule } from '@quickdialog/realtime/realtime.module.js';

import { ConversationsController } from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';

@Module({
  imports: [RealtimeModule],
  controllers: [ConversationsController],
  providers: [ConversationsService],
})
export class ConversationsModule {}
