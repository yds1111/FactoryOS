import { Body, Controller, Get, Module, Param, ParseUUIDPipe, Post, Query, Req } from '@nestjs/common';
import { AuthRequest, Require, SessionOnly } from '../iam/policy';
import { BusinessModule } from '../business/business.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MasterModule } from '../master/master.module';
import { PersonnelModule } from '../personnel/personnel.module';
import { PlmModule } from '../plm/plm.module';
import { ProcurementModule } from '../procurement/procurement.module';
import { QualityModule } from '../quality/quality.module';
import { WorkplaceModule } from '../workplace/workplace.module';
import { OaFilesService } from './files.service';
import { OaService } from './oa.service';
import { oaPermissions as p } from './permissions';

@Controller('oa')
@SessionOnly()
class OaController{
  constructor(private readonly service:OaService,private readonly index:OaFilesService){}

  @Get('files') @Require(p.read)
  files(@Req() req:AuthRequest,@Query() query:unknown){return this.index.files(req,query);}

  @Get('sources') @Require(p.read)
  sources(@Req() req:AuthRequest,@Query() query:unknown){return this.service.sources(req,query);}

  @Get('owners') @Require(p.manage)
  owners(@Req() req:AuthRequest,@Query() query:unknown){return this.service.owners(req,query);}

  @Get('follow-ups') @Require(p.read)
  list(@Req() req:AuthRequest,@Query() query:unknown){return this.service.list(req,query);}

  @Get('follow-ups/:id') @Require(p.read)
  detail(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.detail(req,id);}

  @Get('follow-ups/:id/reviewers') @Require(p.read)
  reviewers(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string){return this.service.users(req,id);}

  @Post('follow-ups') @Require(p.manage)
  follow(@Req() req:AuthRequest,@Body() body:unknown){return this.service.follow(req,body);}

  @Post('follow-ups/:id/submit') @Require(p.manage)
  submit(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.submit(req,id,body);}

  @Post('approvals/:id/decide') @Require(p.review)
  decide(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.decide(req,id,body);}

  @Post('approvals/:id/delegate') @Require(p.review)
  delegate(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.delegate(req,id,body);}

  @Post('delegations/:id/revoke') @Require(p.review)
  revoke(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.revoke(req,id,body);}

  @Post('approvals/:id/remind') @Require(p.manage)
  remind(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.remind(req,id,body);}

  @Get('inbox') @Require(p.read)
  inbox(@Req() req:AuthRequest){return this.service.inbox(req);}

  @Post('inbox/:id/read') @Require(p.read)
  acknowledge(@Req() req:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() body:unknown){return this.service.acknowledge(req,id,body);}
}

@Module({
  imports:[InventoryModule,BusinessModule,WorkplaceModule,MasterModule,PlmModule,DeliveryModule,QualityModule,PersonnelModule,ProcurementModule],
  controllers:[OaController],providers:[OaService,OaFilesService],
})
export class OaModule{}
