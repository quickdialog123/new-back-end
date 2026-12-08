import { applyDecorators, HttpStatus } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiParam,
  ApiQuery,
  ApiResponse,
} from '@nestjs/swagger';
import { messageListResponseExample } from '../examples/conversations.examples.js';
import { messageListResponseSwaggerSchema } from '../schemas/conversations.swagger.js';
import {
  ApiErrorResponse,
  ApiGlobalGuardResponses,
} from './common-response.decorator.js';

export function ApiListMessagesDocs() {
  return applyDecorators(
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
    ApiParam({
      name: 'conversationId',
      format: 'uuid',
      example: '2f4b9f21-8d54-4de7-9c4c-695be2e7d2f8',
    }),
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
      schema: { type: 'string', format: 'uuid' },
    }),
    ApiQuery({
      name: 'limit',
      required: false,
      description: 'Number of messages per page',
      schema: { type: 'integer', minimum: 1, maximum: 100, default: 30 },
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

export function ApiSendMessagesDocs() {
  return applyDecorators(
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
    ApiParam({
      name: 'conversationId',
      format: 'uuid',
      example: '2f4b9f21-8d54-4de7-9c4c-695be2e7d2f8',
    }),
    ApiOperation({
      summary: 'Send a message in a conversation',
      description:
        'Sends TEXT messages to the guest associated with the conversation. Supply an idempotencyKey and reuse it when retrying the same send. Repeated requests do not send another message. TEMPLATE payloads are accepted by validation, but template sending is not implemented yet. No response body is returned.',
    }),
    ApiBody({
      schema: {
        oneOf: [
          {
            type: 'object',
            required: ['type', 'content', 'idempotencyKey'],
            properties: {
              type: { type: 'string', enum: ['TEXT'] },
              content: { type: 'string', minLength: 1, maxLength: 4096 },
              idempotencyKey: { type: 'string', format: 'uuid' },
            },
            example: {
              type: 'TEXT',
              content: 'Your room is ready.',
              idempotencyKey: 'da32e29e-25ab-48f7-8e72-3cef2b499512',
            },
          },
          {
            type: 'object',
            required: [
              'type',
              'templateName',
              'templateLanguage',
              'idempotencyKey',
            ],
            properties: {
              type: { type: 'string', enum: ['TEMPLATE'] },
              templateName: { type: 'string', minLength: 1 },
              templateLanguage: { type: 'string', minLength: 1 },
              idempotencyKey: { type: 'string', format: 'uuid' },
            },
            example: {
              type: 'TEMPLATE',
              templateName: 'booking_confirmation',
              templateLanguage: 'en_US',
              idempotencyKey: 'da32e29e-25ab-48f7-8e72-3cef2b499512',
            },
          },
        ],
      },
    }),
    ApiResponse({
      status: HttpStatus.CREATED,
      description:
        'No response body is returned. TEMPLATE requests are not sent until template sending is implemented.',
    }),
    ApiErrorResponse(HttpStatus.BAD_REQUEST, 'Invalid message body'),
    ApiErrorResponse(
      HttpStatus.CONFLICT,
      'Idempotency key was already used for a different message',
    ),
    ApiErrorResponse(
      HttpStatus.NOT_FOUND,
      'Conversation not found for the authenticated hotel',
    ),
  );
}
