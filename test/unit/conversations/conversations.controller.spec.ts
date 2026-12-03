import { describe, expect, it, vi } from 'vitest';
import { ConversationsController } from '@quickdialog/conversations/conversations.controller.js';
import type { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';

describe('ConversationsController', () => {
  it('delegates all requests with the authenticated user and hotel', async () => {
    const service = {
      findOrCreate: vi.fn(),
      findAll: vi.fn(),
      findOne: vi.fn(),
      findMessages: vi.fn(),
      markAsRead: vi.fn(),
      update: vi.fn(),
      assign: vi.fn(),
      unassign: vi.fn(),
    };

    const controller = new ConversationsController(service as never);

    const user: AuthenticatedUser = {
      userId: 'user-id',
      hotelId: 'hotel-id',
      sessionId: 'session-id',
      role: 'STAFF',
    };

    const id = { id: 'conversation-id' };
    const query = { limit: 20, unreadOnly: false };
    const input = { guestId: 'guest-id' };

    await Promise.all([
      controller.findOrCreate(user, input),
      controller.findAll(user, query),
      controller.findOne(user, id),
      controller.findMessages(user, id, { limit: 30 }),
      controller.markAsRead(user, id, {
        lastReadMessageId: 'message-id',
      }),
      controller.update(user, id, { status: 'CLOSED' }),
      controller.assign(user, id),
      controller.unassign(user, id),
    ]);

    expect(service.findOrCreate).toHaveBeenCalledWith('hotel-id', input);

    expect(service.findAll).toHaveBeenCalledWith('hotel-id', query);

    expect(service.findOne).toHaveBeenCalledWith('hotel-id', 'conversation-id');

    expect(service.findMessages).toHaveBeenCalledWith(
      'hotel-id',
      'conversation-id',
      { limit: 30 },
    );

    expect(service.markAsRead).toHaveBeenCalledWith(
      'hotel-id',
      'conversation-id',
      { lastReadMessageId: 'message-id' },
    );

    expect(service.update).toHaveBeenCalledWith('hotel-id', 'conversation-id', {
      status: 'CLOSED',
    });

    expect(service.assign).toHaveBeenCalledExactlyOnceWith(
      user,
      'conversation-id',
    );

    expect(service.unassign).toHaveBeenCalledExactlyOnceWith(
      user,
      'conversation-id',
    );
  });
});
