import{qualityGate}from'../quality/domain';
import {ConflictException,ForbiddenException,Injectable,NotFoundException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import {createHash,randomUUID} from 'node:crypto';
import {AuthRequest,Principal,scopeFor} from '../iam/policy';
import {InventoryService} from '../inventory/inventory.service';
import * as v from './validation';
type Tx=Prisma.TransactionClient;
type Kind='receipts'|'inspections'|'returns'|'specs'|'tolerances';
type Scoped={id:string;departmentId:string;createdById:string};
const D=Prisma.Decimal;
const lotView={owner:{include:{customer:{select:{id:true,code:true,name:true}}}},productVersion:{select:{id:true,name:true,version:true,unit:true}},balances:{include:{location:{select:{code:true,name:true,warehouseId:true}}}}} as const;
const lineView={lot:{include:lotView},location:{select:{id:true,code:true,name:true}},spec:{select:{id:true,code:true,version:true}},purchaseArrival:{select:{id:true,receipt:{select:{deliveryReference:true,orderVersion:{select:{version:true,order:{select:{id:true,code:true}},supplier:{select:{id:true,code:true,name:true}}}}}},orderLine:{select:{id:true,position:true}}}}} as const;
@Injectable()
export class IncomingService{
 constructor(private readonly core:InventoryService){}
 private scope(a:Principal,p:string){const s=scopeFor(a,p);if(!s)throw new ForbiddenException('缺少来料业务权限');return s==='ALL'?{}:s==='DEPARTMENT'?{departmentId:a.employee.departmentId}:{createdById:a.id};}
 private allowed(a:Principal,p:string,r:Scoped){const s=scopeFor(a,p);if(!s||(s==='DEPARTMENT'&&r.departmentId!==a.employee.departmentId)||(s==='SELF'&&r.createdById!==a.id))throw new NotFoundException('记录不存在或不在授权范围');}
 private lineView(a:Principal){return {...lineView,lot:{include:{...lotView,balances:{where:{location:{warehouse:this.scope(a,'incoming.read')}},include:{location:{select:{code:true,name:true,warehouseId:true}}}}}}};}
 private async record(tx:Tx,a:Principal,k:Kind,id:string,p:string){const where={id,AND:[this.scope(a,p),this.scope(a,'incoming.read')]};
  const r=k==='receipts'?await tx.receipt.findFirst({where,include:{incoming_ReceiptLine_receipt:{include:this.lineView(a)},inventory:{include:{lines:true}},customer:{select:{id:true,code:true,name:true}},incoming_IncomingEvent_receipt:true}}):k==='inspections'?await tx.inspection.findFirst({where,include:{spec:true,receiptLine:{include:this.lineView(a)},incoming_InspectionResult_inspection:true,incoming_QualityDisposition_inspection:{include:{inventory:{include:{lines:true}}}},incoming_IncomingEvent_inspection:true}}):k==='returns'?await tx.purchaseReturn.findFirst({where,include:{receiptLine:{include:this.lineView(a)},inventory:{include:{lines:true}},incoming_IncomingEvent_return:true}}):k==='specs'?await tx.inspectionSpec.findFirst({where,include:{productVersion:{select:{id:true,name:true,version:true}}}}):await tx.receiptTolerance.findFirst({where,include:{orderLine:{select:{id:true,position:true,quantity:true,version:{select:{order:{select:{code:true}}}}}}}});
  if(!r)throw new NotFoundException('记录不存在或无权访问');return r;
 }
 private async command(req:AuthRequest,p:string,operation:string,input:{requestKey:string},fn:(tx:Tx,a:Principal)=>Promise<Scoped&{status?:string;revision?:number}>){return this.core.run(req,p,async(tx,a)=>{
  const fingerprint=createHash('sha256').update(JSON.stringify({operation,input})).digest('hex'),previous=await tx.incomingMutation.findUnique({where:{actorId_requestKey:{actorId:a.id,requestKey:input.requestKey}}});
  if(previous){if(previous.fingerprint!==fingerprint)throw new ConflictException('请求键已用于不同内容');const result=previous.result as Scoped;this.allowed(a,p,result);this.allowed(a,'incoming.read',result);return previous.result;}
  const result=await fn(tx,a);this.allowed(a,p,result);this.allowed(a,'incoming.read',result);
  await tx.auditLog.create({data:{actorId:a.id,action:`incoming.${operation}`,targetId:result.id,outcome:'SUCCESS',details:{revision:result.revision??1,status:result.status??'RECORDED'}}});
  const json=JSON.parse(JSON.stringify({id:result.id,departmentId:result.departmentId,createdById:result.createdById,status:result.status,revision:result.revision})) as Prisma.InputJsonObject;
  await tx.incomingMutation.create({data:{actorId:a.id,requestKey:input.requestKey,fingerprint,result:json}});return json;
 });}
 private async event(tx:Tx,a:Principal,kind:'receipt'|'inspection'|'return',id:string,action:string,note:string){await tx.incomingEvent.create({data:{eventKey:`incoming.${kind}.${action}:${id}`,eventType:`incoming.${kind}.${action}`,[`${kind}Id`]:id,actorId:a.id,note}});}
 private async independent(tx:Tx,a:Principal,kind:'receipt'|'return',id:string,creator:string){if(creator===a.id||await tx.incomingEvent.findFirst({where:{[`${kind}Id`]:id,eventType:`incoming.${kind}.submit`,actorId:a.id},select:{id:true}}))throw new ForbiddenException('制单人和提交人不能审核本人收退货');}
 private precision(q:string,scale:number){if(new D(q).decimalPlaces()>scale)throw new ConflictException('数量小数位超出产品批次精度');}
 private async period(tx:Tx,id:string,date:string){const p=await tx.inventoryPeriod.findUnique({where:{id}});if(!p||p.closed||new Date(date)<p.startsOn||new Date(date)>p.endsOn)throw new ConflictException('业务日期不在开放库存期间');return p;}
 private async stockDocument(tx:Tx,a:Principal,data:{kind:string;fact:string;departmentId:string;date:Date;periodId:string;creator:string;approver:string;reason:string;lines:{fromBalanceId?:string;toBalanceId?:string;quantity:Prisma.Decimal;unitCode:string}[]}){
  const doc=await tx.inventoryDocument.create({data:{code:`IN-${randomUUID()}`,kind:data.kind,sourceFactKey:`incoming:${data.fact}`,departmentId:data.departmentId,businessDate:data.date,periodId:data.periodId,createdById:data.creator,reason:data.reason,lines:{create:data.lines.map((l,n)=>({...l,lineNo:n+1,transactionQuantity:l.quantity,conversionVersion:'BASE-1',factorNumerator:1,factorDenominator:1}))}}});
  await tx.inventorySubmission.create({data:{documentId:doc.id,revision:1,submittedById:data.creator,snapshot:{factKey:data.fact}}});
  await tx.inventoryDocument.update({where:{id:doc.id},data:{status:'APPROVED',approvedById:data.approver,approvedRevision:1}});void a;return doc;
 }
 private async balance(tx:Tx,lotId:string,locationId:string,quality:string){return tx.stockBalance.upsert({where:{lotId_locationId_quality:{lotId,locationId,quality}},create:{lotId,locationId,quality},update:{}});}
 list(req:AuthRequest,k:Kind,raw:unknown){const q=v.page.parse(raw);return this.core.run(req,'incoming.read',async(tx,a)=>{
  const where={...this.scope(a,'incoming.read'),...(q.status?{status:q.status}:{}),...(q.q?{code:{contains:q.q,mode:'insensitive' as const}}:{})};
  // Tolerance uses an ID rather than a business code; search uses its order relation.
  const toleranceWhere={...this.scope(a,'incoming.read'),...(q.status?{status:q.status}:{}),...(q.q?{orderLine:{version:{order:{code:{contains:q.q,mode:'insensitive' as const}}}}}:{})};
  const paging={take:q.pageSize,skip:(q.page-1)*q.pageSize,orderBy:{createdAt:'desc' as const}};
  const rows=k==='receipts'?await tx.receipt.findMany({where,...paging}):k==='inspections'?await tx.inspection.findMany({where,...paging}):k==='returns'?await tx.purchaseReturn.findMany({where,...paging}):k==='specs'?await tx.inspectionSpec.findMany({where,...paging}):await tx.receiptTolerance.findMany({where:toleranceWhere,...paging});
  const total=k==='receipts'?await tx.receipt.count({where}):k==='inspections'?await tx.inspection.count({where}):k==='returns'?await tx.purchaseReturn.count({where}):k==='specs'?await tx.inspectionSpec.count({where}):await tx.receiptTolerance.count({where:toleranceWhere});return{items:rows,total};
 });}
 get(req:AuthRequest,k:Kind,id:string){return this.core.run(req,'incoming.read',(tx,a)=>this.record(tx,a,k,id,'incoming.read'));}
 options(req:AuthRequest){return this.core.run(req,'incoming.read',async(tx,a)=>{
  const where=this.scope(a,'incoming.read'),dept=a.employee.departmentId;
  const arrivals=scopeFor(a,'incoming.write')?await tx.purchaseReceiptLine.findMany({where:{incoming_ReceiptLine_purchaseArrival:null,receipt:{orderVersion:{order:{AND:[this.scope(a,'incoming.write'),where]}}}},select:{id:true,quantity:true,orderLine:{select:{productVersionId:true,unitSnapshot:true,quantityScale:true,position:true,version:{select:{order:{select:{code:true}}}}}},receipt:{select:{deliveryReference:true,receivedOn:true}}},take:200}):[];
  return {departmentId:dept,arrivals,
   products:scopeFor(a,'product.read')?await tx.productVersion.findMany({where:{product:this.scope(a,'product.read')},select:{id:true,name:true,version:true,unit:true},take:200}):[],
   customers:scopeFor(a,'customer.read')?await tx.customer.findMany({where:{active:true,...this.scope(a,'customer.read')},select:{id:true,code:true,name:true},take:200}):[],
   locations:await tx.location.findMany({where:{active:true,warehouse:{active:true,AND:[where,...(scopeFor(a,'incoming.write')?[this.scope(a,'incoming.write')]:[])]}},select:{id:true,code:true,name:true,warehouse:{select:{code:true,name:true,departmentId:true}}},take:200}),
   periods:await tx.inventoryPeriod.findMany({where:{closed:false},select:{id:true,code:true,startsOn:true,endsOn:true},take:100}),
   specs:await tx.inspectionSpec.findMany({where:{...where,status:'APPROVED'},select:{id:true,code:true,version:true,productVersionId:true,effectiveOn:true},take:200}),
   lines:await tx.receiptLine.findMany({where:{receipt:{...where,status:'POSTED'}},include:{...this.lineView(a),receipt:{select:{code:true,businessDate:true}},incoming_Inspection_receiptLine:{select:{id:true,status:true}}},take:200}),
   orderLines:scopeFor(a,'incoming.tolerance.request')||scopeFor(a,'incoming.tolerance.approve')?await tx.purchaseOrderLine.findMany({where:{version:{status:{in:['ISSUED','PARTIALLY_RECEIVED']},order:where}},select:{id:true,position:true,quantity:true,version:{select:{order:{select:{code:true}}}},incoming_ReceiptTolerance_orderLine:{where:{status:'APPROVED'},select:{maximumQuantity:true}}},take:200}):[],
  };
 });}
 createSpec(req:AuthRequest,raw:unknown){const i=v.spec.parse(raw);return this.command(req,'incoming.spec.write','spec.create',i,async(tx,a)=>{
  if(!scopeFor(a,'product.read')||!await tx.productVersion.findFirst({where:{id:i.productVersionId,product:this.scope(a,'product.read')}}))throw new NotFoundException('产品版本不可用或无权访问');
  if(new Set(i.checks.map(x=>x.code)).size!==i.checks.length)throw new ConflictException('检验项编号重复');
  const prior=await tx.inspectionSpec.findFirst({where:{code:i.code},orderBy:{version:'desc'}});if(i.version!==(prior?prior.version+1:1))throw new ConflictException('规范须按版本顺序新增，不能覆盖历史');if(prior){this.allowed(a,'incoming.spec.write',prior);if(prior.productVersionId!==i.productVersionId)throw new ConflictException('同编号规范不能更换产品版本');}
  return tx.inspectionSpec.create({data:{code:i.code,version:i.version,productVersionId:i.productVersionId,effectiveOn:new Date(i.effectiveOn),checks:i.checks,departmentId:a.employee.departmentId,createdById:a.id}});
 });}
 approveSpec(req:AuthRequest,id:string,raw:unknown){const i=v.action.parse(raw);return this.command(req,'incoming.spec.approve',`spec.approve:${id}`,i,async(tx,a)=>{
  const s=await tx.inspectionSpec.findUnique({where:{id}});if(!s)throw new NotFoundException();this.allowed(a,'incoming.spec.approve',s);if(s.status!=='DRAFT'||s.revision!==i.revision)throw new ConflictException('规范已审核或版本已变化');if(s.createdById===a.id)throw new ForbiddenException('规范编制人不能自审');return tx.inspectionSpec.update({where:{id},data:{status:'APPROVED',approvedById:a.id,revision:{increment:1}}});
 });}
 createReceipt(req:AuthRequest,raw:unknown){const i=v.receipt.parse(raw);return this.command(req,'incoming.write','receipt.create',i,async(tx,a)=>{
  await this.period(tx,i.periodId,i.businessDate);if((i.kind==='CUSTOMER')!==!!i.customerId||i.lines.some(l=>(i.kind==='PURCHASE')!==!!l.purchaseArrivalId))throw new ConflictException('采购行必须关联到货事实；客户来料必须明确客户且不关联采购');
  if(i.customerId&&(!scopeFor(a,'customer.read')||!await tx.customer.findFirst({where:{id:i.customerId,active:true,...this.scope(a,'customer.read')}})))throw new NotFoundException('客户不存在或无权访问');
  const owner=i.customerId?await tx.stockOwner.upsert({where:{customerId:i.customerId},create:{kind:'CUSTOMER',customerId:i.customerId},update:{}}):await tx.stockOwner.findFirst({where:{kind:'COMPANY'}})??await tx.stockOwner.create({data:{kind:'COMPANY'}});
  let dept:string|undefined;const lines:Prisma.ReceiptLineUncheckedCreateWithoutReceiptInput[]=[];
  for(const l of i.lines){const location=await tx.location.findUnique({where:{id:l.locationId},include:{warehouse:true}});if(!location?.active||!location.warehouse.active||location.warehouse.kind==='TRANSIT')throw new ConflictException('收货须使用有效且非在途的库位');this.allowed(a,'incoming.write',location.warehouse);this.allowed(a,'incoming.read',location.warehouse);if(dept&&dept!==location.warehouse.departmentId)throw new ConflictException('同收货单不能跨部门');dept=location.warehouse.departmentId;
   const spec=await tx.inspectionSpec.findUnique({where:{id:l.specId}});if(!spec||spec.status!=='APPROVED'||spec.productVersionId!==l.productVersionId||spec.departmentId!==dept||spec.effectiveOn>new Date(i.businessDate))throw new ConflictException('须选择同产品版本、同部门且已生效的批准检验规范');
   const pv=await tx.productVersion.findUnique({where:{id:l.productVersionId}});if(!pv)throw new NotFoundException('产品版本不存在');
   if(l.purchaseArrivalId){const arrival=await tx.purchaseReceiptLine.findUnique({where:{id:l.purchaseArrivalId},include:{orderLine:{include:{version:{include:{order:true}}}},receipt:true,incoming_ReceiptLine_purchaseArrival:true}});if(!arrival||arrival.incoming_ReceiptLine_purchaseArrival)throw new ConflictException('到货行不存在或已登记收货');this.allowed(a,'incoming.write',arrival.orderLine.version.order);if(arrival.orderLine.version.order.departmentId!==dept||arrival.orderLine.productVersionId!==pv.id||!arrival.quantity.eq(l.quantity)||l.quantityScale!==arrival.orderLine.quantityScale||pv.unit!==arrival.orderLine.unitSnapshot||arrival.receipt.receivedOn>new Date(i.businessDate))throw new ConflictException('到货数量、产品、单位、精度、部门或日期不匹配');
   }else if(!scopeFor(a,'product.read')||!await tx.productVersion.findFirst({where:{id:pv.id,product:this.scope(a,'product.read')}}))throw new NotFoundException('产品版本无权访问');
   this.precision(l.quantity,l.quantityScale);const lot=await tx.lot.create({data:{code:`LOT-${randomUUID()}`,productVersionId:pv.id,ownerId:owner.id,baseUnitCode:pv.unit,quantityScale:l.quantityScale,externalLotCode:l.externalLotCode}});lines.push({purchaseArrivalId:l.purchaseArrivalId,lotId:lot.id,locationId:location.id,specId:spec.id,quantity:l.quantity});
  }
  return tx.receipt.create({data:{code:`RCV-${randomUUID()}`,kind:i.kind,customerId:i.customerId,departmentId:dept!,externalReference:i.externalReference,businessDate:new Date(i.businessDate),periodId:i.periodId,createdById:a.id,note:i.note,incoming_ReceiptLine_receipt:{create:lines}}});
 });}
 receiptAction(req:AuthRequest,id:string,action:string,raw:unknown){const i=v.action.parse(raw),p=action==='approve'?'incoming.approve':action==='post'?'incoming.post':'incoming.write';if(!['submit','approve','post','cancel'].includes(action))throw new ConflictException('不支持此操作');return this.command(req,p,`receipt.${action}:${id}`,i,async(tx,a)=>{
  const r=await tx.receipt.findUnique({where:{id},include:{incoming_ReceiptLine_receipt:{include:{lot:true,location:{include:{warehouse:true}}}}}});if(!r)throw new NotFoundException();this.allowed(a,p,r);if(r.revision!==i.revision)throw new ConflictException('收货单版本已变化');
  if(action==='post'&&r.status==='POSTED')return r;
  if(action==='submit'){if(r.status!=='DRAFT')throw new ConflictException('仅草稿可提交');await tx.receipt.update({where:{id},data:{status:'SUBMITTED',revision:{increment:1}}});}
  else if(action==='approve'){
   if(r.status!=='SUBMITTED')throw new ConflictException('收货尚未提交');await this.independent(tx,a,'receipt',id,r.createdById);
   for(const l of r.incoming_ReceiptLine_receipt)this.allowed(a,p,l.location.warehouse);
   const lines=[];for(const l of r.incoming_ReceiptLine_receipt){const b=await this.balance(tx,l.lotId,l.locationId,'PENDING');lines.push({toBalanceId:b.id,quantity:l.quantity,unitCode:l.lot.baseUnitCode});}
   const doc=await this.stockDocument(tx,a,{kind:'RECEIPT',fact:`receipt:${id}`,departmentId:r.departmentId,date:r.businessDate,periodId:r.periodId,creator:r.createdById,approver:a.id,reason:r.note,lines});
   await tx.receipt.update({where:{id},data:{status:'APPROVED',approvedById:a.id,inventoryId:doc.id,revision:{increment:1}}});
  }else if(action==='post'){
   if(r.status!=='APPROVED'||!r.inventoryId)throw new ConflictException('收货尚未审核');await this.core.postInside(tx,a,r.inventoryId,1);await tx.receipt.update({where:{id},data:{status:'POSTED',revision:{increment:1}}});
  }else{if(r.status!=='DRAFT')throw new ConflictException('只能取消未提交草稿；已审核事实须经退货');await tx.receipt.update({where:{id},data:{status:'CANCELLED',revision:{increment:1}}});}
  await this.event(tx,a,'receipt',id,action,i.note);return tx.receipt.findUniqueOrThrow({where:{id}});
 });}
 inspect(req:AuthRequest,raw:unknown){const i=v.inspection.parse(raw);return this.command(req,'incoming.inspect','inspection.create',i,async(tx,a)=>{
  const l=await tx.receiptLine.findUnique({where:{id:i.receiptLineId},include:{receipt:true,spec:true,lot:true}});if(!l)throw new NotFoundException();this.allowed(a,'incoming.inspect',l.receipt);if(l.receipt.status!=='POSTED')throw new ConflictException('收货未过账，不得检验');this.precision(i.acceptedQuantity,l.lot.quantityScale);this.precision(i.rejectedQuantity,l.lot.quantityScale);
  const checks=l.spec.checks as {code:string}[];if(i.results.length!==checks.length||new Set(i.results.map(x=>x.checkCode)).size!==checks.length||i.results.some(x=>!checks.some(c=>c.code===x.checkCode)))throw new ConflictException('检验结果必须覆盖规范全部项目');
  if(!new D(i.acceptedQuantity).plus(i.rejectedQuantity).eq(l.quantity)||i.results.some(x=>!x.passed)&&new D(i.rejectedQuantity).eq(0))throw new ConflictException('合格与不合格量之和须等于实收，失败项目不能全数放行');
  return tx.inspection.create({data:{code:`QC-${randomUUID()}`,receiptLineId:l.id,specId:l.specId,departmentId:l.receipt.departmentId,createdById:a.id,acceptedQuantity:i.acceptedQuantity,rejectedQuantity:i.rejectedQuantity,note:i.note,incoming_InspectionResult_inspection:{create:i.results}}});
 });}
 disposition(req:AuthRequest,id:string,raw:unknown){const i=v.disposition.parse(raw);return this.command(req,'incoming.quality.approve',`inspection.approve:${id}`,i,async(tx,a)=>{
  const qc=await tx.inspection.findUnique({where:{id},include:{receiptLine:{include:{receipt:true,lot:true,purchaseArrival:{include:{orderLine:{include:{version:true}}}}}}}});if(!qc)throw new NotFoundException();this.allowed(a,'incoming.quality.approve',qc);if(qc.status!=='SUBMITTED'||qc.revision!==i.revision)throw new ConflictException('检验已处理或版本变化');if(qc.createdById===a.id)throw new ForbiddenException('检验人员不能复核本人结果');
  await this.period(tx,i.periodId,i.businessDate);const l=qc.receiptLine;if(new Date(i.businessDate)<l.receipt.businessDate)throw new ConflictException('检验处置日期不能早于收货');const pending=await this.balance(tx,l.lotId,l.locationId,'PENDING');if(pending.onHand.lt(l.quantity))throw new ConflictException('待检库存不完整，须先核查移库或冻结');
  await qualityGate(tx,'INCOMING',qc.id,l.lot.productVersionId,qc.createdAt,undefined,l.receipt.businessDate);const lines=[];for(const [quality,q]of [['RELEASED',qc.acceptedQuantity],['REJECTED',qc.rejectedQuantity]] as const)if(q.gt(0)){const to=await this.balance(tx,l.lotId,l.locationId,quality);lines.push({fromBalanceId:pending.id,toBalanceId:to.id,quantity:q,unitCode:l.lot.baseUnitCode});}
  const doc=await this.stockDocument(tx,a,{kind:'QUALITY',fact:`inspection:${id}`,departmentId:qc.departmentId,date:new Date(i.businessDate),periodId:i.periodId,creator:qc.createdById,approver:a.id,reason:i.note,lines});
  await tx.qualityDisposition.create({data:{inspectionId:id,approvedById:a.id,inventoryId:doc.id,businessDate:new Date(i.businessDate),note:i.note}});await this.core.postInside(tx,a,doc.id,1);await tx.inspection.update({where:{id},data:{status:'POSTED',revision:{increment:1}}});
  if(l.purchaseArrival&&qc.acceptedQuantity.gt(0)){const o=l.purchaseArrival.orderLine,ov=o.version;await tx.payableSource.create({data:{receiptLineId:l.id,factKey:`accepted:${id}`,supplierId:ov.supplierId,orderLineId:o.id,kind:'ACCEPTED',quantity:qc.acceptedQuantity,unitPrice:o.unitPrice,taxRate:o.taxRate,taxMode:o.taxMode,currency:ov.currency,currencyScale:ov.currencyScale}});}
  await this.event(tx,a,'inspection',id,'approve',i.note);return tx.inspection.findUniqueOrThrow({where:{id}});
 });}
 createReturn(req:AuthRequest,raw:unknown){const i=v.returns.parse(raw);return this.command(req,'incoming.write','return.create',i,async(tx,a)=>{
  await this.period(tx,i.periodId,i.businessDate);const l=await tx.receiptLine.findUnique({where:{id:i.receiptLineId},include:{receipt:true}});if(!l)throw new NotFoundException();this.allowed(a,'incoming.write',l.receipt);if(l.receipt.status!=='POSTED'||new Date(i.businessDate)<l.receipt.businessDate)throw new ConflictException('仅可退回已收货库存，日期不能早于收货');
  const b=await tx.stockBalance.findUnique({where:{id:i.balanceId},include:{location:{include:{warehouse:true}},lot:true}});if(!b||b.lotId!==l.lotId||!['REJECTED','BLOCKED'].includes(b.quality))throw new ConflictException('退货须选择该收货批次的拒收/冻结库存；已放行物料须先冻结');this.allowed(a,'incoming.write',b.location.warehouse);if(b.location.warehouse.departmentId!==l.receipt.departmentId)throw new ConflictException('退货与原收货部门不同');this.precision(i.quantity,b.lot.quantityScale);if(b.onHand.minus(b.reserved).lt(i.quantity))throw new ConflictException('可退库存不足');
  return tx.purchaseReturn.create({data:{code:`RTN-${randomUUID()}`,receiptLineId:l.id,balanceId:b.id,departmentId:l.receipt.departmentId,quantity:i.quantity,businessDate:new Date(i.businessDate),periodId:i.periodId,createdById:a.id,reason:i.reason}});
 });}
 returnAction(req:AuthRequest,id:string,action:string,raw:unknown){const i=v.action.parse(raw),p=action==='approve'?'incoming.approve':action==='post'?'incoming.post':'incoming.write';if(!['submit','approve','post','cancel'].includes(action))throw new ConflictException('不支持此退货操作');return this.command(req,p,`return.${action}:${id}`,i,async(tx,a)=>{
  const r=await tx.purchaseReturn.findUnique({where:{id},include:{balance:{include:{lot:true,location:{include:{warehouse:true}}}},receiptLine:{include:{purchaseArrival:{include:{orderLine:{include:{version:true}}}},incoming_Inspection_receiptLine:true}}}});if(!r)throw new NotFoundException();this.allowed(a,p,r);this.allowed(a,p,r.balance.location.warehouse);if(r.revision!==i.revision)throw new ConflictException('退货版本已变化');
  if(action==='post'&&r.status==='POSTED')return r;
  if(action==='submit'){if(r.status!=='DRAFT')throw new ConflictException('仅草稿可提交');await tx.purchaseReturn.update({where:{id},data:{status:'SUBMITTED',revision:{increment:1}}});}
  else if(action==='approve'){if(r.status!=='SUBMITTED')throw new ConflictException('退货尚未提交');await this.independent(tx,a,'return',id,r.createdById);const doc=await this.stockDocument(tx,a,{kind:'RETURN',fact:`return:${id}`,departmentId:r.departmentId,date:r.businessDate,periodId:r.periodId,creator:r.createdById,approver:a.id,reason:r.reason,lines:[{fromBalanceId:r.balanceId,quantity:r.quantity,unitCode:r.balance.lot.baseUnitCode}]});await tx.purchaseReturn.update({where:{id},data:{status:'APPROVED',approvedById:a.id,inventoryId:doc.id,revision:{increment:1}}});}
  else if(action==='post'){if(r.status!=='APPROVED'||!r.inventoryId)throw new ConflictException('退货尚未审核');if(!['REJECTED','BLOCKED'].includes(r.balance.quality))throw new ConflictException('退货质量桶已变化');await this.core.postInside(tx,a,r.inventoryId,1);await tx.purchaseReturn.update({where:{id},data:{status:'POSTED',revision:{increment:1}}});
   // A return is a reconciliation source, not an automatic credit memo. R5 must match
   // it to an accepted source/invoice and distinguish rejection before acceptance.
   if(r.receiptLine.purchaseArrival){const o=r.receiptLine.purchaseArrival.orderLine,ov=o.version;await tx.payableSource.create({data:{receiptLineId:r.receiptLineId,returnId:id,factKey:`return:${id}`,supplierId:ov.supplierId,orderLineId:o.id,kind:'RETURN_REVIEW',quantity:r.quantity,unitPrice:o.unitPrice,taxRate:o.taxRate,taxMode:o.taxMode,currency:ov.currency,currencyScale:ov.currencyScale}});}
  }else{if(r.status!=='DRAFT')throw new ConflictException('只能取消未提交草稿');await tx.purchaseReturn.update({where:{id},data:{status:'CANCELLED',revision:{increment:1}}});}
  await this.event(tx,a,'return',id,action,i.note);return tx.purchaseReturn.findUniqueOrThrow({where:{id}});
 });}
 requestTolerance(req:AuthRequest,raw:unknown){const i=v.tolerance.parse(raw);return this.command(req,'incoming.tolerance.request','tolerance.create',i,async(tx,a)=>{
  const l=await tx.purchaseOrderLine.findUnique({where:{id:i.orderLineId},include:{version:{include:{order:true}},incoming_ReceiptTolerance_orderLine:true}});if(!l)throw new NotFoundException();this.allowed(a,'incoming.tolerance.request',l.version.order);if(!['ISSUED','PARTIALLY_RECEIVED'].includes(l.version.status))throw new ConflictException('仅未完成的已下单版本可申请容差');this.precision(i.maximumQuantity,l.quantityScale);if(new D(i.maximumQuantity).lte(l.quantity)||l.incoming_ReceiptTolerance_orderLine.some(x=>x.status==='APPROVED'&&x.maximumQuantity.gte(i.maximumQuantity)))throw new ConflictException('申请的累计上限必须大于当前批准上限');
  return tx.receiptTolerance.create({data:{orderLineId:l.id,maximumQuantity:i.maximumQuantity,departmentId:l.version.order.departmentId,createdById:a.id,reason:i.reason}});
 });}
 approveTolerance(req:AuthRequest,id:string,raw:unknown){const i=v.action.parse(raw);return this.command(req,'incoming.tolerance.approve',`tolerance.approve:${id}`,i,async(tx,a)=>{
  const r=await tx.receiptTolerance.findUnique({where:{id},include:{orderLine:{include:{version:true}}}});if(!r)throw new NotFoundException();this.allowed(a,'incoming.tolerance.approve',r);if(r.createdById===a.id)throw new ForbiddenException('超收申请人不能自审');if(r.status!=='SUBMITTED'||r.revision!==i.revision||!['ISSUED','PARTIALLY_RECEIVED'].includes(r.orderLine.version.status))throw new ConflictException('超收申请或采购状态已变化');return tx.receiptTolerance.update({where:{id},data:{status:'APPROVED',approvedById:a.id,revision:{increment:1}}});
 });}
}
