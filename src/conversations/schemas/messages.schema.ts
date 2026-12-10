import { z } from 'zod';
import { ConversationsService } from '../conversations.service.js';

export type IncomingMessageInput = {
  wabaId: string;
  phoneNumberId: string;
  metaMessageId: string;
  from: string;
  type: string;
  text: string | null;
  timestamp: string;
};

export const conversationMessagesParamSchema = z.object({
  conversationId: z.uuid(),
});

const textMessageSchema = z.object({
  type: z.literal('TEXT'),
  content: z.string().trim().min(1).max(4096),
  idempotencyKey: z.uuid(),
});

const templateMessageSchema = z.object({
  type: z.literal('TEMPLATE'),
  templateName: z.string().min(1),
  templateLanguage: z.string().min(1),
  idempotencyKey: z.uuid(),
});

export const sendMessageSchema = z.discriminatedUnion('type', [
  textMessageSchema,
  templateMessageSchema,
]);

export type ConversationMessagesParamDTO = z.infer<
  typeof conversationMessagesParamSchema
>;

export type SendMessageDTO = z.infer<typeof sendMessageSchema>;

export type ConversationWhatsAppAccount = NonNullable<
  Awaited<
    ReturnType<ConversationsService['getConversationWithAccessToken']>
  >['whatsappAccount']
>;
