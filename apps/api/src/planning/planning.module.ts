import {Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {AuthRequest,SessionOnly} from '../iam/policy';
import {DatabaseModule} from '../database.module';
import {BusinessModule} from '../business/business.module';
import {ProcurementModule} from '../procurement/procurement.module';
import {PlanningService} from './planning.service';
@Controller('planning') @SessionOnly()
export class PlanningController{
 constructor(private readonly s:PlanningService){}
 @Get('options') options(@Req()r:AuthRequest){return this.s.options(r);}
 @Get('versions') list(@Req()r:AuthRequest,@Query()q:unknown){return this.s.list(r,q);}
 @Get('versions/:id') get(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.get(r,id);}
 @Post('rules') rule(@Req()r:AuthRequest,@Body()b:unknown){return this.s.rule(r,b);}
 @Post('versions') save(@Req()r:AuthRequest,@Body()b:unknown){return this.s.save(r,b);}
 @Post('versions/:id/actions/:action') action(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')action:string,@Body()b:unknown){return this.s.action(r,id,action,b);}
 @Post('versions/:id/run') run(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.run(r,id,b);}
 @Get('runs/:id') detail(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string){return this.s.detail(r,id);}
 @Post('runs/:id/replay') replay(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Body()b:unknown){return this.s.replay(r,id,b);}
 @Post('suggestions/:id/:action') planned(@Req()r:AuthRequest,@Param('id',ParseUUIDPipe)id:string,@Param('action')action:string,@Body()b:unknown){return this.s.plannedAction(r,id,action,b);}
}
@Module({imports:[DatabaseModule,BusinessModule,ProcurementModule],controllers:[PlanningController],providers:[PlanningService]})export class PlanningModule{}
