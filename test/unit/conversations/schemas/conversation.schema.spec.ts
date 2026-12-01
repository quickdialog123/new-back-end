import { describe, expect, it } from 'vitest';
import {
  conversationIdParamSchema,
  createConversationSchema,
  listConversationsQuerySchema,
  listMessagesQuerySchema,
  markConversationAsReadSchema,
  updateConversationSchema,
} from '@quickdialog/conversations/schemas/conversation.schema.js';

describe('conversation schemas', () => {
  const id = '11111111-1111-4111-8111-111111111111';

  it('validates UUID request fields and supported status values', () => {
    expect(createConversationSchema.safeParse({ guestId: id }).success).toBe(
      true,
    );
    expect(conversationIdParamSchema.safeParse({ id: 'invalid' }).success).toBe(
      false,
    );
    expect(
      markConversationAsReadSchema.safeParse({ lastReadMessageId: 'invalid' })
        .success,
    ).toBe(false);
    expect(
      updateConversationSchema.safeParse({ status: 'CLOSED' }).success,
    ).toBe(true);
    expect(
      updateConversationSchema.safeParse({ status: 'INVALID' }).success,
    ).toBe(false);
  });

  it('applies bounded pagination defaults and boolean query parsing', () => {
    expect(
      listConversationsQuerySchema.parse({ unreadOnly: 'true', limit: '5' }),
    ).toMatchObject({ unreadOnly: true, limit: 5 });
    expect(
      listConversationsQuerySchema.safeParse({ limit: '101' }).success,
    ).toBe(false);
    expect(listMessagesQuerySchema.parse({})).toEqual({ limit: 30 });
  });
});
