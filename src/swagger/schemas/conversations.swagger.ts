import {
  ConversationStatus,
  MessageDirection,
  MessageSource,
  MessageStatus,
  MessageType,
  WhatsAppAccountStatus,
} from '@quickdialog/generated/prisma/client.js';

const uuidSchema = {
  type: 'string',
  format: 'uuid',
};

const nullableUuidSchema = {
  ...uuidSchema,
  nullable: true,
};

const dateTimeSchema = {
  type: 'string',
  format: 'date-time',
};

const nullableDateTimeSchema = {
  ...dateTimeSchema,
  nullable: true,
};

const nullableStringSchema = {
  type: 'string',
  nullable: true,
};

const conversationStatusSchema = {
  type: 'string',
  enum: Object.values(ConversationStatus),
};

const userSummarySchema = {
  type: 'object',
  nullable: true,
  required: ['id', 'fullName'],
  properties: {
    id: uuidSchema,
    fullName: { type: 'string' },
  },
};

export const createConversationRequestSwaggerSchema = {
  type: 'object',
  required: ['guestId'],
  properties: {
    guestId: uuidSchema,
  },
};

export const updateConversationRequestSwaggerSchema = {
  type: 'object',
  required: ['status'],
  properties: {
    status: conversationStatusSchema,
  },
};

export const markConversationAsReadRequestSwaggerSchema = {
  type: 'object',
  required: ['lastReadMessageId'],
  properties: {
    lastReadMessageId: uuidSchema,
  },
};

const messageProperties = {
  id: uuidSchema,
  conversationId: uuidSchema,
  whatsappId: nullableStringSchema,
  senderUserId: nullableUuidSchema,

  direction: {
    type: 'string',
    enum: Object.values(MessageDirection),
  },

  source: {
    type: 'string',
    enum: Object.values(MessageSource),
  },

  status: {
    type: 'string',
    enum: Object.values(MessageStatus),
  },

  type: {
    type: 'string',
    enum: Object.values(MessageType),
  },

  content: nullableStringSchema,

  metadata: {
    nullable: true,
    description: 'Optional JSON metadata associated with the message',
  },

  timestamp: dateTimeSchema,
  readAt: nullableDateTimeSchema,
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,

  senderUser: userSummarySchema,
};

export const messageResponseSwaggerSchema = {
  type: 'object',
  required: Object.keys(messageProperties),
  properties: messageProperties,
};

const conversationProperties = {
  id: uuidSchema,
  hotelId: uuidSchema,
  guestId: uuidSchema,
  whatsappAccountId: uuidSchema,
  userId: nullableUuidSchema,

  status: conversationStatusSchema,

  unreadCount: {
    type: 'integer',
    minimum: 0,
  },

  lastMessageAt: nullableDateTimeSchema,
  lastIncomingAt: nullableDateTimeSchema,
  createdAt: dateTimeSchema,
  updatedAt: dateTimeSchema,

  guest: {
    type: 'object',
    required: ['id', 'firstName', 'lastName', 'phoneNumber'],
    properties: {
      id: uuidSchema,
      firstName: { type: 'string' },
      lastName: { type: 'string' },
      phoneNumber: { type: 'string' },
    },
  },

  user: userSummarySchema,

  whatsappAccount: {
    type: 'object',
    required: ['id', 'displayPhoneNumber', 'verifiedName', 'status'],
    properties: {
      id: uuidSchema,
      displayPhoneNumber: nullableStringSchema,
      verifiedName: nullableStringSchema,
      status: {
        type: 'string',
        enum: Object.values(WhatsAppAccountStatus),
      },
    },
  },

  lastMessage: {
    ...messageResponseSwaggerSchema,
    nullable: true,
  },

  windowExpiresAt: nullableDateTimeSchema,

  isWindowOpen: {
    type: 'boolean',
    description:
      'Whether the 24-hour customer service window is currently open',
  },
};

export const conversationResponseSwaggerSchema = {
  type: 'object',
  required: Object.keys(conversationProperties),
  properties: conversationProperties,
};

export const conversationListResponseSwaggerSchema = {
  type: 'object',
  required: ['items', 'nextCursor', 'hasMore'],
  properties: {
    items: {
      type: 'array',
      items: conversationResponseSwaggerSchema,
    },
    nextCursor: nullableUuidSchema,
    hasMore: { type: 'boolean' },
  },
};

export const messageListResponseSwaggerSchema = {
  type: 'object',
  required: ['items', 'nextCursor', 'hasMore'],
  properties: {
    items: {
      type: 'array',
      items: messageResponseSwaggerSchema,
    },
    nextCursor: nullableUuidSchema,
    hasMore: { type: 'boolean' },
  },
};

export const markConversationAsReadResponseSwaggerSchema = {
  type: 'object',
  required: ['conversationId', 'unreadCount', 'markedAsRead'],
  properties: {
    conversationId: uuidSchema,
    unreadCount: {
      type: 'integer',
      minimum: 0,
    },
    markedAsRead: {
      type: 'integer',
      minimum: 0,
    },
  },
};
