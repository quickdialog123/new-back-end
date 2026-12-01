import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';
import { CurrentUser } from '@quickdialog/common/decorators/current-user.decorator.js';
import { Roles } from '@quickdialog/common/decorators/roles.decorator.js';
import { UserRole } from '@quickdialog/generated/prisma/client.js';
import {
  ApiCreateConversationDocs,
  ApiGetConversationDocs,
  ApiListConversationsDocs,
  ApiListConversationMessagesDocs,
  ApiMarkConversationAsReadDocs,
  ApiUpdateConversationDocs,
  ApiAssignConversationDocs,
  ApiUnassignConversationDocs,
} from '@quickdialog/swagger/decorators/conversations.decorator.js';
import { ConversationsService } from './conversations.service.js';
import {
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  markConversationAsReadSchema,
  updateConversationSchema,
  type CreateConversationDTO,
  type ConversationIdParamDTO,
  type ListConversationsQueryDTO,
  type ListMessagesQueryDTO,
  type MarkConversationAsReadDTO,
  type UpdateConversationDTO,
} from './schemas/conversation.schema.js';

@ApiTags('Conversations')
@Roles(UserRole.OWNER, UserRole.STAFF)
@Controller('conversations')
export class ConversationsController {
  constructor(private readonly conversationsService: ConversationsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  @ApiCreateConversationDocs()
  findOrCreate(
    @CurrentUser() user: AuthenticatedUser,
    @Body({ schema: createConversationSchema })
    input: CreateConversationDTO,
  ) {
    return this.conversationsService.findOrCreate(user.hotelId!, input);
  }

  @Get()
  @ApiListConversationsDocs()
  findAll(
    @CurrentUser() user: AuthenticatedUser,
    @Query({ schema: listConversationsQuerySchema })
    query: ListConversationsQueryDTO,
  ) {
    return this.conversationsService.findAll(user.hotelId!, query);
  }

  @Get(':id')
  @ApiGetConversationDocs()
  findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
  ) {
    return this.conversationsService.findOne(user.hotelId!, id);
  }

  @Get(':id/messages')
  @ApiListConversationMessagesDocs()
  findMessages(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
    @Query({ schema: listMessagesQuerySchema })
    query: ListMessagesQueryDTO,
  ) {
    return this.conversationsService.findMessages(user.hotelId!, id, query);
  }

  @Post(':id/read')
  @HttpCode(HttpStatus.OK)
  @ApiMarkConversationAsReadDocs()
  markAsRead(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
    @Body({ schema: markConversationAsReadSchema })
    input: MarkConversationAsReadDTO,
  ) {
    return this.conversationsService.markAsRead(user.hotelId!, id, input);
  }

  @Patch(':id')
  @ApiUpdateConversationDocs()
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
    @Body({ schema: updateConversationSchema })
    input: UpdateConversationDTO,
  ) {
    return this.conversationsService.update(user.hotelId!, id, input);
  }

  @Post(':id/assign')
  @HttpCode(HttpStatus.OK)
  @ApiAssignConversationDocs()
  assign(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
  ) {
    return this.conversationsService.assign(user, id);
  }

  @Post(':id/unassign')
  @HttpCode(HttpStatus.OK)
  @ApiUnassignConversationDocs()
  unassign(
    @CurrentUser() user: AuthenticatedUser,
    @Param({ schema: conversationIdParamSchema })
    { id }: ConversationIdParamDTO,
  ) {
    return this.conversationsService.unassign(user, id);
  }
}
