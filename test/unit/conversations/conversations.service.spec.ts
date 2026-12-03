import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';

import type { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';
import { UserRole } from '@quickdialog/generated/prisma/client.js';
import { ConversationsService } from '@quickdialog/conversations/conversations.service.js';

const hotelId = '11111111-1111-4111-8111-111111111111';
const guestId = '22222222-2222-4222-8222-222222222222';
const conversationId = '33333333-3333-4333-8333-333333333333';

function conversation(overrides: Record<string, unknown> = {}) {
  return {
    id: conversationId,
    hotelId,
    guestId,
    whatsappAccountId: '44444444-4444-4444-8444-444444444444',
    userId: null,
    status: 'OPEN',
    unreadCount: 1,
    lastMessageAt: new Date('2026-01-02T10:00:00.000Z'),
    lastIncomingAt: new Date('2026-01-02T09:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-02T10:00:00.000Z'),
    guest: {
      id: guestId,
      firstName: 'Ada',
      lastName: 'Lovelace',
      phoneNumber: '+15550000000',
      floorNumber: 4,
      roomNumber: 10,
      checkInDate: new Date('2026-01-01T15:00:00.000Z'),
      checkOutDate: new Date('2026-01-05T11:00:00.000Z'),
      marketingConsent: true,
      address: '4 Analytical Engine Way',
    },
    user: null,
    whatsappAccount: {
      id: '44444444-4444-4444-8444-444444444444',
      displayPhoneNumber: '+15551111111',
      verifiedName: 'Hotel',
      status: 'CONNECTED',
    },
    messages: [],
    ...overrides,
  };
}

describe('ConversationsService', () => {
  it('creates a conversation once and notifies only on creation', async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 1 });
    const findUniqueOrThrow = vi.fn().mockResolvedValue(conversation());
    const realtime = { notifyConversation: vi.fn() };
    const service = new ConversationsService(
      {
        guest: { findFirst: vi.fn().mockResolvedValue({ id: guestId }) },
        whatsAppAccount: {
          findFirst: vi
            .fn()
            .mockResolvedValue({ id: '44444444-4444-4444-8444-444444444444' }),
        },
        conversation: { createMany, findUniqueOrThrow },
      } as never,
      realtime as never,
    );

    await expect(
      service.findOrCreate(hotelId, { guestId }),
    ).resolves.toMatchObject({ id: conversationId });
    expect(createMany).toHaveBeenCalledWith({
      data: {
        hotelId,
        guestId,
        whatsappAccountId: '44444444-4444-4444-8444-444444444444',
      },
      skipDuplicates: true,
    });
    expect(realtime.notifyConversation).toHaveBeenCalledWith(
      hotelId,
      'conversation.created',
      conversationId,
    );

    createMany.mockResolvedValueOnce({ count: 0 });
    await service.findOrCreate(hotelId, { guestId });
    expect(realtime.notifyConversation).toHaveBeenCalledTimes(1);
  });

  it('rejects missing/cross-hotel guests and missing WhatsApp accounts', async () => {
    const accountFindFirst = vi.fn();
    const service = new ConversationsService(
      {
        guest: { findFirst: vi.fn().mockResolvedValue(null) },
        whatsAppAccount: { findFirst: accountFindFirst },
      } as never,
      {} as never,
    );
    await expect(
      service.findOrCreate(hotelId, { guestId }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(accountFindFirst).not.toHaveBeenCalled();

    const noAccount = new ConversationsService(
      {
        guest: { findFirst: vi.fn().mockResolvedValue({ id: guestId }) },
        whatsAppAccount: { findFirst: vi.fn().mockResolvedValue(null) },
      } as never,
      {} as never,
    );
    await expect(
      noAccount.findOrCreate(hotelId, { guestId }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('lists hotel conversations with safe cursor pagination and filters', async () => {
    const findMany = vi
      .fn()
      .mockResolvedValue([
        conversation(),
        conversation({ id: '55555555-5555-4555-8555-555555555555' }),
      ]);
    const service = new ConversationsService(
      { conversation: { findMany, findFirst: vi.fn() } } as never,
      {} as never,
    );
    const result = await service.findAll(hotelId, {
      search: 'Ada Lovelace',
      status: 'OPEN',
      unreadOnly: true,
      limit: 1,
    });
    expect(result).toMatchObject({ hasMore: true, nextCursor: conversationId });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          hotelId,
          status: 'OPEN',
          unreadCount: { gt: 0 },
        }),
        take: 2,
      }),
    );

    const invalidCursor = new ConversationsService(
      { conversation: { findFirst: vi.fn().mockResolvedValue(null) } } as never,
      {} as never,
    );
    await expect(
      invalidCursor.findAll(hotelId, {
        cursor: conversationId,
        limit: 20,
        unreadOnly: false,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('uses timestamp/ID and null-message cursor boundaries', async () => {
    const findFirst = vi
      .fn()
      .mockResolvedValueOnce({
        id: conversationId,
        lastMessageAt: new Date('2026-01-02T10:00:00.000Z'),
      })
      .mockResolvedValueOnce({ id: conversationId, lastMessageAt: null });
    const findMany = vi.fn().mockResolvedValue([]);
    const service = new ConversationsService(
      { conversation: { findFirst, findMany } } as never,
      {} as never,
    );

    await service.findAll(hotelId, {
      cursor: conversationId,
      limit: 20,
      unreadOnly: false,
    });
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ AND: expect.any(Array) }),
      }),
    );
    await service.findAll(hotelId, {
      cursor: conversationId,
      limit: 20,
      unreadOnly: false,
    });
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          AND: expect.arrayContaining([
            expect.objectContaining({
              lastMessageAt: null,
              id: { lt: conversationId },
            }),
          ]),
        }),
      }),
    );
  });

  it('returns details only for the current hotel and calculates the service window', async () => {
    const findFirst = vi.fn().mockResolvedValue(conversation());
    const service = new ConversationsService(
      {
        conversation: { findFirst },
      } as never,
      {} as never,
    );
    await expect(
      service.findOne(hotelId, conversationId),
    ).resolves.toMatchObject({
      id: conversationId,
      windowExpiresAt: new Date('2026-01-03T09:00:00.000Z'),
      lastMessage: null,
      guest: {
        floorNumber: 4,
        roomNumber: 10,
        checkInDate: new Date('2026-01-01T15:00:00.000Z'),
        checkOutDate: new Date('2026-01-05T11:00:00.000Z'),
        marketingConsent: true,
        address: '4 Analytical Engine Way',
      },
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          guest: {
            select: expect.objectContaining({
              floorNumber: true,
              checkInDate: true,
              checkOutDate: true,
              roomNumber: true,
              marketingConsent: true,
              address: true,
            }),
          },
        }),
      }),
    );

    const missing = new ConversationsService(
      { conversation: { findFirst: vi.fn().mockResolvedValue(null) } } as never,
      {} as never,
    );
    await expect(
      missing.findOne(hotelId, conversationId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('paginates messages by timestamp and ID and rejects cross-conversation cursors', async () => {
    const messageFindMany = vi
      .fn()
      .mockResolvedValue([{ id: 'message-2' }, { id: 'message-1' }]);
    const service = new ConversationsService(
      {
        conversation: {
          findFirst: vi.fn().mockResolvedValue({ id: conversationId }),
        },
        message: {
          findFirst: vi.fn().mockResolvedValue({
            id: 'message-2',
            timestamp: new Date('2026-01-02T10:00:00.000Z'),
          }),
          findMany: messageFindMany,
        },
      } as never,
      {} as never,
    );
    await expect(
      service.findMessages(hotelId, conversationId, {
        cursor: 'message-2',
        limit: 1,
      }),
    ).resolves.toEqual({
      items: [{ id: 'message-2' }],
      nextCursor: 'message-2',
      hasMore: true,
    });
    expect(messageFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ OR: expect.any(Array) }),
        take: 2,
      }),
    );

    const invalid = new ConversationsService(
      {
        conversation: {
          findFirst: vi.fn().mockResolvedValue({ id: conversationId }),
        },
        message: { findFirst: vi.fn().mockResolvedValue(null) },
      } as never,
      {} as never,
    );
    await expect(
      invalid.findMessages(hotelId, conversationId, {
        cursor: 'message-2',
        limit: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('marks only unread incoming messages and notifies only for a state change', async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const realtime = { notifyConversation: vi.fn() };
    const tx = {
      $queryRaw: vi
        .fn()
        .mockResolvedValue([{ id: conversationId, unreadCount: 2 }]),
      message: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'message-id',
          createdAt: new Date('2026-01-02T10:00:00Z'),
          timestamp: new Date('2026-01-02T10:00:00Z'),
        }),
        updateMany,
        count: vi.fn().mockResolvedValue(1),
      },
      conversation: { update: vi.fn() },
    };
    const service = new ConversationsService(
      { $transaction: vi.fn((callback) => callback(tx)) } as never,
      realtime as never,
    );

    await expect(
      service.markAsRead(hotelId, conversationId, {
        lastReadMessageId: 'message-id',
      }),
    ).resolves.toEqual({ conversationId, unreadCount: 1, markedAsRead: 1 });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ direction: 'INCOMING', readAt: null }),
      }),
    );
    expect(realtime.notifyConversation).toHaveBeenCalledWith(
      hotelId,
      'conversation.updated',
      conversationId,
    );

    tx.$queryRaw.mockResolvedValue([{ id: conversationId, unreadCount: 1 }]);
    tx.message.updateMany.mockResolvedValue({ count: 0 });
    tx.message.count.mockResolvedValue(1);
    await service.markAsRead(hotelId, conversationId, {
      lastReadMessageId: 'message-id',
    });
    expect(realtime.notifyConversation).toHaveBeenCalledTimes(1);
  });

  it('rejects missing conversations and message boundaries when marking as read', async () => {
    const missingConversation = new ConversationsService(
      {
        $transaction: vi.fn((callback) =>
          callback({ $queryRaw: vi.fn().mockResolvedValue([]) }),
        ),
      } as never,
      {} as never,
    );
    await expect(
      missingConversation.markAsRead(hotelId, conversationId, {
        lastReadMessageId: 'message-id',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    const missingBoundary = new ConversationsService(
      {
        $transaction: vi.fn((callback) =>
          callback({
            $queryRaw: vi
              .fn()
              .mockResolvedValue([{ id: conversationId, unreadCount: 0 }]),
            message: { findFirst: vi.fn().mockResolvedValue(null) },
          }),
        ),
      } as never,
      {} as never,
    );
    await expect(
      missingBoundary.markAsRead(hotelId, conversationId, {
        lastReadMessageId: 'message-id',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects message requests for missing or cross-hotel conversations', async () => {
    const service = new ConversationsService(
      { conversation: { findFirst: vi.fn().mockResolvedValue(null) } } as never,
      {} as never,
    );
    await expect(
      service.findMessages(hotelId, conversationId, { limit: 30 }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('updates only the hotel conversation and emits an update', async () => {
    const realtime = { notifyConversation: vi.fn() };
    const update = vi
      .fn()
      .mockResolvedValue(conversation({ status: 'CLOSED' }));
    const service = new ConversationsService(
      { conversation: { update } } as never,
      realtime as never,
    );
    await expect(
      service.update(hotelId, conversationId, { status: 'CLOSED' }),
    ).resolves.toMatchObject({ status: 'CLOSED' });
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: conversationId, hotelId },
        data: { status: 'CLOSED' },
      }),
    );
    expect(realtime.notifyConversation).toHaveBeenCalledWith(
      hotelId,
      'conversation.updated',
      conversationId,
    );
  });
});

describe('Conversation assignment', () => {
  const staff: AuthenticatedUser = {
    userId: '55555555-5555-4555-8555-555555555555',
    sessionId: 'staff-session',
    hotelId,
    role: UserRole.STAFF,
  };
  const owner: AuthenticatedUser = {
    userId: '66666666-6666-4666-8666-666666666666',
    sessionId: 'owner-session',
    hotelId,
    role: UserRole.OWNER,
  };
  const otherUserId = '77777777-7777-4777-8777-777777777777';

  function setup(
    count: number,
    record: ReturnType<typeof conversation> | null,
  ) {
    const updateMany = vi.fn().mockResolvedValue({ count });
    const findFirst = vi.fn().mockResolvedValue(record);
    const notifyConversation = vi.fn();
    const service = new ConversationsService(
      { conversation: { updateMany, findFirst } } as never,
      { notifyConversation } as never,
    );
    return { service, updateMany, findFirst, notifyConversation };
  }

  describe('assign', () => {
    it.each([staff, owner])(
      'allows $role to assign an available conversation',
      async (user) => {
        const { service, updateMany, findFirst, notifyConversation } = setup(
          1,
          conversation({
            userId: user.userId,
            user: { id: user.userId, fullName: 'Assigned User' },
          }),
        );

        await expect(
          service.assign(user, conversationId),
        ).resolves.toMatchObject({
          id: conversationId,
          userId: user.userId,
          user: { id: user.userId },
        });
        expect(updateMany).toHaveBeenCalledWith({
          where: { id: conversationId, hotelId, status: 'OPEN', userId: null },
          data: { userId: user.userId },
        });
        expect(findFirst).toHaveBeenCalledWith(
          expect.objectContaining({ where: { id: conversationId, hotelId } }),
        );
        expect(notifyConversation).toHaveBeenCalledExactlyOnceWith(
          hotelId,
          'conversation.updated',
          conversationId,
        );
      },
    );

    it('does not emit an event when already assigned to the same user', async () => {
      const { service, notifyConversation } = setup(
        0,
        conversation({ userId: staff.userId }),
      );
      await expect(
        service.assign(staff, conversationId),
      ).resolves.toMatchObject({
        userId: staff.userId,
      });
      expect(notifyConversation).not.toHaveBeenCalled();
    });

    it.each([staff, owner])(
      'rejects $role when another user is assigned',
      async (user) => {
        const { service, notifyConversation } = setup(
          0,
          conversation({ userId: otherUserId }),
        );
        await expect(
          service.assign(user, conversationId),
        ).rejects.toBeInstanceOf(ConflictException);
        expect(notifyConversation).not.toHaveBeenCalled();
      },
    );

    it('rejects assignment when the conversation is closed', async () => {
      const { service, notifyConversation } = setup(
        0,
        conversation({ status: 'CLOSED' }),
      );
      await expect(
        service.assign(staff, conversationId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(notifyConversation).not.toHaveBeenCalled();
    });

    it('rejects missing or cross-hotel conversations', async () => {
      const { service, notifyConversation } = setup(0, null);
      await expect(
        service.assign(staff, conversationId),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(notifyConversation).not.toHaveBeenCalled();
    });
  });

  describe('unassign', () => {
    it('allows staff to release their assignment', async () => {
      const { service, updateMany, notifyConversation } = setup(
        1,
        conversation(),
      );
      await expect(
        service.unassign(staff, conversationId),
      ).resolves.toMatchObject({
        userId: null,
        user: null,
      });
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: conversationId, hotelId, userId: staff.userId },
        data: { userId: null },
      });
      expect(notifyConversation).toHaveBeenCalledExactlyOnceWith(
        hotelId,
        'conversation.updated',
        conversationId,
      );
    });

    it('allows owner to force unassign a conversation', async () => {
      const { service, updateMany, notifyConversation } = setup(
        1,
        conversation(),
      );
      await expect(
        service.unassign(owner, conversationId),
      ).resolves.toMatchObject({
        userId: null,
      });
      expect(updateMany).toHaveBeenCalledWith({
        where: { id: conversationId, hotelId, userId: { not: null } },
        data: { userId: null },
      });
      expect(notifyConversation).toHaveBeenCalledExactlyOnceWith(
        hotelId,
        'conversation.updated',
        conversationId,
      );
    });

    it('rejects staff trying to unassign another user', async () => {
      const { service, notifyConversation } = setup(
        0,
        conversation({ userId: otherUserId }),
      );
      await expect(
        service.unassign(staff, conversationId),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(notifyConversation).not.toHaveBeenCalled();
    });

    it.each([staff, owner])(
      'does not emit an event when already unassigned ($role)',
      async (user) => {
        const { service, notifyConversation } = setup(0, conversation());
        await expect(
          service.unassign(user, conversationId),
        ).resolves.toMatchObject({
          userId: null,
        });
        expect(notifyConversation).not.toHaveBeenCalled();
      },
    );

    it('allows unassignment of a closed conversation', async () => {
      const { service, notifyConversation } = setup(
        1,
        conversation({ status: 'CLOSED' }),
      );
      await expect(
        service.unassign(staff, conversationId),
      ).resolves.toMatchObject({
        status: 'CLOSED',
        userId: null,
      });
      expect(notifyConversation).toHaveBeenCalledTimes(1);
    });

    it.each([staff, owner])(
      'rejects missing or cross-hotel conversations ($role)',
      async (user) => {
        const { service, notifyConversation } = setup(0, null);
        await expect(
          service.unassign(user, conversationId),
        ).rejects.toBeInstanceOf(NotFoundException);
        expect(notifyConversation).not.toHaveBeenCalled();
      },
    );

    it('rejects when assignment changes during the operation', async () => {
      const { service, notifyConversation } = setup(
        0,
        conversation({ userId: otherUserId }),
      );
      await expect(
        service.unassign(owner, conversationId),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(notifyConversation).not.toHaveBeenCalled();
    });
  });
});
