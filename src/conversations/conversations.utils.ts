import { Prisma } from '@quickdialog/generated/prisma/client.js';

export function paginate<T extends { id: string }>(
  records: T[],
  limit: number,
) {
  const hasMore = records.length > limit;
  const items = records.slice(0, limit);

  return {
    items,
    nextCursor: hasMore ? (items.at(-1)?.id ?? null) : null,
    hasMore,
  };
}

export const messageSelect = {
  id: true,
  conversationId: true,
  whatsappId: true,
  senderUserId: true,
  direction: true,
  source: true,
  status: true,
  type: true,
  content: true,
  metadata: true,
  timestamp: true,
  readAt: true,
  createdAt: true,
  updatedAt: true,

  senderUser: {
    select: {
      id: true,
      fullName: true,
    },
  },
} satisfies Prisma.MessageSelect;
