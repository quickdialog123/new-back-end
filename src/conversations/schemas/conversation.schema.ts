import { z } from 'zod';
import { ConversationStatus } from '@quickdialog/generated/prisma/client.js';

export const createConversationSchema = z.object({
  guestId: z.uuid(),
});

export const conversationIdParamSchema = z.object({
  id: z.uuid(),
});

export const listConversationsQuerySchema = z.object({
  search: z.string().trim().max(100).optional(),
  status: z.enum(ConversationStatus).optional(),
  unreadOnly: z.stringbool().default(false),
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listMessagesQuerySchema = z.object({
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

export const markConversationAsReadSchema = z.object({
  lastReadMessageId: z.uuid(),
});

export const updateConversationSchema = z.object({
  status: z.enum(ConversationStatus),
});

export type CreateConversationDTO = z.infer<typeof createConversationSchema>;
export type ConversationIdParamDTO = z.infer<typeof conversationIdParamSchema>;
export type ListConversationsQueryDTO = z.infer<
  typeof listConversationsQuerySchema
>;

export type MarkConversationAsReadDTO = z.infer<
  typeof markConversationAsReadSchema
>;

export type ListMessagesQueryDTO = z.infer<typeof listMessagesQuerySchema>;
export type UpdateConversationDTO = z.infer<typeof updateConversationSchema>;
