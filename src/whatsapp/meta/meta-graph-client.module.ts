import { Module } from '@nestjs/common';
import { HttpClientModule } from '@nestjs/http-client';

import { MetaGraphClient } from './meta-graph.client.js';
import { metaGraphErrorInterceptor } from './meta-error-interceptor.js';

@Module({
  imports: [
    HttpClientModule.register({
      baseUrl: 'https://graph.facebook.com',
      timeout: '21s',
      interceptors: [metaGraphErrorInterceptor],
    }),
  ],
  providers: [MetaGraphClient],
  exports: [MetaGraphClient],
})
export class MetaGraphClientModule {}
