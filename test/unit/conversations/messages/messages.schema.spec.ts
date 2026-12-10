import { describe, expect, it } from 'vitest';

import { sendMessageSchema } from '@quickdialog/conversations/schemas/messages.schema.js';

describe('sendMessageSchema', () => {
  it('requires a UUID idempotency key for text messages', () => {
    expect(
      sendMessageSchema.safeParse({ type: 'TEXT', content: 'Hello' }).success,
    ).toBe(false);
    expect(
      sendMessageSchema.safeParse({
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }).success,
    ).toBe(true);
  });
});
