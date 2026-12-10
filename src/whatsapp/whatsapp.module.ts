import { Module } from '@nestjs/common';
import { EmbeddedSignupController } from './embedded-signup/embedded-signup.controller.js';
import { EmbeddedSignupService } from './embedded-signup/embedded-signup.service.js';
import { MetaGraphClientModule } from './meta/meta-graph-client.module.js';
import { WhatsappController } from './whatsapp.controller.js';
import { WhatsappService } from './whatsapp.service.js';
import { WebhookController } from './webhooks/webhook.controller.js';
import { WebhookService } from './webhooks/webhook.service.js';
import { WebhookSignatureGuard } from './webhooks/webhook-signature.guard.js';
import { CatalogController } from './catalog/catalog.controller.js';
import { CatalogService } from './catalog/catalog.service.js';
import { TemplatesController } from './templates/templates.controller.js';
import { TemplatesService } from './templates/templates.service.js';
import { ConversationsModule } from '@quickdialog/conversations/conversations.module.js';

@Module({
  imports: [MetaGraphClientModule, ConversationsModule],
  controllers: [
    WhatsappController,
    EmbeddedSignupController,
    WebhookController,
    CatalogController,
    TemplatesController,
  ],
  providers: [
    WhatsappService,
    EmbeddedSignupService,
    WebhookService,
    WebhookSignatureGuard,
    CatalogService,
    TemplatesService,
  ],
  exports: [MetaGraphClientModule],
})
export class WhatsappModule {}
