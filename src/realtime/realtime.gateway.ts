import type { OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  WebSocketGateway,
  WebSocketServer,
  type OnGatewayInit,
  type OnGatewayConnection,
} from '@nestjs/websockets';
import type { Subscription } from 'rxjs';
import { AuthService } from '@quickdialog/auth/auth.service.js';
import { socketAuthSchema } from './schemas/realtime.schema.js';
import type {
  ConversationEventName,
  MessageEventName,
  RealtimeServer,
  RealtimeSocket,
} from './realtime.types.js';
import type { Message } from '@quickdialog/generated/prisma/client.js';
import { PinoLogger } from 'nestjs-pino';

@WebSocketGateway({
  transports: ['websocket'],
  serveClient: false,
  maxHttpBufferSize: 16 * 1024,
})
export class RealtimeGateway
  implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy
{
  @WebSocketServer()
  private server!: RealtimeServer;

  private readonly allowedOrigins: string[];
  private revocationSubscription?: Subscription;

  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly logger: PinoLogger,
  ) {
    this.logger.setContext(RealtimeGateway.name);

    this.allowedOrigins = this.config
      .getOrThrow<string>('app.corsOrigin')
      .split(',')
      .map((origin) => origin.trim());
  }

  afterInit(server: RealtimeServer): void {
    server.use((client, next) => {
      void this.authenticate(client).then(
        () => next(),
        () => next(new Error('UNAUTHORIZED')),
      );
    });

    this.revocationSubscription = this.authService.socketRevocations$.subscribe(
      ({ scope, id }) => {
        server.in(`${scope}:${id}`).disconnectSockets(true);
      },
    );
  }

  async handleConnection(client: RealtimeSocket): Promise<void> {
    try {
      const session = client.data.session;

      await client.join([
        `user:${session.userId}`,
        `session:${session.sessionId}`,
        `family:${session.familyId}`,
        `hotel-access:${session.hotelId}`,
      ]);

      // Check again after joining revocation rooms
      await this.authenticate(client);

      if (!client.connected) return;

      const remaining = client.data.session.expiresAt - Date.now();

      if (remaining <= 0) {
        client.disconnect(true);
        return;
      }

      const timeout = setTimeout(() => client.disconnect(true), remaining);

      client.once('disconnect', () => {
        clearTimeout(timeout);
      });

      await client.join(this.hotelRoom(session.hotelId));

      if (client.connected) {
        client.emit('ready');
      }
    } catch {
      this.logger.warn({ socketId: client.id }, 'Socket initialization failed');

      client.disconnect(true);
    }
  }

  notifyConversation(
    hotelId: string,
    event: ConversationEventName,
    conversationId: string,
    unreadCount: number,
  ): void {
    this.server
      .to(this.hotelRoom(hotelId))
      .emit(event, { conversationId, unreadCount });
  }

  notifyMessage(
    hotelId: string,
    event: MessageEventName,
    message: Message,
  ): void {
    this.server.to(this.hotelRoom(hotelId)).emit(event, {
      conversationId: message.conversationId,
      message,
    });
  }

  disconnectHotel(hotelId: string): void {
    this.server.in(`hotel-access:${hotelId}`).disconnectSockets(true);
  }

  onModuleDestroy(): void {
    this.revocationSubscription?.unsubscribe();
  }

  private async authenticate(client: RealtimeSocket): Promise<void> {
    const origin = client.handshake.headers.origin;

    if (!origin || !this.allowedOrigins.includes(origin))
      throw new Error('INVALID_ORIGIN');

    const { token } = socketAuthSchema.parse(client.handshake.auth);

    client.data.session = await this.authService.authenticateSocket(token);
  }

  private hotelRoom(hotelId: string): string {
    return `hotel:${hotelId}`;
  }
}
