import { describe, expect, it, vi } from 'vitest';
import type { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';
vi.mock('@quickdialog/conversations/messages/messages.service.js', () => ({
  MessagesService: class {},
}));
import { MessagesController } from '@quickdialog/conversations/messages/messages.controller.js';

describe('MessagesController', () => {
  it('lists messages for the authenticated user hotel and conversation', async () => {
    const messagesService = { findMessages: vi.fn() };
    const controller = new MessagesController(messagesService as never);
    const user: AuthenticatedUser = {
      userId: 'user-id',
      hotelId: 'hotel-id',
      sessionId: 'session-id',
      role: 'STAFF',
    };
    const params = { conversationId: 'conversation-id' };
    const query = { cursor: 'cursor-id', limit: 15 };

    await controller.findMessages(user, params, query);

    expect(messagesService.findMessages).toHaveBeenCalledExactlyOnceWith(
      'hotel-id',
      'conversation-id',
      query,
    );
  });

  it('sends a message for the authenticated user and conversation', async () => {
    const result = { id: 'message-id' };
    const messagesService = { sendMessage: vi.fn().mockResolvedValue(result) };
    const controller = new MessagesController(messagesService as never);
    const user: AuthenticatedUser = {
      userId: 'user-id',
      hotelId: 'hotel-id',
      sessionId: 'session-id',
      role: 'STAFF',
    };
    const params = { conversationId: 'conversation-id' };
    const body = {
      type: 'TEXT',
      content: 'Hello',
      idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
    } as never;

    await expect(controller.sendMessage(user, params, body)).resolves.toBe(
      result,
    );

    expect(messagesService.sendMessage).toHaveBeenCalledExactlyOnceWith(
      'hotel-id',
      'user-id',
      'conversation-id',
      body,
    );
  });
});
