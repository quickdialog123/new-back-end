import { Module } from '@nestjs/common';

import { HotelsController } from './hotels.controller.js';
import { HotelsService } from './hotels.service.js';
import { RealtimeModule } from '@quickdialog/realtime/realtime.module.js';

@Module({
  imports: [RealtimeModule],
  controllers: [HotelsController],
  providers: [HotelsService],
})
export class HotelModule {}
