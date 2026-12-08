import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { describe, expect, it, vi } from 'vitest';
import { MessagesService } from '@quickdialog/conversations/messages/messages.service.js';
import { MessageStatus } from '@quickdialog/generated/prisma/client.js';
import { encryptMetaToken } from '@quickdialog/whatsapp/meta/meta-token.util.js';

const MOCK_DB_FIELDS = {
  hotelId: 'REPLACE_WITH_HOTEL_ID',
  whatsappAccountId: 'REPLACE_WITH_WHATSAPP_ACCOUNT_ID',
  wabaId: 'REPLACE_WITH_WHATSAPP_ACCOUNT_WABA_ID',
  phoneNumberId: 'REPLACE_WITH_WHATSAPP_ACCOUNT_PHONE_NUMBER_ID',
  guestId: 'REPLACE_WITH_GUEST_ID',
  guestPhoneNumber: 'REPLACE_WITH_GUEST_PHONE_NUMBER',
  conversationId: 'REPLACE_WITH_CONVERSATION_ID',
};

const incomingMessage = {
  wabaId: MOCK_DB_FIELDS.wabaId,
  phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
  metaMessageId: 'MOCK_META_MESSAGE_ID',
  from: MOCK_DB_FIELDS.guestPhoneNumber,
  type: 'text',
  text: 'Hello',
  timestamp: '1760000000',
};

const createMessagesService = (prisma: unknown) =>
  new MessagesService(
    prisma as never,
    {} as never,
    {} as never,
    { notifyMessage: vi.fn(), notifyConversation: vi.fn() } as never,
    {} as never,
  );

