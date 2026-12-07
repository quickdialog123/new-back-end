import { ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PinoLogger } from 'nestjs-pino';

import type { MetaWebhookPayload } from './webhook.types.js';
import { MessagesService } from '@quickdialog/conversations/messages/messages.service.js';

@Injectable()
export class WebhookService {
  constructor(
    private readonly config: ConfigService,
    private readonly logger: PinoLogger,
    private readonly messagesService: MessagesService,
  ) {
    this.logger.setContext(WebhookService.name);
  }

  verify(
    mode: string | undefined,
    verifyToken: string | undefined,
    challenge: string | undefined,
  ): string {
    const expectedToken = this.config.getOrThrow<string>(
      'meta.webhook.verifyToken',
    );

    if (mode !== 'subscribe' || verifyToken !== expectedToken || !challenge) {
      throw new ForbiddenException('WhatsApp webhook verification failed');
    }

    return challenge;
  }

  async receive(payload: MetaWebhookPayload): Promise<void> {
    this.logger.info({ payload }, 'WhatsApp webhook received');
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        if (change.field !== 'messages') continue;

        const value = change.value;
        const phoneNumberId = value.metadata?.phone_number_id;

        if (!phoneNumberId) {
          this.logger.warn(
            { wabaId: entry.id },
            'WhatsApp webhook received without phone_number_id',
          );

          continue;
        }

        for (const message of value.messages ?? []) {
          await this.messagesService.messageCreationHandler({
            wabaId: entry.id,
            phoneNumberId,
            metaMessageId: message.id,
            from: message.from,
            type: message.type,
            text: message.text?.body ?? null,
            timestamp: message.timestamp,
          });
        }

        for (const status of value.statuses ?? []) {
          await this.messagesService.messageStatusHandler({
            wabaId: entry.id,
            phoneNumberId,
            metaMessageId: status.id,
            status: status.status,
            timestamp: status.timestamp,
            recipientId: status.recipient_id,
            errors: status.errors ?? [],
          });
        }
      }
    }
  }
}
