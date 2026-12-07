import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from './inventory.service';
import { date, mutationInput } from './workflow.validation';
import { notifyInventory } from './notices';
type Tx=Prisma.TransactionClient;
type Count={id:string;code:string;warehouseId:string;locationId:string|null;lotId:string|null;periodId:string;businessDate:Date;snapshotAt:Date;status:string;revision:number;createdById:string;approvedById:string|null;adjustmentId:string|null;reason:string};
type Entry={id:string;balanceId:string;recordedById:string|null;snapshotQuantity:string;countedQuantity:string|null;difference:string|null;note:string;lotCode:string;ownerKind:string;customer:string|null;unit:string;locationCode:string;quality:string;quantityScale:number};
const pageInput=z.object({page:z.coerce.number().int().min(1).default(1),pageSize:z.coerce.number().int().min(1).max(100).default(15),q:z.string().max(100).default(''),warehouseId:z.uuid().optional(),locationId:z.uuid().optional(),lotId:z.uuid().optional(),ownerId:z.uuid().optional()}).strict();
const quantity=z.string().regex(/^(0|[1-9]\d{0,13})(\.\d{1,6})?$/);
const keyInput=z.object({requestKey:z.uuid()});
@Injectable()
export class InventoryCountService {
 constructor(private readonly core:InventoryService){}
 private async count(tx:Tx,actor:Principal,id:string,p='inventory.read'){
  const [row]=await tx.$queryRaw<Count[]>`SELECT * FROM "InventoryCount" WHERE id=${id}`;
  if(!row||([p,'inventory.read'].some(permission=>scopeFor(actor,permission)==='SELF')&&row.createdById!==actor.id))throw new NotFoundException('盘点不存在或无权访问');
  await this.core.warehouse(tx,actor,row.warehouseId,p);await this.core.warehouse(tx,actor,row.warehouseId,'inventory.read');return row;
 }
 private async lines(tx:Tx,id:string){return tx.$queryRaw<Entry[]>`SELECT e.id,e."balanceId",e."recordedById",e."snapshotQuantity"::text,e."countedQuantity"::text,(e."countedQuantity"-e."snapshotQuantity")::text difference,e.note,l.code "lotCode",o.kind "ownerKind",c.name customer,l."baseUnitCode" unit,x.code "locationCode",b.quality,l."quantityScale" FROM "InventoryCountLine" e JOIN "StockBalance" b ON b.id=e."balanceId" JOIN "Lot" l ON l.id=b."lotId" JOIN "StockOwner" o ON o.id=l."ownerId" LEFT JOIN "Customer" c ON c.id=o."customerId" JOIN "Location" x ON x.id=b."locationId" WHERE e."countId"=${id} ORDER BY x.code,l.code,b.quality`;}
 private command<T>(req:AuthRequest,p:string,input:{requestKey:string},operation:string,fn:(tx:Tx,a:Principal)=>Promise<T>,check?:(tx:Tx,a:Principal)=>Promise<unknown>){return this.core.run(req,p,async(tx,a)=>{
  if(check)await check(tx,a);const fingerprint=createHash('sha256').update(JSON.stringify({operation,input})).digest('hex');const old=await tx.inventoryMutation.findUnique({where:{actorId_requestKey:{actorId:a.id,requestKey:input.requestKey}}});
  if(old){if(old.fingerprint!==fingerprint)throw new ConflictException('请求键已用于其他内容');return old.result as unknown as T;}
  const result=await fn(tx,a),json=JSON.parse(JSON.stringify(result));await tx.inventoryMutation.create({data:{actorId:a.id,requestKey:input.requestKey,fingerprint,result:json}});
  await tx.auditLog.create({data:{actorId:a.id,action:operation.split(':')[0],targetId:(json as {id?:string}).id,outcome:'SUCCESS',details:{requestKey:input.requestKey,note:(input as {note?:string}).note??null}}});return result;
 });}
 list(req:AuthRequest,raw:unknown){const q=pageInput.parse(raw);return this.core.run(req,'inventory.read',async(tx,a)=>{
  const ids=(await tx.warehouse.findMany({where:{...this.core.scope(a,'inventory.read'),...(q.warehouseId?{id:q.warehouseId}:{})},select:{id:true}})).map(x=>x.id);
  const where=Prisma.sql`"warehouseId" IN (${Prisma.join(ids.length?ids:['-'])}) AND (${scopeFor(a,'inventory.read')!=='SELF'} OR "createdById"=${a.id}) AND code ILIKE ${`%${q.q}%`}`;
  return {items:await tx.$queryRaw<Count[]>`SELECT * FROM "InventoryCount" WHERE ${where} ORDER BY "snapshotAt" DESC,id DESC LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`,total:Number((await tx.$queryRaw<{n:bigint}[]>`SELECT count(*) n FROM "InventoryCount" WHERE ${where}`)[0].n)};
 });}
 get(req:AuthRequest,id:string){return this.core.run(req,'inventory.read',async(tx,a)=>({...await this.count(tx,a,id),lines:await this.lines(tx,id),submissions:await tx.$queryRaw`SELECT revision,"createdAt",snapshot FROM "InventoryCountSubmission" WHERE "countId"=${id} ORDER BY revision`,history:await tx.auditLog.findMany({where:{targetId:id,action:{startsWith:'inventory.count.'}},orderBy:{createdAt:'asc'}})}));}
 create(req:AuthRequest,raw:unknown){const i=keyInput.extend({warehouseId:z.uuid(),locationId:z.uuid().optional(),lotId:z.uuid().optional(),periodId:z.uuid(),businessDate:date,reason:z.string().trim().min(3).max(500)}).strict().parse(raw);return this.command(req,'inventory.count',i,'inventory.count.created',async(tx,a)=>{
  const p=await tx.inventoryPeriod.findUnique({where:{id:i.periodId}}),d=new Date(`${i.businessDate}T00:00:00Z`);if(!p||p.closed||d<p.startsOn||d>p.endsOn)throw new ConflictException('盘点日期必须处于开放期间');
  const active=await tx.$queryRaw<{id:string}[]>`SELECT id FROM "InventoryCount" WHERE "warehouseId"=${i.warehouseId} AND status IN ('COUNTING','SUBMITTED','APPROVED') AND ("locationId" IS NULL OR ${i.locationId??null}::text IS NULL OR "locationId"=${i.locationId??null}) AND ("lotId" IS NULL OR ${i.lotId??null}::text IS NULL OR "lotId"=${i.lotId??null})`;
  if(active.length)throw new ConflictException('范围内已有未结束盘点');
  const buckets=await tx.stockBalance.findMany({where:{location:{warehouseId:i.warehouseId,...(i.locationId?{id:i.locationId}:{})},...(i.lotId?{lotId:i.lotId}:{})}});if(!buckets.length)throw new ConflictException('范围内尚无库存维度，请先登记批次及库存桶');if(buckets.length>2000)throw new ConflictException('请按库位或批次缩小盘点范围（最多2000行）');
  const id=randomUUID();await tx.$executeRaw`INSERT INTO "InventoryCount" (id,code,"warehouseId","locationId","lotId","periodId","businessDate",reason,"createdById") VALUES (${id},${`CNT-${randomUUID()}`},${i.warehouseId},${i.locationId??null},${i.lotId??null},${i.periodId},${d},${i.reason},${a.id})`;
  for(const b of buckets)await tx.$executeRaw`INSERT INTO "InventoryCountLine" (id,"countId","balanceId","snapshotQuantity","snapshotRevision") VALUES (${randomUUID()},${id},${b.id},${b.onHand},${b.revision})`;
  return this.count(tx,a,id,'inventory.count');
 },async(tx,a)=>{await this.core.warehouse(tx,a,i.warehouseId,'inventory.count');await this.core.warehouse(tx,a,i.warehouseId,'inventory.read');});}
 edit(req:AuthRequest,id:string,raw:unknown){const i=keyInput.extend({revision:z.number().int().positive(),lines:z.array(z.object({id:z.uuid(),countedQuantity:quantity,note:z.string().trim().max(500).default('')}).strict()).min(1).max(2000)}).strict().parse(raw);return this.command(req,'inventory.count',i,`inventory.count.recorded:${id}`,async(tx,a)=>{
  const c=await this.count(tx,a,id,'inventory.count');if(c.status!=='COUNTING'||c.revision!==i.revision)throw new ConflictException('仅当前盘点录入版本可修改');if(new Set(i.lines.map(x=>x.id)).size!==i.lines.length)throw new ConflictException('明细重复');
  const existing=await this.lines(tx,id);for(const l of i.lines){const e=existing.find(x=>x.id===l.id);if(!e)throw new NotFoundException('明细不属于此盘点');const qty=new Prisma.Decimal(l.countedQuantity);if(!qty.eq(qty.toDecimalPlaces(e.quantityScale)))throw new ConflictException('数量精度与批次不符');await tx.$executeRaw`UPDATE "InventoryCountLine" SET "countedQuantity"=${qty},note=${l.note},"recordedById"=${a.id} WHERE id=${l.id}`;}
  await tx.$executeRaw`UPDATE "InventoryCount" SET revision=revision+1 WHERE id=${id}`;return this.count(tx,a,id,'inventory.count');
 },(tx,a)=>this.count(tx,a,id,'inventory.count'));}
 action(req:AuthRequest,id:string,action:string,raw:unknown){z.enum(['submit','approve','return','post','cancel']).parse(action);const i=mutationInput.parse(raw),p=['approve','return'].includes(action)?'inventory.count.approve':action==='post'?'inventory.post':'inventory.count';return this.command(req,p,i,`inventory.count.${action}:${id}`,async(tx,a)=>{
  const c=await this.count(tx,a,id,p);if(c.revision!==i.revision)throw new ConflictException('盘点版本已变化');const lines=await this.lines(tx,id);
  if(action==='submit'){
   if(c.status!=='COUNTING'||lines.some(x=>x.countedQuantity===null))throw new ConflictException('必须完成全部实盘录入后提交');
   const conflicts=await tx.$queryRaw<{id:string}[]>`SELECT e.id FROM "InventoryCountLine" e JOIN "StockBalance" b ON b.id=e."balanceId" WHERE e."countId"=${id} AND e."countedQuantity"<b.reserved`;if(conflicts.length)throw new ConflictException('实盘少于已预留量，请取消盘点后先处理占用再重新盘点');
   await tx.$executeRaw`INSERT INTO "InventoryCountSubmission" (id,"countId",revision,snapshot) VALUES (${randomUUID()},${id},${c.revision},${JSON.stringify({count:c,lines})}::jsonb)`;
   await tx.$executeRaw`UPDATE "InventoryCount" SET status='SUBMITTED' WHERE id=${id}`;
   const w=await this.core.warehouse(tx,a,c.warehouseId,p);await notifyInventory(tx,{...c,departmentId:w.departmentId},'SUBMITTED','inventory.count.approve',true);
  }else if(action==='return'){
   if(c.status!=='SUBMITTED')throw new ConflictException('仅待审核盘点可退回');await tx.$executeRaw`UPDATE "InventoryCount" SET status='COUNTING',revision=revision+1 WHERE id=${id}`;
  }else if(action==='approve'){
   if(c.status!=='SUBMITTED'||c.createdById===a.id||lines.some(x=>x.recordedById===a.id))throw new ForbiddenException('制单人及实盘录入人不能审核本人盘点结果');
   const changed=lines.filter(x=>!new Prisma.Decimal(x.countedQuantity!).eq(x.snapshotQuantity));let docId:string|null=null;
   if(changed.length){const w=await this.core.warehouse(tx,a,c.warehouseId,p);const doc=await tx.inventoryDocument.create({data:{code:`ADJ-${randomUUID()}`,kind:'COUNT_ADJUST',departmentId:w.departmentId,businessDate:c.businessDate,periodId:c.periodId,sourceFactKey:`count:${c.id}`,createdById:c.createdById,reason:c.reason,lines:{create:changed.map((x,index)=>{const delta=new Prisma.Decimal(x.countedQuantity!).minus(x.snapshotQuantity),q=delta.abs();return{lineNo:index+1,fromBalanceId:delta.lt(0)?x.balanceId:null,toBalanceId:delta.gt(0)?x.balanceId:null,quantity:q,transactionQuantity:q,unitCode:x.unit,conversionVersion:'BASE-1',factorNumerator:1,factorDenominator:1};})}}});docId=doc.id;}
   await tx.$executeRaw`UPDATE "InventoryCount" SET status='APPROVED',"approvedById"=${a.id},"adjustmentId"=${docId} WHERE id=${id}`;
   if(docId){await tx.inventorySubmission.create({data:{documentId:docId,revision:1,submittedById:c.createdById,snapshot:JSON.parse(JSON.stringify({countId:id,lines}))}});await tx.inventoryDocument.update({where:{id:docId},data:{status:'APPROVED',approvedById:a.id,approvedRevision:1}});}
  }else if(action==='post'){
   if(c.status==='POSTED')return c;if(c.status!=='APPROVED')throw new ConflictException('盘点尚未批准');
   // Frozen scope makes the snapshot authoritative; reservations still constrain loss quantities.
   const stale=await tx.$queryRaw<{id:string}[]>`SELECT e.id FROM "InventoryCountLine" e JOIN "StockBalance" b ON b.id=e."balanceId" WHERE e."countId"=${id} AND (e."snapshotQuantity"<>b."onHand" OR e."snapshotRevision"<>b.revision)`;if(stale.length)throw new ConflictException('快照与现存不一致，停止过账并核查');
   if(c.adjustmentId)await this.core.postInside(tx,a,c.adjustmentId,1);
   await tx.$executeRaw`UPDATE "InventoryCount" SET status='POSTED' WHERE id=${id}`;
   await tx.inventoryOutbox.create({data:{eventKey:`count.posted:${id}`,eventType:'inventory.count.posted',documentId:c.adjustmentId,payload:{countId:id,revision:c.revision}}});
  }else{if(!['COUNTING','SUBMITTED'].includes(c.status))throw new ConflictException('批准后不可取消盘点，请完成或受控反向调整');await tx.$executeRaw`UPDATE "InventoryCount" SET status='CANCELLED' WHERE id=${id}`;}
  const result=await this.count(tx,a,id,p);if(action!=='submit'){const w=await this.core.warehouse(tx,a,c.warehouseId,p);await notifyInventory(tx,{...c,departmentId:w.departmentId},action==='return'?'RETURNED':action==='post'?'POSTED':'APPROVED','inventory.count',true);}return result;
 },(tx,a)=>this.count(tx,a,id,p));}
 ledger(req:AuthRequest,raw:unknown,exporting=false){const q=pageInput.parse(raw);return this.core.run(req,exporting?'inventory.export':'inventory.read',async(tx,a)=>{
  const p=exporting?'inventory.export':'inventory.read',ids=(await tx.warehouse.findMany({where:{AND:[this.core.scope(a,p),this.core.scope(a,'inventory.read')],...(q.warehouseId?{id:q.warehouseId}:{})},select:{id:true}})).map(x=>x.id);
  const balanceWhere:Prisma.StockBalanceWhereInput={location:{warehouseId:{in:ids},...(q.locationId?{id:q.locationId}:{})},lot:{...(q.lotId?{id:q.lotId}:{}),...(q.ownerId?{ownerId:q.ownerId}:{}),...(q.q?{code:{contains:q.q}}:{})}};
  const where:Prisma.StockMovementWhereInput={balance:balanceWhere};
  const items=await tx.stockMovement.findMany({where,include:{line:{include:{document:{select:{id:true,code:true,businessDate:true,kind:true,sourceDocumentId:true}}}},balance:{include:{lot:{include:{owner:{include:{customer:{select:{code:true,name:true}}}},productVersion:{select:{name:true,version:true}}}},location:{include:{warehouse:{select:{code:true,name:true}}}}}}},orderBy:[{postedAt:'asc'},{id:'asc'}],take:exporting?5001:q.pageSize,skip:exporting?0:(q.page-1)*q.pageSize});
  if(exporting){if(items.length>5000)throw new ConflictException('导出超过5000行，请缩小仓库或批次范围');await tx.auditLog.create({data:{actorId:a.id,action:'inventory.ledger.exported',outcome:'SUCCESS',details:{rows:items.length}}});}
  const buckets=await tx.stockBalance.findMany({where:balanceWhere,include:{lot:{include:{owner:{include:{customer:{select:{name:true}}}},productVersion:{select:{id:true,name:true,version:true}}}},location:true},orderBy:{id:'asc'},take:201});
  return {items,total:await tx.stockMovement.count({where}),currentBalances:buckets.slice(0,200),balancesTruncated:buckets.length>200};
 });}
 reconcile(req:AuthRequest){return this.core.run(req,'inventory.reconcile',async(tx,a)=>{
  const ids=(await tx.warehouse.findMany({where:{AND:[this.core.scope(a,'inventory.reconcile'),this.core.scope(a,'inventory.read')]},select:{id:true}})).map(x=>x.id);
  const rows=await tx.$queryRaw<{id:string;onHand:string;reserved:string;rebuiltQuantity:string;rebuiltReserved:string}[]>`SELECT b.id,b."onHand"::text,b.reserved::text,COALESCE((SELECT sum(CASE m.direction WHEN 'IN' THEN m.quantity ELSE -m.quantity END) FROM "StockMovement" m WHERE m."balanceId"=b.id),0)::text "rebuiltQuantity",COALESCE((SELECT sum(r.quantity-r."consumedQuantity"-r."releasedQuantity") FROM "StockReservation" r WHERE r."balanceId"=b.id),0)::text "rebuiltReserved" FROM "StockBalance" b JOIN "Location" x ON x.id=b."locationId" WHERE x."warehouseId" IN (${Prisma.join(ids.length?ids:['-'])})`;
  const differences=rows.filter(r=>!new Prisma.Decimal(r.onHand).eq(r.rebuiltQuantity)||!new Prisma.Decimal(r.reserved).eq(r.rebuiltReserved));
  await tx.auditLog.create({data:{actorId:a.id,action:'inventory.reconciled',outcome:differences.length?'DIFFERENCE':'SUCCESS',details:{buckets:rows.length,differences:differences.length}}});return {checked:rows.length,differences,consistent:differences.length===0,mode:'READ_ONLY_REBUILD'};
 });}
 safety(req:AuthRequest){return this.core.run(req,'inventory.read',async(tx,a)=>{
  const ids=(await tx.warehouse.findMany({where:this.core.scope(a,'inventory.read'),select:{id:true}})).map(x=>x.id);
  return tx.$queryRaw`SELECT s.id,s."locationId",s."productVersionId",s."ownerId",s.minimum::text,s.revision,x.code "locationCode",w.name "warehouseName",v.name "productName",v.version,o.kind "ownerKind",c.name customer,COALESCE(sum(CASE WHEN b.quality='RELEASED' AND w.kind<>'TRANSIT' THEN b."onHand"-b.reserved ELSE 0 END),0)::text available,COALESCE(sum(CASE WHEN b.quality='RELEASED' AND w.kind<>'TRANSIT' THEN b."onHand"-b.reserved ELSE 0 END),0)<s.minimum alert FROM "InventorySafetyRule" s JOIN "Location" x ON x.id=s."locationId" JOIN "Warehouse" w ON w.id=x."warehouseId" JOIN "ProductVersion" v ON v.id=s."productVersionId" JOIN "StockOwner" o ON o.id=s."ownerId" LEFT JOIN "Customer" c ON c.id=o."customerId" LEFT JOIN "Lot" l ON l."productVersionId"=s."productVersionId" AND l."ownerId"=s."ownerId" LEFT JOIN "StockBalance" b ON b."lotId"=l.id AND b."locationId"=s."locationId" WHERE w.id IN (${Prisma.join(ids.length?ids:['-'])}) GROUP BY s.id,x.code,w.name,w.kind,v.name,v.version,o.kind,c.name ORDER BY alert DESC,s.id LIMIT 500`;
 });}
 saveSafety(req:AuthRequest,raw:unknown){const i=keyInput.extend({balanceId:z.uuid(),minimum:quantity,revision:z.number().int().nonnegative()}).strict().parse(raw);return this.command(req,'inventory.safety',i,'inventory.safety.saved',async(tx)=>{
  const b=await tx.stockBalance.findUniqueOrThrow({where:{id:i.balanceId},include:{lot:true}});const min=new Prisma.Decimal(i.minimum);if(!min.eq(min.toDecimalPlaces(b.lot.quantityScale)))throw new ConflictException('最低库存精度不符');
  const [old]=await tx.$queryRaw<{id:string;revision:number}[]>`SELECT id,revision FROM "InventorySafetyRule" WHERE "locationId"=${b.locationId} AND "productVersionId"=${b.lot.productVersionId} AND "ownerId"=${b.lot.ownerId}`;
  if((old?.revision??0)!==i.revision)throw new ConflictException('安全库存标准已变化，请刷新');const id=old?.id??randomUUID();
  if(old)await tx.$executeRaw`UPDATE "InventorySafetyRule" SET minimum=${min},revision=revision+1 WHERE id=${id}`;else await tx.$executeRaw`INSERT INTO "InventorySafetyRule"(id,"locationId","productVersionId","ownerId",minimum) VALUES (${id},${b.locationId},${b.lot.productVersionId},${b.lot.ownerId},${min})`;return{id};
 },async(tx,a)=>{const b=await tx.stockBalance.findUnique({where:{id:i.balanceId},include:{location:true}});if(!b)throw new NotFoundException('库存维度不存在');await this.core.warehouse(tx,a,b.location.warehouseId,'inventory.safety');await this.core.warehouse(tx,a,b.location.warehouseId,'inventory.read');});}
 inbox(req:AuthRequest,raw:unknown){const q=pageInput.parse(raw);return this.core.run(req,'inventory.read',async(tx,a)=>{
  const warehouses=await tx.warehouse.findMany({where:this.core.scope(a,'inventory.read'),select:{id:true}}),ids=warehouses.map(x=>x.id);
  const visible=Prisma.sql`((n."countId" IS NOT NULL AND EXISTS(SELECT 1 FROM "InventoryCount" c WHERE c.id=n."countId" AND (${scopeFor(a,'inventory.read')!=='SELF'} OR c."createdById"=${a.id}) AND c."warehouseId" IN (${Prisma.join(ids.length?ids:['-'])}))) OR (n."documentId" IS NOT NULL AND (${scopeFor(a,'inventory.read')!=='SELF'} OR EXISTS(SELECT 1 FROM "InventoryDocument" d WHERE d.id=n."documentId" AND d."createdById"=${a.id})) AND NOT EXISTS(SELECT 1 FROM "InventoryLine" i JOIN "StockBalance" b ON b.id IN(i."fromBalanceId",i."toBalanceId") JOIN "Location" x ON x.id=b."locationId" WHERE i."documentId"=n."documentId" AND x."warehouseId" NOT IN (${Prisma.join(ids.length?ids:['-'])}))))`;
  const notices=await tx.$queryRaw`SELECT n.* FROM "InventoryNotice" n WHERE n."recipientId"=${a.id} AND ${visible} ORDER BY n."createdAt" DESC,n.id DESC LIMIT ${q.pageSize} OFFSET ${(q.page-1)*q.pageSize}`;
  const countScope=scopeFor(a,'inventory.count.approve')&&scopeFor(a,'inventory.count.approve')!=='SELF'?await tx.warehouse.findMany({where:{AND:[this.core.scope(a,'inventory.count.approve'),this.core.scope(a,'inventory.read')]},select:{id:true}}):[];
  const counts=await tx.$queryRaw<Count[]>`SELECT * FROM "InventoryCount" WHERE status='SUBMITTED' AND "createdById"<>${a.id} AND "warehouseId" IN (${Prisma.join(countScope.length?countScope.map(w=>w.id):['-'])}) ORDER BY "snapshotAt" LIMIT 100`;
  const docs=scopeFor(a,'inventory.approve')&&scopeFor(a,'inventory.approve')!=='SELF'&&scopeFor(a,'inventory.read')!=='SELF'?await tx.inventoryDocument.findMany({where:{status:'SUBMITTED',createdById:{not:a.id},departmentId:scopeFor(a,'inventory.approve')==='ALL'?undefined:a.employee.departmentId,lines:{every:{AND:[{OR:[{fromBalanceId:null},{fromBalance:{location:{warehouse:{AND:[this.core.scope(a,'inventory.approve'),this.core.scope(a,'inventory.read')]}}}}]},{OR:[{toBalanceId:null},{toBalance:{location:{warehouse:{AND:[this.core.scope(a,'inventory.approve'),this.core.scope(a,'inventory.read')]}}}}]}]}}},select:{id:true,code:true,revision:true},take:100}):[];
  return {notices,counts,documents:docs};
 });}
 acknowledge(req:AuthRequest,id:string,raw:unknown){const i=keyInput.strict().parse(raw);return this.command(req,'inventory.read',i,`inventory.notice.read:${id}`,async(tx,a)=>{await tx.$executeRaw`UPDATE "InventoryNotice" SET "readAt"=CURRENT_TIMESTAMP WHERE id=${id} AND "recipientId"=${a.id} AND "readAt" IS NULL`;return{id};},async(tx,a)=>{const rows=await tx.$queryRaw<{id:string;countId:string|null;documentId:string|null}[]>`SELECT id,"countId","documentId" FROM "InventoryNotice" WHERE id=${id} AND "recipientId"=${a.id}`;if(!rows.length)throw new NotFoundException('通知不存在');if(rows[0].countId)await this.count(tx,a,rows[0].countId);else{if(scopeFor(a,'inventory.read')==='SELF'&&!await tx.inventoryDocument.findFirst({where:{id:rows[0].documentId!,createdById:a.id}}))throw new NotFoundException('通知来源已不在当前范围');const lines=await tx.inventoryLine.findMany({where:{documentId:rows[0].documentId!},include:{fromBalance:{include:{location:true}},toBalance:{include:{location:true}}}});for(const l of lines)for(const b of[l.fromBalance,l.toBalance])if(b)await this.core.warehouse(tx,a,b.location.warehouseId,'inventory.read');}});}
}
