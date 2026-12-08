import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { PrismaService } from '@quickdialog/database/prisma.service.js';
import { RealtimeGateway } from '@quickdialog/realtime/realtime.gateway.js';
import { UserRole, type Prisma } from '@quickdialog/generated/prisma/client.js';

import type {
  CreateConversationDTO,
  ListConversationsQueryDTO,
  MarkConversationAsReadDTO,
  UpdateConversationDTO,
} from './schemas/conversation.schema.js';
import { AuthenticatedUser } from '@quickdialog/auth/types/authenticated-user.type.js';
import { messageSelect, paginate } from './conversations.utils.js';

/**
 *  https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages#customer-service-windows
 */
const CUSTOMER_SERVICE_WINDOW_MS = 24 * 60 * 60 * 1000;

const conversationSelect = {
  id: true,
  hotelId: true,
  guestId: true,
  whatsappAccountId: true,
  userId: true,
  status: true,
  unreadCount: true,
  lastMessageAt: true,
  lastIncomingAt: true,
  createdAt: true,
  updatedAt: true,
  guest: {
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phoneNumber: true,
      floorNumber: true,
      roomNumber: true,
      checkInDate: true,
      checkOutDate: true,
      marketingConsent: true,
      address: true,
    },
  },
  user: {
    select: {
      id: true,
      fullName: true,
    },
  },
  whatsappAccount: {
    select: {
      id: true,
      displayPhoneNumber: true,
      verifiedName: true,
      status: true,
      phoneNumberId: true,
    },
  },
  messages: {
    take: 1,
    orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
    select: messageSelect,
  },
} satisfies Prisma.ConversationSelect;

type ConversationRecord = Prisma.ConversationGetPayload<{
  select: typeof conversationSelect;
}>;

@Injectable()
export class ConversationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async findOrCreate(hotelId: string, input: CreateConversationDTO) {
    const { guestId } = input;

    const guest = await this.prisma.guest.findFirst({
      where: {
        id: guestId,
        hotelId,
      },
      select: {
        id: true,
      },
    });

    if (!guest) {
      throw new NotFoundException('Guest not found');
    }

    const whatsappAccount = await this.prisma.whatsAppAccount.findFirst({
      where: {
        hotelId,
        status: 'CONNECTED',
      },
      select: {
        id: true,
      },
    });

    if (!whatsappAccount) {
      throw new ConflictException('No connected WhatsApp account');
    }

    const data = {
      hotelId,
      guestId,
      whatsappAccountId: whatsappAccount.id,
    };

    const { count } = await this.prisma.conversation.createMany({
      data,
      skipDuplicates: true,
    });

    const conversation = await this.prisma.conversation.findUniqueOrThrow({
      where: {
        hotelId_whatsappAccountId_guestId: data,
      },
      select: conversationSelect,
    });

    if (count > 0) {
      // placeholder
      this.realtime.notifyConversation(
        hotelId,
        'conversation.created',
        conversation.id,
        conversation.unreadCount,
      );
    }

