import {Body,Controller,Get,Module,Param,ParseUUIDPipe,Post,Query,Req} from '@nestjs/common';
import {z} from 'zod';
import {AuthRequest,Require,SessionOnly} from '../iam/policy';
import {InventoryModule} from '../inventory/inventory.module';
import {IncomingService} from './incoming.service';
const kind=z.enum(['receipts','inspections','returns','specs','tolerances']);
@Controller('incoming') @SessionOnly()
export class IncomingController{
 constructor(private readonly incoming:IncomingService){}
 @Get('options') @Require('incoming.read') options(@Req() r:AuthRequest){return this.incoming.options(r);}
 @Post('receipts') @Require('incoming.write') receipt(@Req() r:AuthRequest,@Body() b:unknown){return this.incoming.createReceipt(r,b);}
 @Post('receipts/:id/:action') receiptAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.incoming.receiptAction(r,id,a,b);}
 @Post('specs') @Require('incoming.spec.write') spec(@Req() r:AuthRequest,@Body() b:unknown){return this.incoming.createSpec(r,b);}
 @Post('specs/:id/approve') @Require('incoming.spec.approve') specApprove(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.incoming.approveSpec(r,id,b);}
 @Post('inspections') @Require('incoming.inspect') inspect(@Req() r:AuthRequest,@Body() b:unknown){return this.incoming.inspect(r,b);}
 @Post('inspections/:id/approve') @Require('incoming.quality.approve') disposition(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.incoming.disposition(r,id,b);}
 @Post('returns') @Require('incoming.write') returns(@Req() r:AuthRequest,@Body() b:unknown){return this.incoming.createReturn(r,b);}
 @Post('returns/:id/:action') returnAction(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Param('action') a:string,@Body() b:unknown){return this.incoming.returnAction(r,id,a,b);}
 @Post('tolerances') @Require('incoming.tolerance.request') tolerance(@Req() r:AuthRequest,@Body() b:unknown){return this.incoming.requestTolerance(r,b);}
 @Post('tolerances/:id/approve') @Require('incoming.tolerance.approve') toleranceApprove(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string,@Body() b:unknown){return this.incoming.approveTolerance(r,id,b);}
 @Get(':kind') @Require('incoming.read') list(@Req() r:AuthRequest,@Param('kind') k:string,@Query() q:unknown){return this.incoming.list(r,kind.parse(k),q);}
 @Get(':kind/:id') @Require('incoming.read') get(@Req() r:AuthRequest,@Param('kind') k:string,@Param('id',ParseUUIDPipe) id:string){return this.incoming.get(r,kind.parse(k),id);}
}
@Module({imports:[InventoryModule],controllers:[IncomingController],providers:[IncomingService]})
export class IncomingModule{}
