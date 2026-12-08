import { Module } from '@nestjs/common';

import { RealtimeModule } from '@quickdialog/realtime/realtime.module.js';

import { ConversationsController } from './conversations.controller.js';
import { ConversationsService } from './conversations.service.js';
import { MessagesController } from './messages/messages.controller.js';
import { MessagesService } from './messages/messages.service.js';
import { WhatsappModule } from '@quickdialog/whatsapp/whatsapp.module.js';

@Module({
  imports: [RealtimeModule, WhatsappModule],
  controllers: [ConversationsController, MessagesController],
  providers: [ConversationsService, MessagesService],
  exports: [MessagesService],
})
export class ConversationsModule {}