describe('MessagesService', () => {
  it('paginates messages by timestamp and ID', async () => {
    const messageFindMany = vi
      .fn()
      .mockResolvedValue([{ id: 'message-2' }, { id: 'message-1' }]);
    const service = createMessagesService({
      conversation: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: MOCK_DB_FIELDS.conversationId }),
      },
      message: {
        findFirst: vi.fn().mockResolvedValue({
          id: 'message-2',
          timestamp: new Date('2026-01-02T10:00:00.000Z'),
        }),
        findMany: messageFindMany,
      },
    } as never);

    await expect(
      service.findMessages('hotel-id', 'conversation-id', {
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
  });

  it('rejects invalid cursors and conversations outside the hotel', async () => {
    const invalidCursor = createMessagesService({
      conversation: {
        findFirst: vi
          .fn()
          .mockResolvedValue({ id: MOCK_DB_FIELDS.conversationId }),
      },
      message: { findFirst: vi.fn().mockResolvedValue(null) },
    } as never);
    await expect(
      invalidCursor.findMessages('hotel-id', 'conversation-id', {
        cursor: 'message-id',
        limit: 1,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);

    const missingConversation = createMessagesService({
      conversation: { findFirst: vi.fn().mockResolvedValue(null) },
    } as never);
    await expect(
      missingConversation.findMessages('hotel-id', 'conversation-id', {
        limit: 30,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('finds or creates a lead guest before upserting the conversation', async () => {
    const findAccount = vi.fn().mockResolvedValue({
      id: MOCK_DB_FIELDS.whatsappAccountId,
      hotelId: MOCK_DB_FIELDS.hotelId,
    });
    const upsertGuest = vi
      .fn()
      .mockResolvedValue({ id: MOCK_DB_FIELDS.guestId });
    const upsertConversation = vi
      .fn()
      .mockResolvedValue({ id: MOCK_DB_FIELDS.conversationId });
    const createMessages = vi.fn().mockResolvedValue([{ id: 'message-id' }]);
    const prisma = {
      whatsAppAccount: { findFirst: findAccount },
      guest: { upsert: upsertGuest },
      $transaction: vi.fn((callback) =>
        callback({
          conversation: {
            upsert: upsertConversation,
            update: vi.fn().mockResolvedValue({ unreadCount: 1 }),
            updateMany: vi.fn(),
          },
          message: { createManyAndReturn: createMessages },
        }),
      ),
    };
    const service = createMessagesService(prisma);

    await service.messageCreationHandler(incomingMessage);

    expect(findAccount).toHaveBeenCalledWith({
      where: {
        wabaId: MOCK_DB_FIELDS.wabaId,
        phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
      },
      select: { id: true, hotelId: true },
    });
    expect(upsertGuest).toHaveBeenCalledWith({
      where: {
        phoneNumber_hotelId: {
          phoneNumber: MOCK_DB_FIELDS.guestPhoneNumber,
          hotelId: MOCK_DB_FIELDS.hotelId,
        },
      },
      create: {
        phoneNumber: MOCK_DB_FIELDS.guestPhoneNumber,
        hotelId: MOCK_DB_FIELDS.hotelId,
        status: 'LEAD',
      },
      update: {},
      select: { id: true },
    });
    expect(upsertConversation).toHaveBeenCalledWith({
      where: {
        hotelId_whatsappAccountId_guestId: {
          hotelId: MOCK_DB_FIELDS.hotelId,
          whatsappAccountId: MOCK_DB_FIELDS.whatsappAccountId,
          guestId: MOCK_DB_FIELDS.guestId,
        },
      },
      create: {
        hotelId: MOCK_DB_FIELDS.hotelId,
        whatsappAccountId: MOCK_DB_FIELDS.whatsappAccountId,
        guestId: MOCK_DB_FIELDS.guestId,
        createdAt: expect.any(Date),
      },
      update: {},
      select: { id: true },
    });
    expect(createMessages).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          conversationId: MOCK_DB_FIELDS.conversationId,
          whatsappId: incomingMessage.metaMessageId,
          content: incomingMessage.text,
        }),
      ],
      skipDuplicates: true,
    });
  });

  it('skips unsupported incoming message types without storing them', async () => {
    const findAccount = vi.fn();
    const transaction = vi.fn();
    const service = createMessagesService({
      whatsAppAccount: { findFirst: findAccount },
      $transaction: transaction,
    });

    await service.messageCreationHandler({
      ...incomingMessage,
      type: 'image',
      text: null,
    });

    expect(findAccount).not.toHaveBeenCalled();
    expect(transaction).not.toHaveBeenCalled();
  });

  it('does not create a message when the WhatsApp account cannot be resolved', async () => {
    const findAccount = vi.fn().mockResolvedValue(null);
    const createMessages = vi.fn();
    const service = createMessagesService({
      whatsAppAccount: { findFirst: findAccount },
      guest: { upsert: vi.fn() },
      conversation: { upsert: vi.fn() },
      message: { createManyAndReturn: createMessages },
    } as never);

    await expect(
      service.messageCreationHandler(incomingMessage),
    ).rejects.toThrow('WhatsApp account not found');
    expect(createMessages).not.toHaveBeenCalled();
  });

  it('notifies clients with the inserted message after the transaction commits', async () => {
    const insertedMessage = {
      id: 'message-id',
      conversationId: MOCK_DB_FIELDS.conversationId,
      senderUserId: null,
      whatsappId: incomingMessage.metaMessageId,
      idempotencyKey: 'idempotency-key',
      direction: 'INCOMING',
      source: 'GUEST',
      status: 'RECEIVED',
      type: 'TEXT',
      content: incomingMessage.text,
      metadata: null,
      timestamp: new Date(Number(incomingMessage.timestamp) * 1000),
      readAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    let transactionCommitted = false;
    const notifyMessage = vi.fn(() => {
      expect(transactionCommitted).toBe(true);
    });
    const notifyConversation = vi.fn(() => {
      expect(transactionCommitted).toBe(true);
    });
    const tx = {
      conversation: {
        upsert: vi
          .fn()
          .mockResolvedValue({ id: MOCK_DB_FIELDS.conversationId }),
        update: vi.fn().mockResolvedValue({ unreadCount: 1 }),
        updateMany: vi.fn(),
      },
      message: {
        createManyAndReturn: vi.fn().mockResolvedValue([insertedMessage]),
      },
    };
    const prisma = {
      whatsAppAccount: {
        findFirst: vi.fn().mockResolvedValue({
          id: MOCK_DB_FIELDS.whatsappAccountId,
          hotelId: MOCK_DB_FIELDS.hotelId,
        }),
      },
      guest: {
        upsert: vi.fn().mockResolvedValue({ id: MOCK_DB_FIELDS.guestId }),
      },
      $transaction: vi.fn(async (callback) => {
        const result = await callback(tx);
        transactionCommitted = true;
        return result;
      }),
    };
    const service = new MessagesService(
      prisma as never,
      {} as never,
      {} as never,
      { notifyMessage, notifyConversation } as never,
      {} as never,
    );

    await service.messageCreationHandler(incomingMessage);

    expect(notifyMessage).toHaveBeenCalledWith(
      MOCK_DB_FIELDS.hotelId,
      'message.created',
      insertedMessage,
    );
    expect(notifyConversation).toHaveBeenCalledWith(
      MOCK_DB_FIELDS.hotelId,
      'conversation.updated',
      MOCK_DB_FIELDS.conversationId,
      1,
    );
  });

  it.each([
    ['delivered', MessageStatus.DELIVERED],
    ['unexpected-status', MessageStatus.UNKNOWN],
  ])('normalizes WhatsApp status %s to %s', async (status, expectedStatus) => {
    const updateMessage = vi.fn().mockResolvedValue({
      id: 'message-id',
      conversationId: MOCK_DB_FIELDS.conversationId,
      status: expectedStatus,
    });
    const service = new MessagesService(
      {
        whatsAppAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: MOCK_DB_FIELDS.whatsappAccountId,
            hotelId: MOCK_DB_FIELDS.hotelId,
          }),
        },
        message: {
          findFirst: vi.fn().mockResolvedValue({ id: 'message-id' }),
          update: updateMessage,
        },
      } as never,
      {} as never,
      {} as never,
      { notifyMessage: vi.fn() } as never,
      {} as never,
    );

    await service.messageStatusHandler({
      wabaId: MOCK_DB_FIELDS.wabaId,
      phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
      metaMessageId: 'meta-message-id',
      status,
      timestamp: '1760000000',
      recipientId: 'recipient-id',
      errors: [],
    });

    expect(updateMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: expectedStatus }),
      }),
    );
  });

  it('emits the updated message after persisting a WhatsApp status', async () => {
    const updatedMessage = {
      id: 'message-id',
      conversationId: MOCK_DB_FIELDS.conversationId,
      status: MessageStatus.DELIVERED,
    };
    const updateMessage = vi.fn().mockResolvedValue(updatedMessage);
    const notifyMessage = vi.fn(() => {
      expect(updateMessage).toHaveBeenCalledOnce();
    });
    const service = new MessagesService(
      {
        whatsAppAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: MOCK_DB_FIELDS.whatsappAccountId,
            hotelId: MOCK_DB_FIELDS.hotelId,
          }),
        },
        message: {
          findFirst: vi.fn().mockResolvedValue({ id: 'message-id' }),
          update: updateMessage,
        },
      } as never,
      {} as never,
      {} as never,
      { notifyMessage } as never,
      {} as never,
    );

    await service.messageStatusHandler({
      wabaId: MOCK_DB_FIELDS.wabaId,
      phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
      metaMessageId: 'meta-message-id',
      status: 'delivered',
      timestamp: '1760000000',
      recipientId: 'recipient-id',
      errors: [],
    });

    expect(notifyMessage).toHaveBeenCalledWith(
      MOCK_DB_FIELDS.hotelId,
      'message.updated',
      updatedMessage,
    );
  });

  it.each([
    [MessageStatus.READ, 'delivered'],
    [MessageStatus.READ, 'sent'],
    [MessageStatus.DELIVERED, 'sent'],
  ])(
    'does not regress %s when a delayed %s status arrives',
    async (currentStatus, incomingStatus) => {
      const updateMessage = vi.fn();
      const notifyMessage = vi.fn();
      const service = new MessagesService(
        {
          whatsAppAccount: {
            findFirst: vi.fn().mockResolvedValue({
              id: MOCK_DB_FIELDS.whatsappAccountId,
              hotelId: MOCK_DB_FIELDS.hotelId,
            }),
          },
          message: {
            findFirst: vi.fn().mockResolvedValue({
              id: 'message-id',
              status: currentStatus,
            }),
            update: updateMessage,
          },
        } as never,
        {} as never,
        {} as never,
        { notifyMessage } as never,
        {} as never,
      );

      await service.messageStatusHandler({
        wabaId: MOCK_DB_FIELDS.wabaId,
        phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
        metaMessageId: 'meta-message-id',
        status: incomingStatus,
        timestamp: '1760000000',
        recipientId: 'recipient-id',
        errors: [],
      });

      expect(updateMessage).not.toHaveBeenCalled();
      expect(notifyMessage).not.toHaveBeenCalled();
    },
  );

  it('sets the message timestamp from the SENT webhook time', async () => {
    const updateMessage = vi.fn().mockResolvedValue({
      id: 'message-id',
      conversationId: MOCK_DB_FIELDS.conversationId,
      status: MessageStatus.SENT,
    });
    const service = new MessagesService(
      {
        whatsAppAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: MOCK_DB_FIELDS.whatsappAccountId,
            hotelId: MOCK_DB_FIELDS.hotelId,
          }),
        },
        message: {
          findFirst: vi.fn().mockResolvedValue({ id: 'message-id' }),
          update: updateMessage,
        },
      } as never,
      {} as never,
      {} as never,
      { notifyMessage: vi.fn() } as never,
      {} as never,
    );

    await service.messageStatusHandler({
      wabaId: MOCK_DB_FIELDS.wabaId,
      phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
      metaMessageId: 'meta-message-id',
      status: 'sent',
      timestamp: '1760000000',
      recipientId: 'recipient-id',
      errors: [],
    });

    expect(updateMessage).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          timestamp: new Date(1760000000 * 1000),
        }),
      }),
    );
  });

  it('does not notify when an inbound message is a duplicate', async () => {
    const notifyMessage = vi.fn();
    const service = new MessagesService(
      {
        whatsAppAccount: {
          findFirst: vi.fn().mockResolvedValue({
            id: MOCK_DB_FIELDS.whatsappAccountId,
            hotelId: MOCK_DB_FIELDS.hotelId,
          }),
        },
        guest: {
          upsert: vi.fn().mockResolvedValue({ id: MOCK_DB_FIELDS.guestId }),
        },
        $transaction: vi.fn((callback) =>
          callback({
            conversation: {
              upsert: vi.fn().mockResolvedValue({ id: 'conversation-id' }),
            },
            message: { createManyAndReturn: vi.fn().mockResolvedValue([]) },
          }),
        ),
      } as never,
      {} as never,
      {} as never,
      { notifyMessage } as never,
      {} as never,
    );

    await service.messageCreationHandler(incomingMessage);

    expect(notifyMessage).not.toHaveBeenCalled();
  });

  it('rejects a message status when no matching message exists', async () => {
    const service = createMessagesService({
      whatsAppAccount: {
        findFirst: vi.fn().mockResolvedValue({
          id: MOCK_DB_FIELDS.whatsappAccountId,
          hotelId: MOCK_DB_FIELDS.hotelId,
        }),
      },
      message: { findFirst: vi.fn().mockResolvedValue(null) },
    });

    await expect(
      service.messageStatusHandler({
        wabaId: MOCK_DB_FIELDS.wabaId,
        phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
        metaMessageId: 'missing-message',
        status: 'delivered',
        timestamp: '1760000000',
        recipientId: 'recipient-id',
        errors: [],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects sending when the conversation does not exist', async () => {
    const service = new MessagesService(
      { message: { findUnique: vi.fn().mockResolvedValue(null) } } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue(null),
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it.each([
    ['without a phone number ID', null, 'CONNECTED'],
    ['with a disconnected account', 'phone-id', 'DISCONNECTED'],
  ])('rejects sends %s', async (_reason, phoneNumberId, status) => {
    const service = new MessagesService(
      { message: { findUnique: vi.fn().mockResolvedValue(null) } } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt: new Date(),
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: { phoneNumberId, status },
        }),
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it.each([
    ['no incoming message', null],
    [
      'an incoming message older than 24 hours',
      new Date(Date.now() - 24 * 60 * 60 * 1000 - 1),
    ],
  ])('rejects free-form text with %s', async (_reason, lastIncomingAt) => {
    const service = new MessagesService(
      { message: { findUnique: vi.fn().mockResolvedValue(null) } } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt,
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: { phoneNumberId: 'phone-id', status: 'CONNECTED' },
        }),
      } as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('persists a successful outgoing message and advances conversation time', async () => {
    const encryptionKey = Buffer.alloc(32, 7).toString('base64');
    const updateMessage = vi.fn().mockResolvedValue({});
    const updateConversation = vi
      .fn()
      .mockResolvedValue({ id: 'conversation-id', unreadCount: 0 });
    const outgoingMessage = { id: 'outgoing-message-id' };
    const notifyMessage = vi.fn(() => {
      expect(updateConversation).toHaveBeenCalledOnce();
    });
    const notifyConversation = vi.fn(() => {
      expect(updateConversation).toHaveBeenCalledOnce();
    });
    const sendMetaMessage = vi.fn().mockResolvedValue('meta-message-id');
    const service = new MessagesService(
      {
        message: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue(outgoingMessage),
          update: updateMessage,
        },
        conversation: { update: updateConversation },
      } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt: new Date(),
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: {
            phoneNumberId: 'phone-id',
            status: 'CONNECTED',
            accessTokenEncrypted: encryptMetaToken(
              'access-token',
              encryptionKey,
            ),
          },
        }),
      } as never,
      { sendMetaMessage } as never,
      { notifyMessage, notifyConversation } as never,
      { getOrThrow: vi.fn().mockReturnValue(encryptionKey) } as never,
    );

    await service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
      type: 'TEXT',
      content: 'Hello',
      idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
    });

    expect(sendMetaMessage).toHaveBeenCalledWith(
      'phone-id',
      'access-token',
      'guest-phone',
      { type: 'text', content: 'Hello' },
    );
    expect(updateMessage).toHaveBeenCalledWith({
      where: { id: 'outgoing-message-id' },
      data: { whatsappId: 'meta-message-id' },
    });
    expect(updateConversation).toHaveBeenCalledWith({
      where: { id: 'conversation-id' },
      data: { lastMessageAt: expect.any(Date) },
    });
    expect(notifyMessage).toHaveBeenCalledWith(
      'hotel-id',
      'message.created',
      outgoingMessage,
    );
    expect(notifyConversation).toHaveBeenCalledWith(
      'hotel-id',
      'conversation.updated',
      'conversation-id',
      0,
    );
  });

  it('uses the frontend idempotency key and does not resend a duplicate operation', async () => {
    const encryptionKey = Buffer.alloc(32, 7).toString('base64');
    const idempotencyKey = '123e4567-e89b-12d3-a456-426614174000';
    let storedMessage: Record<string, unknown> | null = null;
    const findMessage = vi.fn(() => Promise.resolve(storedMessage));
    const createMessage = vi.fn(
      ({ data }: { data: Record<string, unknown> }) => {
        storedMessage = { id: 'outgoing-message-id', ...data };
        return Promise.resolve(storedMessage);
      },
    );
    const sendMetaMessage = vi.fn().mockResolvedValue('meta-message-id');
    const service = new MessagesService(
      {
        message: {
          findUnique: findMessage,
          create: createMessage,
          update: vi.fn().mockImplementation(({ data }) => {
            storedMessage = { ...storedMessage, ...data };
            return Promise.resolve(storedMessage);
          }),
        },
        conversation: {
          update: vi.fn().mockResolvedValue({ id: 'conversation-id' }),
        },
      } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt: new Date(),
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: {
            phoneNumberId: 'phone-id',
            status: 'CONNECTED',
            accessTokenEncrypted: encryptMetaToken(
              'access-token',
              encryptionKey,
            ),
          },
        }),
      } as never,
      { sendMetaMessage } as never,
      { notifyMessage: vi.fn(), notifyConversation: vi.fn() } as never,
      { getOrThrow: vi.fn().mockReturnValue(encryptionKey) } as never,
    );
    const body = {
      type: 'TEXT',
      content: 'Hello',
      idempotencyKey,
    } as never;

    await service.sendMessage('hotel-id', 'user-id', 'conversation-id', body);
    await service.sendMessage('hotel-id', 'user-id', 'conversation-id', body);

    expect(createMessage).toHaveBeenCalledOnce();
    expect(createMessage).toHaveBeenCalledWith({
      data: expect.objectContaining({ idempotencyKey }),
    });
    expect(sendMetaMessage).toHaveBeenCalledOnce();
  });

  it('rejects reusing an idempotency key for different message content', async () => {
    const sendMetaMessage = vi.fn();
    const service = new MessagesService(
      {
        message: {
          findUnique: vi.fn().mockResolvedValue({
            conversationId: 'conversation-id',
            senderUserId: 'user-id',
            direction: 'OUTGOING',
            source: 'STAFF',
            type: 'TEXT',
            content: 'Original text',
          }),
        },
      } as never,
      {} as never,
      { sendMetaMessage } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Different text',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(sendMetaMessage).not.toHaveBeenCalled();
  });

  it('handles a concurrent insert that wins the unique-key race', async () => {
    const existingMessage = {
      id: 'existing-message',
      conversationId: 'conversation-id',
      senderUserId: 'user-id',
      direction: 'OUTGOING',
      source: 'STAFF',
      type: 'TEXT',
      content: 'Hello',
      status: 'PENDING',
    };
    const findUnique = vi
      .fn()
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(existingMessage);
    const sendMetaMessage = vi.fn();
    const uniqueError = Object.assign(new Error('unique constraint'), {
      code: 'P2002',
    });
    const service = new MessagesService(
      {
        message: {
          findUnique,
          create: vi.fn().mockRejectedValue(uniqueError),
        },
        conversation: {
          update: vi.fn().mockResolvedValue({ id: 'conversation-id' }),
        },
      } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt: new Date(),
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: { phoneNumberId: 'phone-id', status: 'CONNECTED' },
        }),
      } as never,
      { sendMetaMessage } as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).resolves.toBeUndefined();
    expect(findUnique).toHaveBeenCalledTimes(2);
    expect(sendMetaMessage).not.toHaveBeenCalled();
  });

  it('reports when the conversation disappears after sending', async () => {
    const encryptionKey = Buffer.alloc(32, 7).toString('base64');
    const service = new MessagesService(
      {
        message: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 'outgoing-message-id' }),
          update: vi.fn().mockResolvedValue({}),
        },
        conversation: { update: vi.fn().mockResolvedValue(null) },
      } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          lastIncomingAt: new Date(),
          guest: { phoneNumber: 'guest-phone' },
          whatsappAccount: {
            phoneNumberId: 'phone-id',
            status: 'CONNECTED',
            accessTokenEncrypted: encryptMetaToken(
              'access-token',
              encryptionKey,
            ),
          },
        }),
      } as never,
      {
        sendMetaMessage: vi.fn().mockResolvedValue('meta-message-id'),
      } as never,
      { notifyMessage: vi.fn(), notifyConversation: vi.fn() } as never,
      { getOrThrow: vi.fn().mockReturnValue(encryptionKey) } as never,
    );

    await expect(
      service.sendMessage('hotel-id', 'user-id', 'conversation-id', {
        type: 'TEXT',
        content: 'Hello',
        idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('marks a rejected outgoing send failed and advances the conversation timestamp', async () => {
    const encryptionKey = Buffer.alloc(32, 7).toString('base64');
    const sendError = new Error('Meta rejected the message');
    const failedMessage = {
      id: 'outgoing-message-id',
      conversationId: MOCK_DB_FIELDS.conversationId,
      status: MessageStatus.FAILED,
    };
    const updateMessage = vi.fn().mockResolvedValue(failedMessage);
    const updateConversation = vi.fn().mockResolvedValue({});
    const notifyMessage = vi.fn((_hotelId, event) => {
      if (event === 'message.updated') {
        expect(updateMessage).toHaveBeenCalledWith({
          where: { id: 'outgoing-message-id' },
          data: { status: MessageStatus.FAILED },
        });
      }
    });
    const service = new MessagesService(
      {
        message: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: 'outgoing-message-id' }),
          update: updateMessage,
        },
        conversation: { update: updateConversation },
      } as never,
      {
        getConversationWithAccessToken: vi.fn().mockResolvedValue({
          id: MOCK_DB_FIELDS.conversationId,
          lastIncomingAt: new Date(),
          guest: { phoneNumber: MOCK_DB_FIELDS.guestPhoneNumber },
          whatsappAccount: {
            phoneNumberId: MOCK_DB_FIELDS.phoneNumberId,
            status: 'CONNECTED',
            accessTokenEncrypted: encryptMetaToken(
              'access-token',
              encryptionKey,
            ),
          },
        }),
      } as never,
      { sendMetaMessage: vi.fn().mockRejectedValue(sendError) } as never,
      { notifyMessage, notifyConversation: vi.fn() } as never,
      { getOrThrow: vi.fn().mockReturnValue(encryptionKey) } as never,
    );

    await expect(
      service.sendMessage(
        MOCK_DB_FIELDS.hotelId,
        'user-id',
        MOCK_DB_FIELDS.conversationId,
        {
          type: 'TEXT',
          content: 'Hello',
          idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
        },
      ),
    ).rejects.toBe(sendError);

    expect(updateMessage).toHaveBeenCalledWith({
      where: { id: 'outgoing-message-id' },
      data: { status: MessageStatus.FAILED },
    });
    expect(updateConversation).toHaveBeenCalledWith({
      where: { id: MOCK_DB_FIELDS.conversationId },
      data: { lastMessageAt: expect.any(Date) },
    });
    expect(notifyMessage).toHaveBeenCalledWith(
      MOCK_DB_FIELDS.hotelId,
      'message.updated',
      failedMessage,
    );
  });
});
