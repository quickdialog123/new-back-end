export const conversationCreateRequestExample = {
  guestId: '5f6e7d8c-9b0a-4c1d-8e2f-1234567890ab',
};

export const conversationUpdateRequestExample = {
  status: 'CLOSED',
};

export const messageResponseExample = {
  id: 'db26c447-02be-4810-98c8-b1c266b4c941',
  conversationId: 'b925725d-5510-4d7c-b432-3d787da4f012',
  whatsappId: 'wamid.example',
  senderUserId: null,
  direction: 'INCOMING',
  source: 'GUEST',
  status: 'RECEIVED',
  type: 'TEXT',
  content: 'Hello, is my room available?',
  metadata: null,
  timestamp: '2026-11-30T15:00:00.000Z',
  readAt: null,
  createdAt: '2026-11-30T15:00:01.000Z',
  updatedAt: '2026-11-30T15:00:01.000Z',
  senderUser: null,
};

export const conversationResponseExample = {
  id: messageResponseExample.conversationId,
  hotelId: '2ec22ad8-0e09-43e1-a818-dc5345fc777b',
  guestId: conversationCreateRequestExample.guestId,
  whatsappAccountId: '0c6ff8b2-38b8-4f83-a426-3ec941acb83e',
  userId: null,
  status: 'OPEN',
  unreadCount: 1,
  lastMessageAt: messageResponseExample.timestamp,
  lastIncomingAt: messageResponseExample.timestamp,
  createdAt: '2026-11-30T14:00:00.000Z',
  updatedAt: '2026-11-30T15:00:01.000Z',

  guest: {
    id: conversationCreateRequestExample.guestId,
    firstName: 'Sam',
    lastName: 'Guest',
    phoneNumber: '+15550100000',
  },

  user: null,

  whatsappAccount: {
    id: '0c6ff8b2-38b8-4f83-a426-3ec941acb83e',
    displayPhoneNumber: '+15550100001',
    verifiedName: 'Example Hotel',
    status: 'CONNECTED',
  },

  lastMessage: messageResponseExample,
  windowExpiresAt: '2026-12-01T15:00:00.000Z',
  isWindowOpen: true,
};

export const emptyConversationResponseExample = {
  ...conversationResponseExample,
  unreadCount: 0,
  lastMessageAt: null,
  lastIncomingAt: null,
  lastMessage: null,
  windowExpiresAt: null,
  isWindowOpen: false,
  updatedAt: conversationResponseExample.createdAt,
};

export const conversationListResponseExample = {
  items: [conversationResponseExample],
  nextCursor: null,
  hasMore: false,
};

export const messageListResponseExample = {
  items: [messageResponseExample],
  nextCursor: null,
  hasMore: false,
};

export const markConversationAsReadRequestExample = {
  lastReadMessageId: messageResponseExample.id,
};

export const markConversationAsReadResponseExample = {
  conversationId: conversationResponseExample.id,
  unreadCount: 0,
  markedAsRead: 1,
};
