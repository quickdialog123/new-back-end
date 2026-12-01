import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '@quickdialog/app.module.js';
import { AuthService } from '@quickdialog/auth/auth.service.js';
import { createValidationException } from '@quickdialog/common/errors/validation-exception.factory.js';
import { PrismaService } from '@quickdialog/database/prisma.service.js';

describe('Conversations HTTP integration', () => {
  let moduleRef: TestingModule;
  let app: NestFastifyApplication;
  let authService: AuthService;
  let prisma: PrismaService;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(
      new FastifyAdapter(),
    );
    const config = app.get(ConfigService);
    app.setGlobalPrefix(config.getOrThrow<string>('app.prefix'));
    app.useGlobalPipes(
      new StandardSchemaValidationPipe({
        exceptionFactory: createValidationException,
      }),
    );
    await app.init();
    authService = app.get(AuthService);
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    await prisma.message.deleteMany();
    await prisma.conversation.deleteMany();
    await prisma.whatsAppAccount.deleteMany();
    await prisma.guest.deleteMany();
    await prisma.user.deleteMany();
    await prisma.hotel.deleteMany();
  });

  afterAll(async () => app.close());

  async function owner(email: string, token: string) {
    const user = await prisma.user.create({
      data: {
        email,
        fullName: 'Conversation Owner',
        passwordHash:
          '$2b$12$c3BUQ0eh9XnCZ7YS2VZqbeAODr3TxWz15kgr3ZaPNJpReFKYSYsZO',
        role: 'OWNER',
        hotel: {
          create: {
            name: `${token} Hotel`,
            phoneNumber: `+1555000${token}`,
            token,
          },
        },
      },
      include: { hotel: true },
    });

    const login = await authService.login(
      { email, password: 'Password123!' },
      {},
    );

    return {
      hotelId: user.hotel!.id,
      authorization: `Bearer ${login.accessToken}`,
    };
  }

  function headers(authorization: string) {
    return { authorization, origin: 'http://localhost:3000' };
  }

  async function createGuest(hotelId: string, suffix: string) {
    return prisma.guest.create({
      data: {
        hotelId,
        firstName: 'Ada',
        lastName: suffix,
        phoneNumber: `+1555010${suffix}`,
        checkInDate: new Date('2026-01-01'),
        checkOutDate: new Date('2026-01-02'),
        roomNumber: 1,
        floorNumber: 1,
      },
    });
  }

  async function connectAccount(hotelId: string) {
    return prisma.whatsAppAccount.create({
      data: {
        hotelId,
        wabaId: `waba-${hotelId}`,
        phoneNumberId: `phone-${hotelId}`,
        accessTokenEncrypted: 'test-token',
        status: 'CONNECTED',
        displayPhoneNumber: '+15559990000',
        verifiedName: 'Test Hotel',
      },
    });
  }

  it('creates a conversation idempotently and keeps it isolated to its hotel', async () => {
    const first = await owner('conversation-first@example.com', 'first');
    const second = await owner('conversation-second@example.com', 'second');
    const guest = await createGuest(first.hotelId, 'One');

    await connectAccount(first.hotelId);

    const created = await app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: headers(first.authorization),
      payload: { guestId: guest.id },
    });

    const duplicate = await app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: headers(first.authorization),
      payload: { guestId: guest.id },
    });

    const crossHotel = await app.inject({
      method: 'GET',
      url: `/api/conversations/${created.json<{ id: string }>().id}`,
      headers: headers(second.authorization),
    });

    expect(created.statusCode).toBe(200);
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json<{ id: string }>().id).toBe(
      created.json<{ id: string }>().id,
    );
    expect(
      await prisma.conversation.count({ where: { hotelId: first.hotelId } }),
    ).toBe(1);
    expect(crossHotel.statusCode).toBe(404);
  });

  it('lists, filters, paginates, reads, closes, and reopens conversations without losing messages', async () => {
    const account = await owner('conversation-list@example.com', 'list');
    const guest = await createGuest(account.hotelId, 'Two');
    const whatsapp = await connectAccount(account.hotelId);

    const conversation = await prisma.conversation.create({
      data: {
        hotelId: account.hotelId,
        guestId: guest.id,
        whatsappAccountId: whatsapp.id,
        unreadCount: 1,
        lastMessageAt: new Date('2026-01-02'),
        lastIncomingAt: new Date('2026-01-02'),
      },
    });
    const message = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        direction: 'INCOMING',
        source: 'GUEST',
        status: 'DELIVERED',
        type: 'TEXT',
        content: 'Hello',
        timestamp: new Date('2026-01-02'),
      },
    });

    const listed = await app.inject({
      method: 'GET',
      url: '/api/conversations?search=Ada&status=OPEN&unreadOnly=true&limit=1',
      headers: headers(account.authorization),
    });

    const messages = await app.inject({
      method: 'GET',
      url: `/api/conversations/${conversation.id}/messages`,
      headers: headers(account.authorization),
    });

    const read = await app.inject({
      method: 'POST',
      url: `/api/conversations/${conversation.id}/read`,
      headers: headers(account.authorization),
      payload: { lastReadMessageId: message.id },
    });

    const closed = await app.inject({
      method: 'PATCH',
      url: `/api/conversations/${conversation.id}`,
      headers: headers(account.authorization),
      payload: { status: 'CLOSED' },
    });

    const reopened = await app.inject({
      method: 'PATCH',
      url: `/api/conversations/${conversation.id}`,
      headers: headers(account.authorization),
      payload: { status: 'OPEN' },
    });

    expect(listed.json<{ items: unknown[] }>().items).toHaveLength(1);
    expect(messages.json<{ items: unknown[] }>().items).toHaveLength(1);
    expect(read.json()).toMatchObject({ unreadCount: 0, markedAsRead: 1 });
    expect(closed.json()).toMatchObject({ status: 'CLOSED' });
    expect(reopened.json()).toMatchObject({ status: 'OPEN' });
    expect(
      await prisma.message.count({
        where: { conversationId: conversation.id },
      }),
    ).toBe(1);
  });

  it('rejects invalid requests and missing WhatsApp accounts', async () => {
    const account = await owner('conversation-invalid@example.com', 'invalid');
    const guest = await createGuest(account.hotelId, 'Three');

    const invalid = await app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: headers(account.authorization),
      payload: { guestId: 'invalid' },
    });

    const noAccount = await app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: headers(account.authorization),
      payload: { guestId: guest.id },
    });

    expect(invalid.statusCode).toBe(400);
    expect(noAccount.statusCode).toBe(409);
  });
});
