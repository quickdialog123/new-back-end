import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';

import { Public } from '@quickdialog/common/decorators/public.decorator.js';
import { SkipOriginCheck } from '@quickdialog/common/decorators/skip-origin-check.decorator.js';

import { WebhookService } from './webhook.service.js';
import type { MetaWebhookPayload } from './webhook.types.js';
import { ApiTags } from '@nestjs/swagger';
import { SWAGGER_TAGS } from '@quickdialog/swagger/swagger.tags.js';
import { WebhookSignatureGuard } from './webhook-signature.guard.js';
import {
  ApiReceiveWhatsAppWebhookDocs,
  ApiVerifyWhatsAppWebhookDocs,
} from '@quickdialog/swagger/decorators/webhooks.decorator.js';

@Public()
@SkipOriginCheck()
@ApiTags(SWAGGER_TAGS.WHATSAPP.WEBHOOK.ROOT)
@Controller('whatsapp/webhooks')
export class WebhookController {
  constructor(private readonly webhookService: WebhookService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiVerifyWhatsAppWebhookDocs()
  verify(
    @Query('hub.mode') mode?: string,
    @Query('hub.verify_token')
    verifyToken?: string,
    @Query('hub.challenge')
    challenge?: string,
  ): string {
    return this.webhookService.verify(mode, verifyToken, challenge);
  }

  @Post()
  @UseGuards(WebhookSignatureGuard)
  @HttpCode(HttpStatus.OK)
  @ApiReceiveWhatsAppWebhookDocs()
  async receive(
    @Body() payload: MetaWebhookPayload,
  ): Promise<{ received: true }> {
    /*    const entry = payload.entry?.[0];
    const value = entry?.changes?.[0]?.value;

    if (entry && value) {
      entry.id = '2487223478749931';

      if (value.metadata) {
        value.metadata.phone_number_id = '1325283954012639';
      }

      for (const contact of value.contacts ?? []) {
        contact.wa_id = '+15005550003';
      }

      for (const message of value.messages ?? []) {
        message.from = '+15005550003';
      }
    }
*/

    await this.webhookService.receive(payload);

    return {
      received: true,
    };
  }
}
