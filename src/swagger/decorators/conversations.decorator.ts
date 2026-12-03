import { applyDecorators, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';

import { ConversationStatus } from '@quickdialog/generated/prisma/client.js';

import {
  conversationCreateRequestExample,
  conversationUpdateRequestExample,
  conversationResponseExample,
  emptyConversationResponseExample,
  conversationListResponseExample,
  messageListResponseExample,
  markConversationAsReadRequestExample,
  markConversationAsReadResponseExample,
} from '../examples/conversations.examples.js';

import {
  createConversationRequestSwaggerSchema,
  updateConversationRequestSwaggerSchema,
  markConversationAsReadRequestSwaggerSchema,
  conversationResponseSwaggerSchema,
  conversationListResponseSwaggerSchema,
  messageListResponseSwaggerSchema,
  markConversationAsReadResponseSwaggerSchema,
} from '../schemas/conversations.swagger.js';

import {
  ApiErrorResponse,
  ApiGlobalGuardResponses,
} from './common-response.decorator.js';

const protectedResponses = () =>
  applyDecorators(
    ApiBearerAuth('access-token'),
    ApiErrorResponse(
      HttpStatus.UNAUTHORIZED,
      'Missing or invalid access token',
    ),
    ApiGlobalGuardResponses(),
    ApiErrorResponse(
      HttpStatus.FORBIDDEN,
      'Insufficient permissions or invalid request origin',
    ),
  );

const conversationIdParam = ApiParam({
  name: 'id',
  format: 'uuid',
  example: conversationResponseExample.id,
});

export function ApiCreateConversationDocs() {
  return applyDecorators(
    protectedResponses(),

    ApiOperation({
      summary: 'Find or create a conversation',
      description:
        'Find an existing conversation or create a new one for a guest and the connected WhatsApp account of the authenticated hotel. Does not send a WhatsApp message.',
    }),

    ApiBody({
      schema: {
        ...createConversationRequestSwaggerSchema,
        example: conversationCreateRequestExample,
      },
      examples: {
        guest: {
          summary: 'Start a chat with a guest',
          value: conversationCreateRequestExample,
        },
      },
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Existing or newly created conversation returned',
      schema: {
        ...conversationResponseSwaggerSchema,
        example: emptyConversationResponseExample,
      },
    }),

    ApiErrorResponse(
      HttpStatus.BAD_REQUEST,
      'Invalid guest ID or request body',
    ),

    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Guest not found for the authenticated hotel',
    ),

    ApiErrorResponse(HttpStatus.CONFLICT, 'No connected WhatsApp account'),
  );
}

export function ApiListConversationsDocs() {
  return applyDecorators(
    protectedResponses(),

    ApiOperation({
      summary: 'List conversations for the authenticated hotel',
      description:
        'Returns paginated conversations ordered by latest message activity. Supports guest search, status filtering and unread filtering.',
    }),

    ApiQuery({
      name: 'search',
      required: false,
      type: String,
      description: 'Search by guest name or phone number',
      schema: {
        type: 'string',
        maxLength: 100,
      },
      example: 'Sam Guest',
    }),

    ApiQuery({
      name: 'status',
      required: false,
      enum: ConversationStatus,
      description: 'Filter by conversation status',
    }),

    ApiQuery({
      name: 'unreadOnly',
      required: false,
      description: 'Return only conversations with unread messages',
      schema: {
        type: 'boolean',
        default: false,
      },
    }),

    ApiQuery({
      name: 'cursor',
      required: false,
      description: 'nextCursor returned by the previous page',
      schema: {
        type: 'string',
        format: 'uuid',
      },
    }),

    ApiQuery({
      name: 'limit',
      required: false,
      description: 'Number of conversations per page',
      schema: {
        type: 'integer',
        minimum: 1,
        maximum: 100,
        default: 20,
      },
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Paginated conversations returned',
      schema: {
        ...conversationListResponseSwaggerSchema,
        example: conversationListResponseExample,
      },
    }),

    ApiErrorResponse(
      HttpStatus.BAD_REQUEST,
      'Invalid query parameters or conversation cursor',
    ),
  );
}

