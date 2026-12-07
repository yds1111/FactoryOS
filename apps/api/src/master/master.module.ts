import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database.module';
import { MasterService } from './master.service';
import { MasterController } from './master.controller';
@Module({ imports: [DatabaseModule], providers: [MasterService], controllers: [MasterController], exports: [MasterService] })
export class MasterModule {}
