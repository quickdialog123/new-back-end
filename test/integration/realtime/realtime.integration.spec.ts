import { StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  FastifyAdapter,
  type NestFastifyApplication,
} from '@nestjs/platform-fastify';
import { Test, type TestingModule } from '@nestjs/testing';
import { io, type Socket } from 'socket.io-client';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';

import { AppModule } from '@quickdialog/app.module.js';
import { AuthService } from '@quickdialog/auth/auth.service.js';
import { createValidationException } from '@quickdialog/common/errors/validation-exception.factory.js';
import { PrismaService } from '@quickdialog/database/prisma.service.js';

describe('Realtime integration', () => {
  let moduleRef: TestingModule;
  let app: NestFastifyApplication;
  let authService: AuthService;
  let prisma: PrismaService;
  let url: string;
  const clients: Socket[] = [];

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
    await app.listen(0, '127.0.0.1');
    url = await app.getUrl();
    authService = app.get(AuthService);
    prisma = app.get(PrismaService);
  });

  afterEach(async () => {
    clients.splice(0).forEach((client) => client.disconnect());
    await prisma.message.deleteMany();
    await prisma.conversation.deleteMany();
    await prisma.whatsAppAccount.deleteMany();
    await prisma.guest.deleteMany();
    await prisma.user.deleteMany();
    await prisma.hotel.deleteMany();
  });

  afterAll(async () => app.close());

  async function createOwner(email: string, token: string) {
    const user = await prisma.user.create({
      data: {
        email,
        fullName: 'Socket Owner',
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
    return {
      user,
      tokens: await authService.login({ email, password: 'Password123!' }, {}),
    };
  }

  function connect(token?: string, origin = 'http://localhost:3000') {
    const socket = io(url, {
      transports: ['websocket'],
      auth: token ? { token } : {},
      extraHeaders: { origin },
      forceNew: true,
    });
    clients.push(socket);
    return socket;
  }

  function once(socket: Socket, event: string) {
    return new Promise<unknown>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error(`Timed out waiting for ${event}`)),
        2_000,
      );
      socket.once(event, (value) => {
        clearTimeout(timeout);
        resolve(value);
      });
    });
  }

  it('connects an authenticated hotel user and rejects missing or invalid credentials', async () => {
    const { tokens } = await createOwner(
      'socket-auth@example.com',
      'socket-auth',
    );
    const valid = connect(tokens.accessToken);
    await expect(once(valid, 'ready')).resolves.toBeUndefined();

    const missing = connect();
    const invalid = connect('invalid-token');
    await expect(once(missing, 'connect_error')).resolves.toMatchObject({
      message: 'UNAUTHORIZED',
    });
    await expect(once(invalid, 'connect_error')).resolves.toMatchObject({
      message: 'UNAUTHORIZED',
    });
  });

  it('delivers REST conversation notifications only to clients in the same hotel', async () => {
    const first = await createOwner('socket-first@example.com', 'socket-first');
    const second = await createOwner(
      'socket-second@example.com',
      'socket-second',
    );
    const [firstClient, sameHotelClient, otherHotelClient] = [
      connect(first.tokens.accessToken),
      connect(first.tokens.accessToken),
      connect(second.tokens.accessToken),
    ];
    await Promise.all([
      once(firstClient, 'ready'),
      once(sameHotelClient, 'ready'),
      once(otherHotelClient, 'ready'),
    ]);
    const guest = await prisma.guest.create({
      data: {
        hotelId: first.user.hotel!.id,
        firstName: 'Socket',
        lastName: 'Guest',
        phoneNumber: '+15550109999',
        checkInDate: new Date('2026-01-01'),
        checkOutDate: new Date('2026-01-02'),
        roomNumber: 1,
        floorNumber: 1,
      },
    });
    await prisma.whatsAppAccount.create({
      data: {
        hotelId: first.user.hotel!.id,
        wabaId: 'socket-waba',
        phoneNumberId: 'socket-phone',
        status: 'CONNECTED',
      },
    });
    const firstEvent = once(firstClient, 'conversation.created');
    const sameHotelEvent = once(sameHotelClient, 'conversation.created');
    const response = await app.inject({
      method: 'POST',
      url: '/api/conversations',
      headers: {
        authorization: `Bearer ${first.tokens.accessToken}`,
        origin: 'http://localhost:3000',
      },
      payload: { guestId: guest.id },
    });
    expect(response.statusCode).toBe(200);
    await expect(firstEvent).resolves.toMatchObject({
      conversationId: response.json<{ id: string }>().id,
    });
    await expect(sameHotelEvent).resolves.toMatchObject({
      conversationId: response.json<{ id: string }>().id,
    });
    expect(otherHotelClient.connected).toBe(true);
  });
});
