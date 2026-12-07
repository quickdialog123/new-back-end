import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { PinoLogger } from 'nestjs-pino';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { WebhookController } from '@quickdialog/whatsapp/webhooks/webhook.controller.js';
import { WebhookSignatureGuard } from '@quickdialog/whatsapp/webhooks/webhook-signature.guard.js';
import { WebhookService } from '@quickdialog/whatsapp/webhooks/webhook.service.js';

const MOCK_WABA_ID = 'REPLACE_WITH_WHATSAPP_ACCOUNT_WABA_ID';
const MOCK_PHONE_NUMBER_ID = 'REPLACE_WITH_WHATSAPP_ACCOUNT_PHONE_NUMBER_ID';
const MOCK_GUEST_PHONE_NUMBER = 'REPLACE_WITH_GUEST_PHONE_NUMBER';
const MOCK_META_MESSAGE_ID = 'MOCK_META_MESSAGE_ID';

describe('WebhookController', () => {
  let controller: WebhookController;
  const webhookService = { verify: vi.fn(), receive: vi.fn() };

  beforeEach(async () => {
    vi.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      controllers: [WebhookController],
      providers: [
        { provide: WebhookService, useValue: webhookService },
        WebhookSignatureGuard,
        { provide: ConfigService, useValue: { getOrThrow: vi.fn() } },
        {
          provide: PinoLogger,
          useValue: { setContext: vi.fn(), warn: vi.fn() },
        },
      ],
    }).compile();
    controller = moduleRef.get(WebhookController);
  });

  it('delegates verification challenges', () => {
    webhookService.verify.mockReturnValue('challenge');

    expect(controller.verify('subscribe', 'verify-token', 'challenge')).toBe(
      'challenge',
    );
    expect(webhookService.verify).toHaveBeenCalledWith(
      'subscribe',
      'verify-token',
      'challenge',
    );
  });

  it('acknowledges webhook payloads after delegating them', async () => {
    const payload = {
      object: 'whatsapp_business_account',
      entry: [
        {
          id: MOCK_WABA_ID,
          changes: [
            {
              field: 'messages',
              value: {
                messaging_product: 'whatsapp',
                metadata: {
                  display_phone_number: 'MOCK_DISPLAY_PHONE_NUMBER',
                  phone_number_id: MOCK_PHONE_NUMBER_ID,
                },
                contacts: [
                  {
                    profile: { name: 'Mock Guest' },
                    wa_id: MOCK_GUEST_PHONE_NUMBER,
                  },
                ],
                messages: [
                  {
                    id: MOCK_META_MESSAGE_ID,
                    timestamp: '1504902988',
                    from: MOCK_GUEST_PHONE_NUMBER,
                    type: 'text',
                    text: { body: 'Mock inbound message' },
                  },
                ],
              },
            },
          ],
        },
      ],
    };

    await expect(controller.receive(payload)).resolves.toEqual({
      received: true,
    });
    expect(webhookService.receive).toHaveBeenCalledWith(payload);
  });
});
