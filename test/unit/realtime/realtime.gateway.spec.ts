import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RealtimeGateway } from '@quickdialog/realtime/realtime.gateway.js';

const session = {
  userId: 'user-id',
  sessionId: 'session-id',
  familyId: 'family-id',
  hotelId: 'hotel-id',
  expiresAt: Date.now() + 60_000,
};

function setup() {
  const revocations = new Subject<{
    scope: 'session' | 'user' | 'family';
    id: string;
  }>();
  const auth = {
    authenticateSocket: vi.fn().mockResolvedValue(session),
    socketRevocations$: revocations.asObservable(),
  };
  const logger = { setContext: vi.fn(), warn: vi.fn() };
  const gateway = new RealtimeGateway(
    auth as never,
    { getOrThrow: vi.fn().mockReturnValue('http://localhost:3000') } as never,
    logger as never,
  );
  return { auth, gateway, logger, revocations };
}

type MockClient = {
  id: string;
  connected: boolean;
  data: { session?: typeof session };
  handshake: { headers: { origin?: string }; auth: Record<string, unknown> };
  join: ReturnType<typeof vi.fn>;
  emit: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  once: ReturnType<typeof vi.fn>;
  listeners: Map<string, () => void>;
};

function client(overrides: Partial<MockClient> = {}): MockClient {
  const listeners = new Map<string, () => void>();
  return {
    id: 'socket-id',
    connected: true,
    data: {},
    handshake: {
      headers: { origin: 'http://localhost:3000' },
      auth: { token: 'access-token' },
    },
    join: vi.fn().mockResolvedValue(undefined),
    emit: vi.fn(),
    disconnect: vi.fn(),
    once: vi.fn((event: string, callback: () => void) =>
      listeners.set(event, callback),
    ),
    listeners,
    ...overrides,
  } as MockClient;
}

