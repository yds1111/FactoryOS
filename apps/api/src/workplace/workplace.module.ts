import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database.module';
import { WorkplaceService } from './workplace.service';
import { WorkplaceController } from './workplace.controller';
@Module({ imports: [DatabaseModule], providers: [WorkplaceService], controllers: [WorkplaceController], exports:[WorkplaceService] })
export class WorkplaceModule {}
