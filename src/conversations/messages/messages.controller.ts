import { Body, Controller, Get, Post, Param, Query } from '@nestjs/common';
import type { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';
import { CurrentUser } from '@quickdialog/common/decorators/current-user.decorator.js';
import { Roles } from '@quickdialog/common/decorators/roles.decorator.js';
import { UserRole } from '@quickdialog/generated/prisma/browser.js';

import {
  listMessagesQuerySchema,
  ListMessagesQueryDTO,
} from '../schemas/conversation.schema.js';
import { MessagesService } from './messages.service.js';
import {
  ApiListMessagesDocs,
  ApiSendMessagesDocs,
} from '@quickdialog/swagger/decorators/messages.decorator.js';
import {
  ConversationMessagesParamDTO,
  conversationMessagesParamSchema,
  SendMessageDTO,
  sendMessageSchema,
} from '../schemas/messages.schema.js';

@Roles(UserRole.OWNER, UserRole.STAFF)
@Controller('conversations/:conversationId/messages')
export class MessagesController {
  constructor(private readonly messagesService: MessagesService) {}

  @Get()
  @ApiListMessagesDocs()
  findMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationMessagesParamSchema })
    { conversationId }: ConversationMessagesParamDTO,
    @Query({ schema: listMessagesQuerySchema })
    query: ListMessagesQueryDTO,
  ) {
    return this.messagesService.findMessages(
      user.hotelId!,
      conversationId,
      query,
    );
  }

  @Post()
  @ApiSendMessagesDocs()
  sendMessage(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationMessagesParamSchema })
    { conversationId }: ConversationMessagesParamDTO,
    @Body({ schema: sendMessageSchema })
    body: SendMessageDTO,
  ) {
    return this.messagesService.sendMessage(
      user.hotelId!,
      user.userId!,
      conversationId,
      body,
    );
  }
}