describe('RealtimeGateway', () => {
  afterEach(() => vi.useRealTimers());

  it('registers authentication middleware and revocation listeners', async () => {
    const { gateway, auth, revocations } = setup();
    let middleware:
      ((socket: MockClient, next: (error?: Error) => void) => void) | undefined;
    const disconnectSockets = vi.fn();
    gateway.afterInit({
      use: vi.fn((handler) => {
        middleware = handler;
      }),
      in: vi.fn().mockReturnValue({ disconnectSockets }),
    } as never);

    const next = vi.fn();
    middleware!(client(), next);
    await vi.waitFor(() => expect(next).toHaveBeenCalledWith());
    expect(auth.authenticateSocket).toHaveBeenCalledWith('access-token');

    revocations.next({ scope: 'session', id: 'session-id' });
    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });

  it('rejects invalid origins and invalid authentication payloads', async () => {
    const { gateway } = setup();
    let middleware:
      ((socket: MockClient, next: (error?: Error) => void) => void) | undefined;
    gateway.afterInit({
      use: vi.fn((handler) => {
        middleware = handler;
      }),
      in: vi.fn(),
    } as never);

    const noOriginNext = vi.fn();
    middleware!(
      client({ handshake: { headers: {}, auth: { token: 'access-token' } } }),
      noOriginNext,
    );
    await vi.waitFor(() =>
      expect(noOriginNext).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'UNAUTHORIZED' }),
      ),
    );

    const noTokenNext = vi.fn();
    middleware!(
      client({
        handshake: { headers: { origin: 'http://localhost:3000' }, auth: {} },
      }),
      noTokenNext,
    );
    await vi.waitFor(() =>
      expect(noTokenNext).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'UNAUTHORIZED' }),
      ),
    );
  });

  it('joins all access rooms, rechecks authorization, and emits ready', async () => {
    const { gateway, auth } = setup();
    const socket = client();
    socket.data.session = session;

    await gateway.handleConnection(socket as never);

    expect(socket.join).toHaveBeenNthCalledWith(1, [
      'user:user-id',
      'session:session-id',
      'family:family-id',
      'hotel-access:hotel-id',
    ]);
    expect(socket.join).toHaveBeenLastCalledWith('hotel:hotel-id');
    expect(auth.authenticateSocket).toHaveBeenCalledWith('access-token');
    expect(socket.emit).toHaveBeenCalledWith('ready');
  });

  it('disconnects expired sessions and clears the expiration timer on disconnect', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-01-01T00:00:00.000Z'));
    const { gateway, auth } = setup();
    auth.authenticateSocket.mockResolvedValue({
      ...session,
      expiresAt: Date.now() + 1_000,
    });
    const socket = client();
    socket.data.session = { ...session, expiresAt: Date.now() + 1_000 };
    await gateway.handleConnection(socket as never);
    await vi.advanceTimersByTimeAsync(1_000);
    expect(socket.disconnect).toHaveBeenCalledWith(true);

    const immediate = client();
    auth.authenticateSocket.mockResolvedValue({
      ...session,
      expiresAt: Date.now() - 1,
    });
    immediate.data.session = { ...session, expiresAt: Date.now() - 1 };
    await gateway.handleConnection(immediate as never);
    expect(immediate.disconnect).toHaveBeenCalledWith(true);

    const cleanedUp = client();
    auth.authenticateSocket.mockResolvedValue({
      ...session,
      expiresAt: Date.now() + 1_000,
    });
    cleanedUp.data.session = { ...session, expiresAt: Date.now() + 1_000 };
    await gateway.handleConnection(cleanedUp as never);
    cleanedUp.listeners.get('disconnect')?.();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(cleanedUp.disconnect).not.toHaveBeenCalled();
  });

  it('stops initialization when the second authentication disconnects the socket', async () => {
    const { gateway, auth } = setup();
    const socket = client();
    socket.data.session = session;
    auth.authenticateSocket.mockImplementation(async () => {
      socket.connected = false;
      return session;
    });

    await gateway.handleConnection(socket as never);

    expect(socket.join).toHaveBeenCalledTimes(1);
    expect(socket.emit).not.toHaveBeenCalled();
  });

  it('logs and disconnects sockets when initialization fails', async () => {
    const { gateway, logger } = setup();
    const socket = client({
      join: vi.fn().mockRejectedValue(new Error('join failed')),
    });
    socket.data.session = session;

    await gateway.handleConnection(socket as never);

    expect(logger.warn).toHaveBeenCalledWith(
      { socketId: 'socket-id' },
      'Socket initialization failed',
    );
    expect(socket.disconnect).toHaveBeenCalledWith(true);
  });

  it('broadcasts conversation and message notifications to only the hotel room', () => {
    const { gateway } = setup();
    const emit = vi.fn();
    const server = {
      use: vi.fn(),
      to: vi.fn().mockReturnValue({ emit }),
      in: vi.fn(),
    };
    gateway.afterInit(server as never);
    gateway['server'] = server as never;

    gateway.notifyConversation(
      'hotel-id',
      'conversation.created',
      'conversation-id',
    );
    gateway.notifyMessage(
      'hotel-id',
      'message.updated',
      {
        id: 'message-id',
        conversationId: 'conversation-id',
        status: 'DELIVERED',
      } as never,
    );

    expect(server.to).toHaveBeenNthCalledWith(1, 'hotel:hotel-id');
    expect(emit).toHaveBeenNthCalledWith(1, 'conversation.created', {
      conversationId: 'conversation-id',
    });
    expect(emit).toHaveBeenNthCalledWith(2, 'message.updated', {
      conversationId: 'conversation-id',
      message: {
        id: 'message-id',
        conversationId: 'conversation-id',
        status: 'DELIVERED',
      },
    });
  });

  it('unsubscribes from auth revocations on destruction', () => {
    const { gateway, revocations } = setup();
    const disconnectSockets = vi.fn();
    gateway.afterInit({
      use: vi.fn(),
      in: vi.fn().mockReturnValue({ disconnectSockets }),
    } as never);
    gateway.onModuleDestroy();
    revocations.next({ scope: 'family', id: 'family-id' });
    expect(disconnectSockets).not.toHaveBeenCalled();
  });

  it('disconnects every socket with hotel access', () => {
    const { gateway } = setup();
    const disconnectSockets = vi.fn();
    const server = {
      use: vi.fn(),
      in: vi.fn().mockReturnValue({ disconnectSockets }),
    };
    gateway.afterInit(server as never);
    gateway['server'] = server as never;

    gateway.disconnectHotel('hotel-id');

    expect(disconnectSockets).toHaveBeenCalledWith(true);
  });
});
