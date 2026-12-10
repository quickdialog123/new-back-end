import { describe, expect, it } from 'vitest';

import { ConversationsModule } from '@quickdialog/conversations/conversations.module.js';
import { MetaGraphClientModule } from '@quickdialog/whatsapp/meta/meta-graph-client.module.js';

describe('ConversationsModule', () => {
  it('imports the shared MetaGraphClientModule', () => {
    const imports = Reflect.getMetadata(
      'imports',
      ConversationsModule,
    ) as Function[];

    expect(imports).toContain(MetaGraphClientModule);
  });
});
