import { ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WebhookService } from '@quickdialog/whatsapp/webhooks/webhook.service.js';
import { MessagesService } from '@quickdialog/conversations/messages/messages.service.js';

const MOCK_WABA_ID = 'REPLACE_WITH_WHATSAPP_ACCOUNT_WABA_ID';
const MOCK_PHONE_NUMBER_ID = 'REPLACE_WITH_WHATSAPP_ACCOUNT_PHONE_NUMBER_ID';
const MOCK_GUEST_PHONE_NUMBER = 'REPLACE_WITH_GUEST_PHONE_NUMBER';
const MOCK_META_MESSAGE_ID = 'MOCK_META_MESSAGE_ID';

describe('WebhookService', () => {
  let service: WebhookService;
  const config = { getOrThrow: vi.fn(() => 'verify-token') };
  const logger = {
    setContext: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  };
  const messagesService = {
    messageCreationHandler: vi.fn().mockResolvedValue(undefined),
    messageStatusHandler: vi.fn().mockResolvedValue(undefined),
  };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        WebhookService,
        { provide: ConfigService, useValue: config },
        { provide: PinoLogger, useValue: logger },
        { provide: MessagesService, useValue: messagesService },
      ],
    }).compile();
    service = moduleRef.get(WebhookService);
  });

  it('returns the challenge for a valid verification request', () => {
    expect(service.verify('subscribe', 'verify-token', 'challenge')).toBe(
      'challenge',
    );
  });

  it.each([
    ['invalid mode', 'unsubscribe', 'verify-token', 'challenge'],
    ['invalid token', 'subscribe', 'wrong-token', 'challenge'],
    ['missing challenge', 'subscribe', 'verify-token', undefined],
  ])(
    'rejects %s verification requests',
    (_description, mode, token, challenge) => {
      expect(() => service.verify(mode, token, challenge)).toThrow(
        ForbiddenException,
      );
    },
  );

  it('awaits inbound message and delivery status processing', async () => {
    await service.receive({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: MOCK_WABA_ID,
          changes: [
            {
              field: 'messages',
              value: {
                metadata: { phone_number_id: MOCK_PHONE_NUMBER_ID },
                messages: [
                  {
                    id: MOCK_META_MESSAGE_ID,
                    from: MOCK_GUEST_PHONE_NUMBER,
                    timestamp: '1',
                    type: 'text',
                    text: { body: 'Hello' },
                  },
                ],
                statuses: [
                  {
                    id: 'status-id',
                    status: 'delivered',
                    timestamp: '2',
                    recipient_id: MOCK_GUEST_PHONE_NUMBER,
                    errors: [{ code: 1 }],
                  },
                ],
              },
            },
          ],
        },
      ],
    });

    expect(logger.info).toHaveBeenCalledOnce();
    expect(messagesService.messageCreationHandler).toHaveBeenCalledWith({
      wabaId: MOCK_WABA_ID,
      phoneNumberId: MOCK_PHONE_NUMBER_ID,
      metaMessageId: MOCK_META_MESSAGE_ID,
      from: MOCK_GUEST_PHONE_NUMBER,
      type: 'text',
      text: 'Hello',
      timestamp: '1',
    });
    expect(messagesService.messageStatusHandler).toHaveBeenCalledWith({
      wabaId: MOCK_WABA_ID,
      phoneNumberId: MOCK_PHONE_NUMBER_ID,
      metaMessageId: 'status-id',
      status: 'delivered',
      timestamp: '2',
      recipientId: MOCK_GUEST_PHONE_NUMBER,
      errors: [{ code: 1 }],
    });
  });

  it('accepts webhook payloads without entries', async () => {
    await expect(
      service.receive({ object: 'whatsapp_business_account' }),
    ).resolves.toBeUndefined();

    expect(logger.info).toHaveBeenCalledOnce();
  });

  it('ignores non-message changes and warns when message metadata has no phone ID', async () => {
    await service.receive({
      object: 'whatsapp_business_account',
      entry: [
        {
          id: MOCK_WABA_ID,
          changes: [
            { field: 'account_update', value: {} },
            { field: 'messages', value: { metadata: {}, messages: [] } },
          ],
        },
      ],
    });

    expect(logger.warn).toHaveBeenCalledWith(
      { wabaId: MOCK_WABA_ID },
      'WhatsApp webhook received without phone_number_id',
    );
    expect(messagesService.messageCreationHandler).not.toHaveBeenCalled();
  });
});