export function ApiGetConversationDocs() {
  return applyDecorators(
    protectedResponses(),
    conversationIdParam,

    ApiOperation({
      summary: 'Get a conversation',
      description:
        'Returns conversation details, guest information, shared unread count, latest message and customer service window information.',
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Conversation returned',
      schema: {
        ...conversationResponseSwaggerSchema,
        example: conversationResponseExample,
      },
    }),

    ApiErrorResponse(HttpStatus.BAD_REQUEST, 'Invalid conversation ID'),

    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Conversation not found for the authenticated hotel',
    ),
  );
}

export function ApiListConversationMessagesDocs() {
  return applyDecorators(
    protectedResponses(),
    conversationIdParam,

    ApiOperation({
      summary: 'List messages of a conversation',
      description:
        'Returns messages from newest to oldest. Use nextCursor to load older messages when scrolling up in the chat interface.',
    }),

    ApiQuery({
      name: 'cursor',
      required: false,
      description:
        'nextCursor from the previous page. Omit to retrieve the latest messages.',
      schema: {
        type: 'string',
        format: 'uuid',
      },
    }),

    ApiQuery({
      name: 'limit',
      required: false,
      description: 'Number of messages per page',
      schema: {
        type: 'integer',
        minimum: 1,
        maximum: 100,
        default: 30,
      },
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Paginated messages returned',
      schema: {
        ...messageListResponseSwaggerSchema,
        example: messageListResponseExample,
      },
    }),

    ApiErrorResponse(
      HttpStatus.BAD_REQUEST,
      'Invalid conversation ID, query parameters or message cursor',
    ),

    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Conversation not found for the authenticated hotel',
    ),
  );
}

export function ApiMarkConversationAsReadDocs() {
  return applyDecorators(
    protectedResponses(),
    conversationIdParam,

    ApiOperation({
      summary: 'Mark conversation messages as read',
      description:
        'Updates the shared read state of incoming messages through the provided message boundary and recalculates the unread count. Emits conversation.updated when the read state changes.',
    }),

    ApiBody({
      schema: {
        ...markConversationAsReadRequestSwaggerSchema,
        example: markConversationAsReadRequestExample,
      },
      examples: {
        read: {
          summary: 'Mark messages as read',
          value: markConversationAsReadRequestExample,
        },
      },
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Shared unread state updated',
      schema: {
        ...markConversationAsReadResponseSwaggerSchema,
        example: markConversationAsReadResponseExample,
      },
    }),

    ApiErrorResponse(
      HttpStatus.BAD_REQUEST,
      'Invalid request or message does not belong to the conversation',
    ),

    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Conversation not found for the authenticated hotel',
    ),
  );
}

export function ApiUpdateConversationDocs() {
  return applyDecorators(
    protectedResponses(),
    conversationIdParam,

    ApiOperation({
      summary: 'Close or reopen a conversation',
      description:
        'Updates the conversation status without deleting its message history. Emits conversation.updated after the database update.',
    }),

    ApiBody({
      schema: {
        ...updateConversationRequestSwaggerSchema,
        example: conversationUpdateRequestExample,
      },
      examples: {
        close: {
          summary: 'Close conversation',
          value: {
            status: ConversationStatus.CLOSED,
          },
        },
        reopen: {
          summary: 'Reopen conversation',
          value: {
            status: ConversationStatus.OPEN,
          },
        },
      },
    }),

    ApiResponse({
      status: HttpStatus.OK,
      description: 'Conversation updated',
      schema: {
        ...conversationResponseSwaggerSchema,
        example: {
          ...conversationResponseExample,
          status: ConversationStatus.CLOSED,
        },
      },
    }),

    ApiErrorResponse(
      HttpStatus.BAD_REQUEST,
      'Invalid conversation ID or status',
    ),

    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Conversation not found for the authenticated hotel',
    ),
  );
}

export function ApiAssignConversationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Assign conversation to the authenticated user',
    }),
    ApiOkResponse({
      description: 'Conversation assigned successfully',
    }),
    ApiNotFoundResponse({
      description: 'Conversation not found',
    }),
    ApiConflictResponse({
      description: 'Conversation is closed or already assigned',
    }),
  );
}

export function ApiUnassignConversationDocs() {
  return applyDecorators(
    ApiOperation({
      summary: 'Unassign a conversation',
    }),
    ApiOkResponse({
      description: 'Conversation unassigned successfully',
    }),
    ApiNotFoundResponse({
      description: 'Conversation not found',
    }),
    ApiForbiddenResponse({
      description: 'Only the assigned user or owner can unassign',
    }),
  );
}
