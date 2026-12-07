import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { DatabaseService } from '../database.service';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from './inventory.service';
import { date as businessDateInput, documentInput, listInput, lotInput, mutationInput, releaseInput, reserveInput } from './workflow.validation';
import { z } from 'zod';
import { notifyInventory } from './notices';
type Tx = Prisma.TransactionClient;
const balances = { lot: { include: { owner: { include: { customer: { select: { id: true, code: true, name: true } } } }, productVersion: { select: { id: true, name: true, version: true, unit: true } } } }, location: { include: { warehouse: true } } } as const;
const detail = { reversalOf: { select: { id: true, code: true, status: true } }, lines: { orderBy: { lineNo: 'asc' as const }, include: { fromBalance: { include: balances }, toBalance: { include: balances } } }, submissions: { orderBy: { createdAt: 'desc' as const } }, reversals: { select: { id: true, code: true, status: true } } } as const;
@Injectable()
export class InventoryWorkflowService {
  constructor(private readonly db: DatabaseService, private readonly core: InventoryService) {}
  private domainScope(actor: Principal, permission: string) {
    const scope = scopeFor(actor, permission);
    if (!scope) throw new ForbiddenException('无关联业务访问权限');
    return scope === 'ALL' ? {} : scope === 'DEPARTMENT' ? { departmentId: actor.employee.departmentId } : { createdById: actor.id };
  }
  private visible(actor: Principal, permission = 'inventory.read'): Prisma.InventoryDocumentWhereInput {
    const scope = this.domainScope(actor, permission);
    return { ...scope, lines: { every: { AND: [{ OR: [{ fromBalanceId: null }, { fromBalance: { location: { warehouse: this.core.scope(actor, permission) } } }] }, { OR: [{ toBalanceId: null }, { toBalance: { location: { warehouse: this.core.scope(actor, permission) } } }] }] } } };
  }
  private async doc(tx: Tx, actor: Principal, id: string, permission: string) {
    const row = await tx.inventoryDocument.findFirst({ where: { id, ...this.visible(actor, permission) }, include: detail });
    if (!row) throw new NotFoundException('单据不存在或无权访问全部仓库');
    return row;
  }
  private async source(tx: Tx, actor: Principal, id?: string | null) {
    if (!id) return null;
    const row = await tx.businessDocument.findUnique({ where: { id } });
    if (!row || !['SALES_ORDER','WORK_ORDER'].includes(row.kind)) throw new ConflictException('来源必须为已有销售订单或生产工单');
    const scope = scopeFor(actor, row.kind === 'SALES_ORDER' ? 'sales.read' : 'work.read') ?? scopeFor(actor,'inventory.source.read');
    if (!scope || (scope === 'DEPARTMENT' && row.departmentId !== actor.employee.departmentId) || (scope === 'SELF' && row.createdById !== actor.id && row.responsibleId !== actor.employeeId)) throw new ForbiddenException('无权关联来源单据');
    return row;
  }
  private async mutation<T>(req: AuthRequest, permission: string, input: { requestKey: string }, operation: string, fn: (tx: Tx, actor: Principal) => Promise<T>, check?: (tx: Tx, actor: Principal) => Promise<unknown>) {
    return this.core.run(req, permission, async (tx, actor) => {
      if (check) await check(tx, actor);
      const fingerprint = createHash('sha256').update(JSON.stringify({ operation, input })).digest('hex');
      const old = await tx.inventoryMutation.findUnique({ where: { actorId_requestKey: { actorId: actor.id, requestKey: input.requestKey } } });
      if (old) {
        if (old.fingerprint !== fingerprint) throw new ConflictException('同一请求键不能用于不同内容');
        const result=old.result as Record<string,unknown>;
        if(result.periodId&&result.id)await this.doc(tx,actor,String(result.id),permission);
        if(result.balanceId){const b=await tx.stockBalance.findUniqueOrThrow({where:{id:String(result.balanceId)},include:{location:true}});await this.core.warehouse(tx,actor,b.location.warehouseId,permission);}
        if(result.productVersionId&&!await tx.productVersion.findFirst({where:{id:String(result.productVersionId),product:this.domainScope(actor,'product.read')}}))throw new NotFoundException('原批次已不在当前权限范围');
        return old.result;
      }
      const result = await fn(tx, actor);
      const json = JSON.parse(JSON.stringify(result)) as Prisma.InputJsonObject;
      await tx.inventoryMutation.create({ data: { actorId: actor.id, requestKey: input.requestKey, fingerprint, result: json } });
      await tx.auditLog.create({ data: { actorId: actor.id, action: operation, targetId: (json as { id?: string }).id, outcome: 'SUCCESS', ip: req.ip, details: { requestKey: input.requestKey, note: (input as {note?:string}).note??null } } });
      return json;
    });
  }
  private async event(tx: Tx, key: string, type: string, payload: Prisma.InputJsonObject, documentId?: string) {
    await tx.inventoryOutbox.create({ data: { eventKey: key, eventType: type, payload, documentId } });
  }
  list(req: AuthRequest, raw: unknown) {
    const q = listInput.parse(raw);
    return this.core.run(req, 'inventory.read', async (tx, actor) => {
      const where: Prisma.InventoryDocumentWhereInput = { ...this.visible(actor), status: q.status, ...(q.q ? { OR: [{ code: { contains: q.q, mode: 'insensitive' } }, { reason: { contains: q.q, mode: 'insensitive' } }] } : {}) };
      return { items: await tx.inventoryDocument.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (q.page-1)*q.pageSize, take: q.pageSize }), total: await tx.inventoryDocument.count({ where }) };
    });
  }
  get(req: AuthRequest, id: string) {
    return this.core.run(req, 'inventory.read', async (tx, actor) => ({ ...await this.doc(tx, actor, id, 'inventory.read'), history: await tx.auditLog.findMany({ where: { targetId: id, action: { startsWith: 'inventory.' } }, orderBy: { createdAt: 'asc' }, take: 200 }) }));
  }
  options(req: AuthRequest, raw: unknown) {
    const q = listInput.parse(raw);
    return this.core.run(req, 'inventory.read', async (tx, actor) => {
      const productScope = this.domainScope(actor, 'product.read');
      return {
        periods: await tx.inventoryPeriod.findMany({ orderBy: { startsOn: 'desc' }, take: 100 }),
        locations: await tx.location.findMany({ where: { active: true, warehouse: { active: true, ...this.core.scope(actor, 'inventory.read') }, ...(q.q ? { OR: [{ code: { contains: q.q } }, { name: { contains: q.q } }] } : {}) }, include: { warehouse: { select: { id: true, code: true, name: true } } }, take: 200 }),
        lots: await tx.lot.findMany({ where: { productVersion: { product: productScope }, ...(q.q ? { code: { contains: q.q } } : {}) }, include: { productVersion: { select: { id: true, name: true, version: true } }, owner: { select: { kind: true, customerId: true } } }, take: 200 }),
        versions: await tx.productVersion.findMany({ where: { product: { active: true, ...productScope } }, select: { id: true, name: true, version: true, unit: true }, take: 200 }),
        customers: scopeFor(actor, 'customer.read') ? await tx.customer.findMany({ where: { active: true, ...this.domainScope(actor, 'customer.read') }, select: { id: true, code: true, name: true }, take: 200 }) : [],
        sources: await tx.businessDocument.findMany({ where: { OR: [...((scopeFor(actor,'sales.read')||scopeFor(actor,'inventory.source.read')) ? [{ kind: 'SALES_ORDER' as const, ...this.domainScope(actor,scopeFor(actor,'sales.read')?'sales.read':'inventory.source.read') }] : []), ...((scopeFor(actor,'work.read')||scopeFor(actor,'inventory.source.read')) ? [{ kind: 'WORK_ORDER' as const, ...this.domainScope(actor,scopeFor(actor,'work.read')?'work.read':'inventory.source.read') }] : [])] }, select: { id: true, code: true, kind: true }, take: 200 }),
      };
    });
  }
  stock(req: AuthRequest, raw: unknown) {
    const q = listInput.parse(raw);
    return this.core.run(req,'inventory.read',async(tx,actor)=>{
      const where: Prisma.StockBalanceWhereInput={location:{warehouse:{...this.core.scope(actor,'inventory.read'),...(q.warehouseId?{id:q.warehouseId}:{})}},quality:q.quality,...(q.q?{lot:{OR:[{code:{contains:q.q}},{productVersion:{name:{contains:q.q}}}]}}:{})};
      const rows=await tx.stockBalance.findMany({where,include:balances,orderBy:{id:'asc'},skip:(q.page-1)*q.pageSize,take:q.pageSize});
      return {items:rows.map(r=>({...r,available:r.quality==='RELEASED'&&r.location.warehouse.kind!=='TRANSIT'?r.onHand.minus(r.reserved).toString():'0'})),total:await tx.stockBalance.count({where})};
    });
  }
  openPeriod(req: AuthRequest, raw: unknown) {
    const input=z.object({requestKey:z.uuid(),month:z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)}).strict().parse(raw);
    return this.mutation(req,'inventory.approve',input,'inventory.period.opened',async(tx,actor)=>{
      if(scopeFor(actor,'inventory.approve')!=='ALL')throw new ForbiddenException('只有全公司审核权限可开通期间');
      const start=new Date(`${input.month}-01T00:00:00Z`),end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0));
      return tx.inventoryPeriod.create({data:{code:input.month,startsOn:start,endsOn:end}});
    });
  }
  createLot(req:AuthRequest,raw:unknown){const input=lotInput.parse(raw);return this.mutation(req,'inventory.document.write',input,'inventory.lot.created',async(tx,actor)=>{
    const version=await tx.productVersion.findFirst({where:{id:input.productVersionId,product:{active:true,...this.domainScope(actor,'product.read')}}});if(!version)throw new NotFoundException('产品版本不可用或无权访问');
    if(input.customerId&&!await tx.customer.findFirst({where:{id:input.customerId,active:true,...this.domainScope(actor,'customer.read')}}))throw new NotFoundException('客户不可用或无权访问');
    let owner=await tx.stockOwner.findFirst({where:{kind:input.customerId?'CUSTOMER':'COMPANY',customerId:input.customerId??null}});
    owner??=await tx.stockOwner.create({data:{kind:input.customerId?'CUSTOMER':'COMPANY',customerId:input.customerId??null}});
    return tx.lot.create({data:{code:input.code,productVersionId:version.id,ownerId:owner.id,baseUnitCode:version.unit,quantityScale:input.quantityScale}});
  });}
  save(req:AuthRequest,raw:unknown,id?:string){const input=documentInput.parse(raw);return this.mutation(req,'inventory.document.write',input,id?`inventory.document.edited:${id}`:'inventory.document.created',async(tx,actor)=>{
    if(!!id!==!!input.revision)throw new ConflictException('编辑需提交版本号');
    const old=id?await this.doc(tx,actor,id,'inventory.document.write'):null;
    if(old&&(old.status!=='DRAFT'||old.revision!==input.revision||old.kind==='REVERSAL'))throw new ConflictException('仅当前普通草稿可编辑');
    await this.source(tx,actor,input.sourceDocumentId);
    const period=await tx.inventoryPeriod.findUnique({where:{id:input.periodId}}),date=new Date(input.businessDate+'T00:00:00Z');
    if(!period||period.closed||date<period.startsOn||date>period.endsOn)throw new ConflictException('业务日期不在开放期间');
    const lines:Prisma.InventoryLineCreateWithoutDocumentInput[]=[];let departmentId='';
    for(const [index,line]of input.lines.entries()){
      const lot=await tx.lot.findFirst({where:{id:line.lotId,productVersion:{product:this.domainScope(actor,'product.read')}}});if(!lot)throw new NotFoundException('批次不存在或无权访问');
      const quantity=new Prisma.Decimal(line.quantity);if(!quantity.eq(quantity.toDecimalPlaces(lot.quantityScale)))throw new ConflictException('数量不符合批次单位精度');
      let fromId:string|null=null,toId:string|null=null;
      for(const side of ['from','to']as const){const locationId=side==='from'?line.fromLocationId:line.toLocationId;if(!locationId)continue;
        const location=await tx.location.findUnique({where:{id:locationId}});if(!location?.active)throw new ConflictException('库位不可用');const warehouse=await this.core.warehouse(tx,actor,location.warehouseId,'inventory.document.write');if(!warehouse.active)throw new ConflictException('仓库不可用');departmentId||=warehouse.departmentId;
        const quality=side==='from'?line.fromQuality:line.toQuality;
        const bucket=await tx.stockBalance.upsert({where:{lotId_locationId_quality:{lotId:lot.id,locationId,quality}},create:{lotId:lot.id,locationId,quality},update:{}});if(side==='from')fromId=bucket.id;else toId=bucket.id;
      }
      if(input.kind==='RECEIPT'&&(fromId||!toId||line.toQuality!=='PENDING'))throw new ConflictException('手工入库必须进入待检库位');
      if(input.kind==='CONSUME'&&(!fromId||toId||line.fromQuality!=='RELEASED'))throw new ConflictException('普通出库必须来自已放行库存');
      if(['MOVE','QUALITY'].includes(input.kind)&&(!fromId||!toId))throw new ConflictException('调拨或质量变更须有完整出入两端');
      if(input.kind==='QUALITY'&&!['BLOCKED','RELEASED'].includes(line.toQuality))throw new ConflictException('此入口仅支持冻结或受控放行');
      if(line.reservationId){const r=await tx.stockReservation.findUnique({where:{id:line.reservationId}});if(!r||r.balanceId!==fromId||r.sourceDocumentId!==input.sourceDocumentId||input.kind!=='CONSUME')throw new ConflictException('预留与出库来源不一致');}
      lines.push({lineNo:index+1,quantity,transactionQuantity:quantity,unitCode:lot.baseUnitCode,conversionVersion:'BASE-1',factorNumerator:1,factorDenominator:1,...(fromId?{fromBalance:{connect:{id:fromId}}}:{}),...(toId?{toBalance:{connect:{id:toId}}}:{}),...(line.reservationId?{reservation:{connect:{id:line.reservationId}}}:{})});
    }
    if(!departmentId)throw new ConflictException('缺少库位');
    const data={kind:input.kind,businessDate:date,periodId:input.periodId,sourceDocumentId:input.sourceDocumentId??null,reason:input.reason,sourceFactKey:input.sourceFactKey,departmentId};
    if(old){if(old.sourceFactKey!==input.sourceFactKey)throw new ConflictException('来源事实键不可改变');await tx.inventoryLine.deleteMany({where:{documentId:id}});return tx.inventoryDocument.update({where:{id},data:{...data,revision:{increment:1},lines:{create:lines}},include:detail});}
    return tx.inventoryDocument.create({data:{...data,code:`INV-${randomUUID().replaceAll('-','').toUpperCase()}`,createdById:actor.id,lines:{create:lines}},include:detail});
  },id?(tx,actor)=>this.doc(tx,actor,id,'inventory.document.write'):undefined);}
  transition(req:AuthRequest,id:string,action:'submit'|'approve'|'return'|'post'|'cancel',raw:unknown){const input=mutationInput.parse(raw),permission=action==='approve'||action==='return'?'inventory.approve':action==='post'?'inventory.post':'inventory.document.write';return this.mutation(req,permission,input,`inventory.document.${action}:${id}`,async(tx,actor)=>{
    const d=await this.doc(tx,actor,id,permission);if(d.revision!==input.revision)throw new ConflictException('版本已变化，请刷新');
    if(d.kind==='COUNT_ADJUST')throw new ConflictException('盘点调整请从盘点任务办理');
    if(d.sourceFactKey.startsWith('incoming:'))throw new ConflictException('收货、来料质量及退货的关联库存单请从收货工作台办理，禁止单独改变状态');
    if(d.sourceFactKey.startsWith('delivery:'))throw new ConflictException('销售交付和退货库存单请从交付工作台办理');
    if(d.sourceFactKey.startsWith('quality:'))throw new ConflictException('质量处置请从统一质量工作台办理');
    if(d.sourceFactKey.startsWith('outsource:'))throw new ConflictException('外协库存请从外协工作台办理');
    if(d.sourceFactKey.startsWith('production:'))throw new ConflictException('生产领退料与完工库存请从生产工作台办理');
    if(action==='post')return this.core.postInside(tx,actor,id,input.revision);
    if(action==='submit'){
      if(d.status!=='DRAFT'||!d.lines.length)throw new ConflictException('只能提交非空草稿');
      await tx.inventorySubmission.create({data:{documentId:id,revision:d.revision,submittedById:actor.id,snapshot:JSON.parse(JSON.stringify(d))}});
      await notifyInventory(tx,d,'SUBMITTED','inventory.approve');
      return tx.inventoryDocument.update({where:{id},data:{status:'SUBMITTED'}});
    }
    if(action==='approve'||action==='return'){
      if(d.status!=='SUBMITTED')throw new ConflictException('仅可审核待审批单据');if(action==='approve'&&d.createdById===actor.id)throw new ForbiddenException('制单人不能审批本人单据');
      if(action==='approve')for(const l of d.lines){if(d.kind==='QUALITY'&&l.toBalance?.quality==='BLOCKED'&&!scopeFor(actor,'inventory.freeze'))throw new ForbiddenException('缺少冻结审批权限');if(l.fromBalance&&l.toBalance?.quality==='RELEASED'&&l.fromBalance.quality!=='RELEASED'&&!scopeFor(actor,'inventory.release'))throw new ForbiddenException('缺少质量放行权限，不能通过反向调整绕过');}
      await notifyInventory(tx,d,action==='approve'?'APPROVED':'RETURNED','inventory.document.write');
      return tx.inventoryDocument.update({where:{id},data:action==='approve'?{status:'APPROVED',approvedById:actor.id,approvedRevision:d.revision}:{status:'DRAFT',revision:{increment:1},approvedById:null,approvedRevision:null}});
    }
    if(!['DRAFT','SUBMITTED','APPROVED'].includes(d.status))throw new ConflictException('已过账单据不能取消，请使用反向调整');if(d.status==='APPROVED'&&!scopeFor(actor,'inventory.approve'))throw new ForbiddenException('取消已批准单据还需审核权限');return tx.inventoryDocument.update({where:{id},data:{status:'CANCELLED'}});
  },(tx,actor)=>this.doc(tx,actor,id,permission));}
  reverse(req:AuthRequest,id:string,raw:unknown){const input=z.object({requestKey:z.uuid(),businessDate:businessDateInput,periodId:z.uuid(),reason:z.string().trim().min(3).max(500)}).strict().parse(raw);return this.mutation(req,'inventory.reverse',input,`inventory.document.reversed:${id}`,async(tx,actor)=>{
    const original=await this.doc(tx,actor,id,'inventory.reverse');if(original.status!=='POSTED'||original.kind==='REVERSAL')throw new ConflictException('只能对原始已过账单据作整单反向调整');
    if(original.sourceFactKey.startsWith('incoming:'))throw new ConflictException('收货来源请走受控退货，质量处置不能通过通用冲销拆断追溯');
    if(original.sourceFactKey.startsWith('delivery:'))throw new ConflictException('销售交付来源须通过销售退货更正，不可通用冲销');
    if(original.sourceFactKey.startsWith('quality:'))throw new ConflictException('质量处置不能通用冲销');
    if(original.sourceFactKey.startsWith('outsource:'))throw new ConflictException('外协来源不得通用冲销');
    if(original.sourceFactKey.startsWith('production:'))throw new ConflictException('生产来源须通过受控生产更正处理，不可通用冲销');
    const p=await tx.inventoryPeriod.findUnique({where:{id:input.periodId}}),date=new Date(input.businessDate+'T00:00:00Z');if(!p||p.closed||date<p.startsOn||date>p.endsOn)throw new ConflictException('反向调整需开放期间');
    return tx.inventoryDocument.create({data:{code:`REV-${randomUUID()}`,kind:'REVERSAL',reversalOfId:id,departmentId:original.departmentId,businessDate:date,periodId:p.id,sourceFactKey:randomUUID(),sourceDocumentId:original.sourceDocumentId,reason:input.reason,createdById:actor.id,lines:{create:original.lines.map(l=>({lineNo:l.lineNo,fromBalanceId:l.toBalanceId,toBalanceId:l.fromBalanceId,quantity:l.quantity,transactionQuantity:l.transactionQuantity,unitCode:l.unitCode,conversionVersion:l.conversionVersion,factorNumerator:l.factorNumerator,factorDenominator:l.factorDenominator}))}}});
  },(tx,actor)=>this.doc(tx,actor,id,'inventory.reverse'));}
  reservations(req:AuthRequest){return this.core.run(req,'inventory.read',async(tx,actor)=>{
    const rows=await tx.stockReservation.findMany({where:{balance:{location:{warehouse:this.core.scope(actor,'inventory.read')}}},include:{balance:{include:balances},events:true},take:200,orderBy:{id:'desc'}});
    return rows.map(r=>({...r,remaining:r.quantity.minus(r.consumedQuantity).minus(r.releasedQuantity).toString()}));
  });}
  reserve(req:AuthRequest,raw:unknown){const input=reserveInput.parse(raw);return this.mutation(req,'inventory.reserve',input,'inventory.reserved',async(tx,actor)=>{
    const b=await tx.stockBalance.findUnique({where:{id:input.balanceId},include:{location:true}});if(!b)throw new NotFoundException('库存不存在');await this.core.warehouse(tx,actor,b.location.warehouseId,'inventory.reserve');await this.source(tx,actor,input.sourceDocumentId);
    if(b.quality!=='RELEASED'||b.onHand.minus(b.reserved).lt(input.quantity))throw new ConflictException('可用库存不足或未放行');
    const r=await tx.stockReservation.create({data:{businessKey:input.requestKey,balanceId:b.id,sourceDocumentId:input.sourceDocumentId,quantity:input.quantity}});
    await tx.reservationEvent.create({data:{reservationId:r.id,kind:'RESERVE',quantity:input.quantity,actorId:actor.id,reason:input.note}});await this.event(tx,`reserve:${r.id}`,'inventory.reserved',{reservationId:r.id});return r;
  });}
  release(req:AuthRequest,id:string,raw:unknown){const input=releaseInput.parse(raw);return this.mutation(req,'inventory.reserve',input,`inventory.reservation.released:${id}`,async(tx,actor)=>{
    const r=await tx.stockReservation.findUniqueOrThrow({where:{id}});if(r.businessKey.startsWith('delivery:'))throw new ConflictException('交付拣货占用请通过交付退回修改或取消释放');if(r.revision!==input.revision||r.quantity.minus(r.consumedQuantity).minus(r.releasedQuantity).lt(input.quantity))throw new ConflictException('预留版本或剩余量不足');
    const result=await tx.stockReservation.update({where:{id},data:{releasedQuantity:r.releasedQuantity.plus(input.quantity),revision:{increment:1}}});await tx.reservationEvent.create({data:{reservationId:id,kind:'RELEASE',quantity:input.quantity,actorId:actor.id,reason:input.note}});await this.event(tx,`release:${id}:${input.requestKey}`,'inventory.reservation.released',{reservationId:id});return result;
  },async(tx,actor)=>{const r=await tx.stockReservation.findUnique({where:{id},include:{balance:{include:{location:true}}}});if(!r)throw new NotFoundException('预留不存在');await this.core.warehouse(tx,actor,r.balance.location.warehouseId,'inventory.reserve');});}
}
