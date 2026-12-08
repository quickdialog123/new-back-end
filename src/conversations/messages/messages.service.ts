import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ListMessagesQueryDTO } from '../schemas/conversation.schema.js';
import { PrismaService } from '@quickdialog/database/prisma.service.js';
import {
  Message,
  MessageStatus,
  Prisma,
} from '@quickdialog/generated/prisma/client.js';
import { messageSelect, paginate } from '../conversations.utils.js';
import {
  ConversationWhatsAppAccount,
  IncomingMessageInput,
  SendMessageDTO,
} from '../schemas/messages.schema.js';
import { randomUUID } from 'node:crypto';
import { ConversationsService } from '../conversations.service.js';
import { MetaGraphClient } from '@quickdialog/whatsapp/meta/meta-graph.client.js';
import { RealtimeGateway } from '@quickdialog/realtime/realtime.gateway.js';
import { ConfigService } from '@nestjs/config';
import { decryptMetaToken } from '@quickdialog/whatsapp/meta/meta-token.util.js';

@Injectable()
export class MessagesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly conversationService: ConversationsService,
    private readonly meta: MetaGraphClient,
    private readonly realtime: RealtimeGateway,
    private readonly config: ConfigService,
  ) {}

  async findMessages(
    hotelId: string,
    conversationId: string,
    query: ListMessagesQueryDTO,
  ) {
    await this.assertConversation(hotelId, conversationId);

    const { cursor, limit } = query;

    const where: Prisma.MessageWhereInput = {
      conversationId,
      conversation: {
        hotelId,
      },
    };

    if (cursor) {
      const boundary = await this.prisma.message.findFirst({
        where: {
          ...where,
          id: cursor,
        },
        select: {
          id: true,
          timestamp: true,
        },
      });

      if (!boundary) {
        throw new BadRequestException('Invalid message cursor');
      }

      where.OR = [
        {
          timestamp: {
            lt: boundary.timestamp,
          },
        },
        {
          timestamp: boundary.timestamp,
          id: {
            lt: boundary.id,
          },
        },
      ];
    }

    const messages = await this.prisma.message.findMany({
      where,
      select: messageSelect,
      orderBy: [{ timestamp: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    return paginate(messages, limit);
  }

  async messageCreationHandler({
    wabaId,
    phoneNumberId,
    metaMessageId,
    from,
    type,
    text,
    timestamp,
  }: IncomingMessageInput) {
    if (type !== 'text') return;

    const whatsappAccount = await this.getWhatsAppAccount(
      wabaId,
      phoneNumberId,
    );

    const guest = await this.prisma.guest.upsert({
      where: {
        phoneNumber_hotelId: {
          phoneNumber: from,
          hotelId: whatsappAccount.hotelId,
        },
      },
      create: {
        phoneNumber: from,
        hotelId: whatsappAccount.hotelId,
        status: 'LEAD',
      },
      update: {},
      select: {
        id: true,
      },
    });

    const messageTimestamp = new Date(Number(timestamp) * 1000);

    const notification = await this.prisma.$transaction(async (tx) => {
      const conversation = await tx.conversation.upsert({
        where: {
          hotelId_whatsappAccountId_guestId: {
            hotelId: whatsappAccount.hotelId,
            whatsappAccountId: whatsappAccount.id,
            guestId: guest.id,
          },
        },
        create: {
          hotelId: whatsappAccount.hotelId,
          whatsappAccountId: whatsappAccount.id,
          guestId: guest.id,
          createdAt: messageTimestamp,
        },
        update: {},
        select: {
          id: true,
        },
      });

      const result = await tx.message.createManyAndReturn({
        data: [
          {
            conversationId: conversation.id,
            whatsappId: metaMessageId,
            direction: 'INCOMING',
            source: 'GUEST',
            status: 'RECEIVED',
            type: 'TEXT',
            idempotencyKey: randomUUID(),
            content: text,
            timestamp: messageTimestamp,
          },
        ],
        skipDuplicates: true,
      });

      if (result.length === 0) return null;

      await tx.conversation.update({
        where: {
          id: conversation.id,
        },
        data: {
          unreadCount: {
            increment: 1,
          },
        },
      });

      await tx.conversation.updateMany({
        where: {
          id: conversation.id,
          OR: [
            { lastIncomingAt: null },
            { lastIncomingAt: { lt: messageTimestamp } },
          ],
        },
        data: {
          lastIncomingAt: messageTimestamp,
        },
      });

      await tx.conversation.updateMany({
        where: {
          id: conversation.id,
          OR: [
            { lastMessageAt: null },
            { lastMessageAt: { lt: messageTimestamp } },
          ],
        },
        data: {
          lastMessageAt: messageTimestamp,
        },
      });

      return {
        conversationId: conversation.id,
        messages: result,
      };
    });

    if (notification) {
      this.realtime.notifyMessage(
        whatsappAccount.hotelId,
        'message.created',
        notification.messages[0],
      );
    }
  }

  async messageStatusHandler({
    wabaId,
    phoneNumberId,
    metaMessageId,
    timestamp,
    status,
    recipientId,
    errors,
  }: {
    wabaId: string;
    phoneNumberId: string;
    metaMessageId: string;
    status: string;
    timestamp: string;
    recipientId: string;
    errors: Array<{
      code: number;
      title?: string;
      message?: string;
      error_data?: {
        details?: string;
      };
    }>;
  }) {
    const whatsappAccount = await this.getWhatsAppAccount(
      wabaId,
      phoneNumberId,
    );
    const message = await this.prisma.message.findFirst({
      where: {
        whatsappId: metaMessageId,
        conversation: {
          hotelId: whatsappAccount.hotelId,
          whatsappAccountId: whatsappAccount.id,
        },
      },
      select: {
        id: true,
      },
    });

    if (!message) {
      throw new NotFoundException('Message not found for WhatsApp status');
    }

    const normalizedStatus = Object.values(MessageStatus).find(
      (messageStatus) => messageStatus === status.toUpperCase(),
    );

    const updatedMessage = await this.prisma.message.update({
      where: {
        id: message.id,
      },
      data: {
        status: normalizedStatus ?? MessageStatus.UNKNOWN,
        ...(normalizedStatus === MessageStatus.SENT
          ? { timestamp: new Date(Number(timestamp) * 1000) }
          : {}),
        ...(normalizedStatus === MessageStatus.READ
          ? { readAt: new Date(Number(timestamp) * 1000) }
          : {}),
        metadata: {
          recipientId,
          errors,
        },
      },
    });

    this.realtime.notifyMessage(
      whatsappAccount.hotelId,
      'message.updated',
      updatedMessage,
    );
  }

  async sendMessage(
    hotelId: string,
    userId: string,
    conversationId: string,
    body: SendMessageDTO,
  ) {
    const conversation =
      await this.conversationService.getConversationWithAccessToken(
        hotelId,
        conversationId,
      );

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }

    if (
      conversation.whatsappAccount.phoneNumberId === null ||
      conversation.whatsappAccount.status !== 'CONNECTED'
    ) {
      throw new BadRequestException(
        'Cannot send message to a conversation without a phone number ID or with a disconnected WhatsApp account',
      );
    }

    if (
      conversation.lastIncomingAt &&
      conversation.lastIncomingAt > new Date(Date.now() - 24 * 60 * 60 * 1000)
    ) {
      throw new BadRequestException(
        'Cannot send message to a conversation with an incoming message in the last 24 hours',
      );
    }

    switch (body.type) {
      case 'TEXT':
        await this.sendTextMessage(
          userId,
          conversation.whatsappAccount,
          conversationId,
          conversation.guest.phoneNumber,
          body.content,
        );
        break;
      case 'TEMPLATE':
        await this.sendTemplateMessage(
          userId,
          conversation.whatsappAccount,
          conversationId,
          body.templateName,
          body.templateLanguage,
        );
        break;
      default:
        throw new BadRequestException('Invalid message type');
    }

    const updatedConversation = await this.prisma.conversation.update({
      where: {
        id: conversationId,
      },
      data: {
        lastMessageAt: new Date(),
      },
    });

    if (!updatedConversation) {
      throw new NotFoundException(
        'Conversation not found after sending message',
      );
    }
  }

  private async sendTextMessage(
    userId: string,
    whatsappAccount: ConversationWhatsAppAccount,
    conversationId: string,
    phoneNumber: string,
    content: string,
  ) {
    const messageTimestamp = new Date();
    const message = await this.prisma.message.create({
      data: {
        conversationId,
        direction: 'OUTGOING',
        source: 'STAFF',
        status: 'PENDING',
        type: 'TEXT',
        idempotencyKey: randomUUID(),
        senderUserId: userId,
        content,
        timestamp: messageTimestamp,
      },
    });

    const encryptionKey = this.config.getOrThrow<string>(
      'meta.tokenEncryptionKey',
    );

    let metaSendMessage: string;
    try {
      metaSendMessage = await this.meta.sendMetaMessage(
        whatsappAccount.phoneNumberId,
        decryptMetaToken(whatsappAccount.accessTokenEncrypted!, encryptionKey),
        phoneNumber,
        {
          type: 'text',
          content,
        },
      );
    } catch (error) {
      await this.prisma.message.update({
        where: { id: message.id },
        data: { status: MessageStatus.FAILED },
      });
      await this.prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: messageTimestamp },
      });
      throw error;
    }

    await this.prisma.message.update({
      where: {
        id: message.id,
      },
      data: {
        whatsappId: metaSendMessage,
      },
    });
  }

  private async sendTemplateMessage(
    userId: string,
    whatsappAccount: ConversationWhatsAppAccount,
    conversationId: string,
    templateName: string,
    templateLanguage: string,
  ) {
    //Yet to be implemented
  }

  private async assertConversation(
    hotelId: string,
    conversationId: string,
  ): Promise<void> {
    const conversation = await this.prisma.conversation.findFirst({
      where: {
        id: conversationId,
        hotelId,
      },
      select: {
        id: true,
      },
    });

    if (!conversation) {
      throw new NotFoundException('Conversation not found');
    }
  }

  private async getWhatsAppAccount(wabaId: string, phoneNumberId: string) {
    const whatsappAccount = await this.prisma.whatsAppAccount.findFirst({
      where: {
        wabaId,
        phoneNumberId,
      },
      select: {
        id: true,
        hotelId: true,
      },
    });

    if (!whatsappAccount) {
      throw new NotFoundException('WhatsApp account not found');
    }

    return whatsappAccount;
  }
}
