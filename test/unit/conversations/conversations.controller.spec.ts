import { describe, expect, it, vi } from 'vitest';
import { ConversationsController } from '@quickdialog/conversations/conversations.controller.js';

describe('ConversationsController', () => {
  it('delegates all requests with the authenticated hotel', async () => {
    const service = {
      findOrCreate: vi.fn(),
      findAll: vi.fn(),
      findOne: vi.fn(),
      findMessages: vi.fn(),
      markAsRead: vi.fn(),
      update: vi.fn(),
    };
    const controller = new ConversationsController(service as never);
    const user = { hotelId: 'hotel-id' };
    const id = { id: 'conversation-id' };
    const query = { limit: 20, unreadOnly: false };
    const input = { guestId: 'guest-id' };

    await Promise.all([
      controller.findOrCreate(user as never, input as never),
      controller.findAll(user as never, query),
      controller.findOne(user as never, id as never),
      controller.findMessages(user as never, id as never, { limit: 30 }),
      controller.markAsRead(user as never, id as never, {
        lastReadMessageId: 'message-id',
      }),
      controller.update(user as never, id as never, { status: 'CLOSED' }),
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
  });
});
