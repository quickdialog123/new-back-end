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
    if (
      process.env.NODE_ENV !== 'test' ||
      !process.env.DATABASE_URL ||
      new URL(process.env.DATABASE_URL).pathname !== '/quickdialog_test'
    ) {
      throw new Error('Integration tests require the isolated test database');
    }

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
    if (!prisma) return;

    await prisma.message.deleteMany();
    await prisma.conversation.deleteMany();
    await prisma.whatsAppAccount.deleteMany();
    await prisma.guest.deleteMany();
    await prisma.user.deleteMany();
    await prisma.hotel.deleteMany();
  });

  afterAll(async () => {
    if (app) await app.close();
  });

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

  async function createStaff(hotelId: string, email: string) {
    const user = await prisma.user.create({
      data: {
        email,
        fullName: 'Conversation Staff',
        passwordHash:
          '$2b$12$c3BUQ0eh9XnCZ7YS2VZqbeAODr3TxWz15kgr3ZaPNJpReFKYSYsZO',
        role: 'STAFF',
        hotelId,
      },
    });

    const login = await authService.login(
      { email, password: 'Password123!' },
      {},
    );

    return {
      userId: user.id,
      authorization: `Bearer ${login.accessToken}`,
    };
  }

  async function createTestConversation(hotelId: string) {
    const guest = await createGuest(hotelId, '5001');
    const whatsapp = await connectAccount(hotelId);

    return prisma.conversation.create({
      data: {
        hotelId,
        guestId: guest.id,
        whatsappAccountId: whatsapp.id,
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

  it('paginates conversations without duplicates or missing records', async () => {
    const account = await owner(
      'conversation-pagination@example.com',
      'pagination',
    );

    const whatsapp = await connectAccount(account.hotelId);

    const timestamps = [
      new Date('2026-01-03T12:00:00Z'),
      new Date('2026-01-02T12:00:00Z'),
      new Date('2026-01-02T12:00:00Z'),
      null,
      null,
    ];

    const conversations = [];

    for (const [index, lastMessageAt] of timestamps.entries()) {
      const guest = await createGuest(account.hotelId, String(1000 + index));

      const conversation = await prisma.conversation.create({
        data: {
          hotelId: account.hotelId,
          guestId: guest.id,
          whatsappAccountId: whatsapp.id,
          lastMessageAt,
        },
      });

      conversations.push(conversation);
    }

    const expectedIds = [
      conversations[0]!.id,
      ...conversations
        .slice(1, 3)
        .map(({ id }) => id)
        .sort()
        .reverse(),
      ...conversations
        .slice(3)
        .map(({ id }) => id)
        .sort()
        .reverse(),
    ];

    type Page = {
      items: { id: string }[];
      nextCursor: string | null;
      hasMore: boolean;
    };

    const firstResponse = await app.inject({
      method: 'GET',
      url: '/api/conversations?limit=2',
      headers: headers(account.authorization),
    });

    expect(firstResponse.statusCode).toBe(200);

    const first = firstResponse.json<Page>();

    expect(first.items.map(({ id }) => id)).toEqual(expectedIds.slice(0, 2));
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBe(first.items[1]!.id);

    const secondResponse = await app.inject({
      method: 'GET',
      url: `/api/conversations?limit=2&cursor=${first.nextCursor}`,
      headers: headers(account.authorization),
    });

    expect(secondResponse.statusCode).toBe(200);

    const second = secondResponse.json<Page>();

    expect(second.items.map(({ id }) => id)).toEqual(expectedIds.slice(2, 4));
    expect(second.hasMore).toBe(true);
    expect(second.nextCursor).toBe(second.items[1]!.id);

    const thirdResponse = await app.inject({
      method: 'GET',
      url: `/api/conversations?limit=2&cursor=${second.nextCursor}`,
      headers: headers(account.authorization),
    });

    expect(thirdResponse.statusCode).toBe(200);

    const third = thirdResponse.json<Page>();

    expect(third.items.map(({ id }) => id)).toEqual(expectedIds.slice(4));
    expect(third.hasMore).toBe(false);
    expect(third.nextCursor).toBeNull();

    const receivedIds = [...first.items, ...second.items, ...third.items].map(
      ({ id }) => id,
    );

    expect(receivedIds).toEqual(expectedIds);
    expect(new Set(receivedIds).size).toBe(5);
  });

  it('preserves filters across conversation pages', async () => {
    const account = await owner('conversation-filter@example.com', 'filter');

    const whatsapp = await connectAccount(account.hotelId);

    const fixtures = [
      { status: 'OPEN', unreadCount: 1 },
      { status: 'CLOSED', unreadCount: 1 },
      { status: 'OPEN', unreadCount: 0 },
      { status: 'OPEN', unreadCount: 2 },
    ] as const;

    const conversations = [];

    for (const [index, fixture] of fixtures.entries()) {
      const guest = await createGuest(account.hotelId, String(2000 + index));

      conversations.push(
        await prisma.conversation.create({
          data: {
            hotelId: account.hotelId,
            guestId: guest.id,
            whatsappAccountId: whatsapp.id,
            lastMessageAt: new Date(Date.UTC(2026, 0, 4 - index)),
            ...fixture,
          },
        }),
      );
    }

    const url =
      '/api/conversations?search=Ada&status=OPEN&unreadOnly=true&limit=1';

    type Page = {
      items: { id: string }[];
      nextCursor: string | null;
      hasMore: boolean;
    };

    const firstResponse = await app.inject({
      method: 'GET',
      url,
      headers: headers(account.authorization),
    });

    expect(firstResponse.statusCode).toBe(200);

    const first = firstResponse.json<Page>();

    expect(first.items.map(({ id }) => id)).toEqual([conversations[0]!.id]);
    expect(first.hasMore).toBe(true);
    expect(first.nextCursor).toBe(conversations[0]!.id);

    const secondResponse = await app.inject({
      method: 'GET',
      url: `${url}&cursor=${first.nextCursor}`,
      headers: headers(account.authorization),
    });

    expect(secondResponse.statusCode).toBe(200);

    const second = secondResponse.json<Page>();

    expect(second.items.map(({ id }) => id)).toEqual([conversations[3]!.id]);
    expect(second.hasMore).toBe(false);
    expect(second.nextCursor).toBeNull();
  });

  it('rejects conversation cursors belonging to another hotel', async () => {
    const first = await owner('cursor-first@example.com', 'cursor-first');

    const second = await owner('cursor-second@example.com', 'cursor-second');

    const guest = await createGuest(first.hotelId, '3001');
    const whatsapp = await connectAccount(first.hotelId);

    const conversation = await prisma.conversation.create({
      data: {
        hotelId: first.hotelId,
        guestId: guest.id,
        whatsappAccountId: whatsapp.id,
      },
    });

    const response = await app.inject({
      method: 'GET',
      url: `/api/conversations?limit=2&cursor=${conversation.id}`,
      headers: headers(second.authorization),
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({
      message: 'Invalid conversation cursor',
    });

    const listResponse = await app.inject({
      method: 'GET',
      url: '/api/conversations',
      headers: headers(second.authorization),
    });

    expect(listResponse.statusCode).toBe(200);
    expect(listResponse.json()).toEqual({
      items: [],
      nextCursor: null,
      hasMore: false,
    });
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

  it('allows exclusive assignment and owner override', async () => {
    const account = await owner(
      'assignment-owner@example.com',
      'assignment-owner',
    );
    const first = await createStaff(
      account.hotelId,
      'assignment-first@example.com',
    );
    const second = await createStaff(
      account.hotelId,
      'assignment-second@example.com',
    );
    const conversation = await createTestConversation(account.hotelId);
    const url = `/api/conversations/${conversation.id}`;

    const assigned = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: headers(first.authorization),
    });
    expect(assigned.statusCode).toBe(200);
    expect(assigned.json()).toMatchObject({
      userId: first.userId,
      user: { id: first.userId },
    });

    const duplicate = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: headers(first.authorization),
    });
    expect(duplicate.statusCode).toBe(200);
    expect(duplicate.json()).toMatchObject({ userId: first.userId });

    const watched = await app.inject({
      method: 'GET',
      url,
      headers: headers(second.authorization),
    });
    expect(watched.statusCode).toBe(200);
    expect(watched.json()).toMatchObject({ userId: first.userId });

    for (const authorization of [second.authorization, account.authorization]) {
      const conflict = await app.inject({
        method: 'POST',
        url: `${url}/assign`,
        headers: headers(authorization),
      });
      expect(conflict.statusCode).toBe(409);
    }

    const forbidden = await app.inject({
      method: 'POST',
      url: `${url}/unassign`,
      headers: headers(second.authorization),
    });
    expect(forbidden.statusCode).toBe(403);
    expect(
      await prisma.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
      }),
    ).toMatchObject({ userId: first.userId });

    const released = await app.inject({
      method: 'POST',
      url: `${url}/unassign`,
      headers: headers(account.authorization),
    });
    expect(released.statusCode).toBe(200);
    expect(released.json()).toMatchObject({ userId: null, user: null });

    const reassigned = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: headers(second.authorization),
    });
    expect(reassigned.statusCode).toBe(200);
    expect(reassigned.json()).toMatchObject({ userId: second.userId });

    for (let index = 0; index < 2; index++) {
      const unassigned = await app.inject({
        method: 'POST',
        url: `${url}/unassign`,
        headers: headers(second.authorization),
      });
      expect(unassigned.statusCode).toBe(200);
      expect(unassigned.json()).toMatchObject({ userId: null, user: null });
    }

    expect(
      await prisma.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
      }),
    ).toMatchObject({ userId: null });
  }, 15_000);

  it('allows only one user to assign a conversation concurrently', async () => {
    const account = await owner(
      'concurrent-owner@example.com',
      'concurrent-owner',
    );
    const first = await createStaff(
      account.hotelId,
      'concurrent-first@example.com',
    );
    const second = await createStaff(
      account.hotelId,
      'concurrent-second@example.com',
    );
    const conversation = await createTestConversation(account.hotelId);

    const responses = await Promise.all(
      [first, second].map((staff) =>
        app.inject({
          method: 'POST',
          url: `/api/conversations/${conversation.id}/assign`,
          headers: headers(staff.authorization),
        }),
      ),
    );

    expect(
      responses.map(({ statusCode }) => statusCode).sort((a, b) => a - b),
    ).toEqual([200, 409]);

    const winner = responses[0]!.statusCode === 200 ? first : second;
    const successful = responses.find(({ statusCode }) => statusCode === 200)!;

    expect(successful.json()).toMatchObject({ userId: winner.userId });
    expect(
      await prisma.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
      }),
    ).toMatchObject({ userId: winner.userId });
  }, 15_000);

  it('rejects assignment operations from another hotel', async () => {
    const first = await owner(
      'assignment-hotel-a@example.com',
      'assignment-hotel-a',
    );
    const second = await owner(
      'assignment-hotel-b@example.com',
      'assignment-hotel-b',
    );
    const conversation = await createTestConversation(first.hotelId);
    const url = `/api/conversations/${conversation.id}`;

    const assigned = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: headers(first.authorization),
    });
    expect(assigned.statusCode).toBe(200);
    const { userId } = assigned.json<{ userId: string }>();

    for (const action of ['assign', 'unassign']) {
      const response = await app.inject({
        method: 'POST',
        url: `${url}/${action}`,
        headers: headers(second.authorization),
      });
      expect(response.statusCode).toBe(404);
    }

    expect(
      await prisma.conversation.findUniqueOrThrow({
        where: { id: conversation.id },
      }),
    ).toMatchObject({ userId });
  });

  it('requires an open conversation for assignment but allows release when closed', async () => {
    const account = await owner(
      'closed-assignment@example.com',
      'closed-assignment',
    );
    const conversation = await createTestConversation(account.hotelId);
    const url = `/api/conversations/${conversation.id}`;
    const requestHeaders = headers(account.authorization);

    await prisma.conversation.update({
      where: { id: conversation.id },
      data: { status: 'CLOSED' },
    });

    const rejected = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: requestHeaders,
    });
    expect(rejected.statusCode).toBe(409);

    const reopened = await app.inject({
      method: 'PATCH',
      url,
      headers: requestHeaders,
      payload: { status: 'OPEN' },
    });
    expect(reopened.statusCode).toBe(200);

    const assigned = await app.inject({
      method: 'POST',
      url: `${url}/assign`,
      headers: requestHeaders,
    });
    expect(assigned.statusCode).toBe(200);
    const { userId } = assigned.json<{ userId: string }>();
    expect(userId).toEqual(expect.any(String));

    const closed = await app.inject({
      method: 'PATCH',
      url,
      headers: requestHeaders,
      payload: { status: 'CLOSED' },
    });
    expect(closed.statusCode).toBe(200);
    expect(closed.json()).toMatchObject({ status: 'CLOSED', userId });

    const released = await app.inject({
      method: 'POST',
      url: `${url}/unassign`,
      headers: requestHeaders,
    });
    expect(released.statusCode).toBe(200);
    expect(released.json()).toMatchObject({ status: 'CLOSED', userId: null });
  });

  it('validates assignment IDs and authentication', async () => {
    const account = await owner(
      'invalid-assignment@example.com',
      'invalid-assignment',
    );
    const conversation = await createTestConversation(account.hotelId);

    for (const action of ['assign', 'unassign']) {
      const invalid = await app.inject({
        method: 'POST',
        url: `/api/conversations/invalid/${action}`,
        headers: headers(account.authorization),
      });
      expect(invalid.statusCode).toBe(400);

      const missing = await app.inject({
        method: 'POST',
        url: `/api/conversations/99999999-9999-4999-8999-999999999999/${action}`,
        headers: headers(account.authorization),
      });
      expect(missing.statusCode).toBe(404);

      const unauthorized = await app.inject({
        method: 'POST',
        url: `/api/conversations/${conversation.id}/${action}`,
        headers: { origin: 'http://localhost:3000' },
      });
      expect(unauthorized.statusCode).toBe(401);
    }
  });
});
