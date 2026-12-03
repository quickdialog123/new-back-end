import { Module } from '@nestjs/common';
import { AuthModule } from '@quickdialog/auth/auth.module.js';
import { LoggingModule } from '@quickdialog/common/logging/logging.module.js';
import { RealtimeGateway } from './realtime.gateway.js';

@Module({
  imports: [AuthModule, LoggingModule],
  providers: [RealtimeGateway],
  exports: [RealtimeGateway],
})
export class RealtimeModule {}
