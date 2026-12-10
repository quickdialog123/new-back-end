import type { Server, Socket } from 'socket.io';
import type { SocketSession } from '@quickdialog/auth/types/socket-session.type.js';
import type { Message } from '@quickdialog/generated/prisma/client.js';

export type ConversationEvent = {
  conversationId: string;
  unreadCount: number;
};

export type MessageEvent = {
  conversationId: string;
  message: Message;
};

export type ConversationEventName =
  'conversation.created' | 'conversation.updated';

export type MessageEventName = 'message.created' | 'message.updated';

export type ServerToClientEvents = {
  ready: () => void;
  'conversation.created': (data: ConversationEvent) => void;
  'conversation.updated': (data: ConversationEvent) => void;
  'message.created': (data: MessageEvent) => void;
  'message.updated': (data: MessageEvent) => void;
};

type EmptyEvents = Record<never, never>;

type SocketData = {
  session: SocketSession;
};

export type RealtimeServer = Server<
  EmptyEvents,
  ServerToClientEvents,
  EmptyEvents,
  SocketData
>;

export type RealtimeSocket = Socket<
  EmptyEvents,
  ServerToClientEvents,
  EmptyEvents,
  SocketData
>;