    return this.presentConversation(conversation);
  }

  async findAll(hotelId: string, query: ListConversationsQueryDTO) {
    const { search, status, unreadOnly, cursor, limit } = query;

    const filters: Prisma.ConversationWhereInput = {
      hotelId,
      ...(status && { status }),
      ...(unreadOnly && {
        unreadCount: { gt: 0 },
      }),
      ...(search && {
        guest: {
          AND: search.split(/\s+/).map((term) => ({
            OR: [
              {
                firstName: {
                  contains: term,
                  mode: 'insensitive',
                },
              },
              {
                lastName: {
                  contains: term,
                  mode: 'insensitive',
                },
              },
              {
                phoneNumber: {
                  contains: term,
                },
              },
            ],
          })),
        },
      }),
    };

    let where = filters;

    if (cursor) {
      const boundary = await this.prisma.conversation.findFirst({
        where: {
          id: cursor,
          hotelId,
        },
        select: {
          id: true,
          lastMessageAt: true,
        },
      });

      if (!boundary) {
        throw new BadRequestException('Invalid conversation cursor');
      }

      const olderConversations: Prisma.ConversationWhereInput =
        boundary.lastMessageAt === null
          ? {
              lastMessageAt: null,
              id: { lt: boundary.id },
            }
          : {
              OR: [
                {
                  lastMessageAt: {
                    lt: boundary.lastMessageAt,
                  },
                },
                {
                  lastMessageAt: boundary.lastMessageAt,
                  id: { lt: boundary.id },
                },
                {
                  lastMessageAt: null,
                },
              ],
            };

      where = {
        AND: [filters, olderConversations],
      };
    }

    const conversations = await this.prisma.conversation.findMany({
      where,
      select: conversationSelect,
      orderBy: [
        {
          lastMessageAt: {
            sort: 'desc',
            nulls: 'last',
          },
        },
        { id: 'desc' },
      ],
      take: limit + 1,
    });

    const page = paginate(conversations, limit);

    return {
      ...page,
      items: page.items.map((conversation) =>
        this.presentConversation(conversation),
      ),
    };
  }

  async findOne(hotelId: string, id: string) {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id,
        hotelId,
      },
      select: conversationSelect,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return this.presentConversation(conversation);
  }

  async markAsRead(
    hotelId: string,
    conversationId: string,
    input: MarkConversationAsReadDTO,
  ) {
    const result = await this.prisma.$transaction(async (tx) => {
      const conversations = await tx.$queryRaw<
        { id: string; unreadCount: number }[]
      >`
        SELECT "id", "unreadCount"
        FROM "Conversation"
        WHERE "id" = ${conversationId}
          AND "hotelId" = ${hotelId}
        FOR UPDATE
      `;

      const conversation = conversations[0];

      if (!conversation) {
        throw new NotFoundException('Conversation not found');
      }

      const boundary = await tx.message.findFirst({
        where: {
          id: input.lastReadMessageId,
          conversationId,
        },
        select: {
          id: true,
          timestamp: true,
        },
      });

      if (!boundary) {
        throw new BadRequestException(
          'Message does not belong to this conversation',
        );
      }

      const updated = await tx.message.updateMany({
        where: {
          conversationId,
          direction: 'INCOMING',
          readAt: null,
          OR: [
            {
              timestamp: {
                lt: boundary.timestamp,
              },
            },
            {
              timestamp: boundary.timestamp,
              id: {
                lte: boundary.id,
              },
            },
          ],
        },
        data: {
          readAt: new Date(),
        },
      });

      const unreadCount = await tx.message.count({
        where: {
          conversationId,
          direction: 'INCOMING',
          readAt: null,
        },
      });

      const changed =
        updated.count > 0 || conversation.unreadCount !== unreadCount;

      if (conversation.unreadCount !== unreadCount) {
        await tx.conversation.update({
          where: {
            id: conversationId,
            hotelId,
          },
          data: {
            unreadCount,
          },
        });
      }

      return {
        conversationId,
        unreadCount,
        markedAsRead: updated.count,
        changed,
      };
    });

    const { changed, ...response } = result;

    if (changed) {
      this.realtime.notifyConversation(
        hotelId,
        'conversation.updated',
        conversationId,
        result.unreadCount,
      );
    }

    return response;
  }

  async update(hotelId: string, id: string, input: UpdateConversationDTO) {
    const conversation = await this.prisma.conversation.update({
      where: {
        id,
        hotelId,
      },
      data: {
        status: input.status,
      },
      select: conversationSelect,
    });

    this.realtime.notifyConversation(
      hotelId,
      'conversation.updated',
      conversation.id,
      conversation.unreadCount,
    );

    return this.presentConversation(conversation);
  }

  async assign(user: AuthenticatedUser, id: string) {
    const hotelId = user.hotelId!;

    const { count } = await this.prisma.conversation.updateMany({
      where: {
        id,
        hotelId,
        status: 'OPEN',
        userId: null,
      },
      data: {
        userId: user.userId,
      },
    });

    const conversation = await this.findOne(hotelId, id);

    if (count === 0) {
      if (conversation.status === 'CLOSED') {
        throw new ConflictException('Conversation is closed');
      }

      if (conversation.userId === user.userId) {
        return conversation;
      }

      throw new ConflictException(
        'Conversation is already assigned or assignment has changed',
      );
    }

    this.realtime.notifyConversation(
      hotelId,
      'conversation.updated',
      id,
      conversation.unreadCount,
    );

    return conversation;
  }

  async unassign(user: AuthenticatedUser, id: string) {
    const hotelId = user.hotelId!;

    const { count } = await this.prisma.conversation.updateMany({
      where: {
        id,
        hotelId,
        userId: user.role === UserRole.OWNER ? { not: null } : user.userId,
      },
      data: {
        userId: null,
      },
    });

    const conversation = await this.findOne(hotelId, id);

    if (count === 0) {
      if (conversation.userId === null) {
        return conversation;
      }

      if (user.role !== UserRole.OWNER && conversation.userId !== user.userId) {
        throw new ForbiddenException(
          'Only the assigned user or owner can unassign this conversation',
        );
      }

      throw new ConflictException('Conversation assignment has changed');
    }

    this.realtime.notifyConversation(
      hotelId,
      'conversation.updated',
      id,
      conversation.unreadCount,
    );

    return conversation;
  }

  async getConversationWithAccessToken(
    hotelId: string,
    conversationId: string,
  ) {
    const conversationSelector = {
      ...conversationSelect,
      whatsappAccount: {
        select: {
          ...conversationSelect.whatsappAccount.select,
          accessTokenEncrypted: true,
        },
      },
    } satisfies Prisma.ConversationSelect;
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        hotelId,
      },
      select: conversationSelector,
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    return this.presentConversation(conversation);
  }

  private presentConversation<T extends ConversationRecord>(conversation: T) {
    const { messages, lastIncomingAt, ...data } = conversation;

    const windowExpiresAt = lastIncomingAt
      ? new Date(lastIncomingAt.getTime() + CUSTOMER_SERVICE_WINDOW_MS)
      : null;

    return {
      ...data,
      lastIncomingAt,
      lastMessage: messages[0] ?? null,
      windowExpiresAt,
      isWindowOpen:
        windowExpiresAt !== null && windowExpiresAt.getTime() > Date.now(),
    };
  }
}
