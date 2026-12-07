import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHmac, randomUUID } from 'node:crypto';
import { AuthRequest, Principal, scopeFor } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import * as v from './validation';

export const assetPermissions = { read:'finance.asset.read', write:'finance.asset.write', review:'finance.asset.review' } as const;
const p = assetPermissions;
type Tx = Prisma.TransactionClient;
type Result = { id:string; revision?:number; status?:string };
const serial = (prefix:string) => prefix + '-' + randomUUID();
const date = (value:Date) => value.toISOString().slice(0,10);
const D = Prisma.Decimal.clone({ precision:48 });
const assetDetails = {
  rule: true, department: { select:{ name:true } }, custodian: { select:{ name:true } },
  equipment: { select:{ code:true,name:true } },
} as const;

@Injectable()
export class AssetsService {
  constructor(private readonly core:InventoryService) {}

  private scope(actor:Principal, permission:string) {
    const scope=scopeFor(actor,permission);
    if (scope==='ALL') return {};
    if (scope==='DEPARTMENT') return { departmentId:actor.employee.departmentId };
    throw new ForbiddenException('资产需要全公司或部门账套权限');
  }

  private async book(tx:Tx, actor:Principal, permission:string, id:string) {
    const row=await tx.accountingBook.findFirst({ where:{ id, mode:'SIMULATION', ...this.scope(actor,permission) } });
    if(!row) throw new NotFoundException('模拟账套不在授权范围');
    return row;
  }

  private command(req:AuthRequest, permission:string, op:string, input:{requestKey:string},
    run:(tx:Tx,actor:Principal)=>Promise<Result & {bookId:string}>) {
    return this.core.run(req,permission,async(tx,actor)=>{
      const session=await tx.session.findUniqueOrThrow({ where:{id:req.sessionId!},select:{tokenHash:true} });
      const where={ actorId_requestKey:{ actorId:actor.id,requestKey:input.requestKey } };
      const digest=createHmac('sha256',session.tokenHash).update(JSON.stringify([op,input])).digest('hex');
      const old=await tx.assetMutation.findUnique({where});
      if(old){
        await this.book(tx,actor,permission,old.bookId);
        if(old.fingerprint!==digest) throw new ConflictException('请求编号已用于其他操作或会话');
        return { id:old.targetId,status:old.status,revision:old.revision };
      }
      const {id,bookId,status='RECORDED',revision=1}=await run(tx,actor);
      await tx.assetMutation.create({data:{actorId:actor.id,requestKey:input.requestKey,fingerprint:digest,bookId,targetId:id,status,revision}});
      await tx.auditLog.create({data:{actorId:actor.id,targetId:id,action:'asset.'+op.split(':')[0],outcome:'SUCCESS',details:{ revision,status }}});
      return {id,status,revision};
    });
  }

  options(req:AuthRequest) {
    return this.core.run(req,p.read,async(tx,actor)=>{
      const scope=this.scope(actor,p.read);
      const books=await tx.accountingBook.findMany({where:{mode:'SIMULATION',...scope},select:{id:true,name:true},take:200});
      const bookId={in:books.map(row=>row.id)};
      return {
        books,
        rules:await tx.assetRule.findMany({where:{bookId},orderBy:{effectiveOn:'desc'},take:250}),
        periods:await tx.accountingPeriod.findMany({where:{bookId,status:'OPEN'},orderBy:{startsOn:'asc'},take:250}),
        departments:await tx.department.findMany({where:{active:true,id:scope.departmentId},select:{id:true,name:true},take:200}),
        employees:await tx.employee.findMany({where:{active:true,...scope},select:{id:true,name:true,departmentId:true},take:250}),
        equipment:scopeFor(actor,'equipment.read')&&scopeFor(actor,'equipment.read')!=='SELF' ?
          await tx.equipment.findMany({where:{ status:'ACTIVE',fixedAsset:null,workCenter:scopeFor(actor,'equipment.read')==='ALL'?scope:{departmentId:actor.employee.departmentId}},
            select:{id:true,name:true,workCenter:{select:{departmentId:true}}},take:250}) : [],
      };
    });
  }

  cards(req:AuthRequest,query:unknown) {
    const q=v.list.parse(query);
    return this.core.run(req,p.read,async(tx,actor)=>{
      await this.book(tx,actor,p.read,q.bookId);
      const where={bookId:q.bookId,...(q.q&&{OR:[{name:{contains:q.q}},{code:{contains:q.q}}]})};
      return {items:await tx.fixedAsset.findMany({where,include:assetDetails,orderBy:[{createdAt:'desc'},{id:'desc'}],take:15,skip:(q.page-1)*15}),
        total:await tx.fixedAsset.count({where}),pageSize:15};
    });
  }

  detail(req:AuthRequest,id:string) {
    return this.core.run(req,p.read,async(tx,actor)=>{
      const row=await this.asset(tx,actor,p.read,id);
      return tx.fixedAsset.findUniqueOrThrow({where:{id:row.id},include:{...assetDetails,
        actions:{include:{department:{select:{name:true}},custodian:{select:{name:true}}},orderBy:[{businessDate:'desc'},{createdAt:'desc'}],take:100},
        depreciation:{include:{period:{select:{code:true,status:true}}},orderBy:{ordinal:'asc'},take:600},
      }});
    });
  }

  rule(req:AuthRequest,raw:unknown) {
    const i=v.rule.parse(raw);
    return this.command(req,p.write,'rule.create',i,async(tx,actor)=>{
      await this.book(tx,actor,p.write,i.bookId);
      return tx.assetRule.create({data:{bookId:i.bookId,code:serial('DEP-RULE'),title:i.title,months:i.months,residualRate:i.residualRate,
        effectiveOn:new Date(i.effectiveOn),createdById:actor.id}});
    });
  }

  private async custodian(tx:Tx,actor:Principal,departmentId:string,custodianId:string,permission:string=p.write) {
    const scope=this.scope(actor,permission);
    if(scope.departmentId&&scope.departmentId!==departmentId) throw new ForbiddenException('跨部门保管须获全公司授权');
    if(!await tx.employee.findFirst({where:{id:custodianId,departmentId,active:true,department:{active:true}},select:{id:true}}))
      throw new NotFoundException('保管人须为目标部门在职员工');
  }

  card(req:AuthRequest,raw:unknown) {
    const i=v.card.parse(raw);
    return this.command(req,p.write,'card.create',i,async(tx,actor)=>{
      await this.book(tx,actor,p.write,i.bookId);
      await this.custodian(tx,actor,i.departmentId,i.custodianId);
      if(!await tx.assetRule.findFirst({where:{id:i.ruleId,bookId:i.bookId}})) throw new NotFoundException('请选账套内折旧规则');
      if(i.equipmentId){
        const scope=scopeFor(actor,'equipment.read');
        if(!(scope==='ALL'||scope==='DEPARTMENT'&&actor.employee.departmentId===i.departmentId))
          throw new ForbiddenException('缺少设备来源查询权限');
        if(!await tx.equipment.findFirst({where:{id:i.equipmentId,status:'ACTIVE',workCenter:{departmentId:i.departmentId}}}))
          throw new NotFoundException('设备来源与保管部门不符');
      }
      const { requestKey,...fields }=i;
      void requestKey;
      return tx.fixedAsset.create({data:{...fields,code:serial('ASSET'),createdById:actor.id}});
    });
  }

  private async asset(tx:Tx,actor:Principal,permission:string,id:string) {
    const row=await tx.fixedAsset.findUnique({where:{id},include:{rule:true}});
    if(!row) throw new NotFoundException('资产卡片不存在');
    await this.book(tx,actor,permission,row.bookId);
    return row;
  }

  action(req:AuthRequest,id:string,kind:string,raw:unknown) {
    const i=v.action.parse(raw);
    const permission=['accept','dispose'].includes(kind)?p.review:p.write;
    return this.command(req,permission,'card.'+kind+':'+id,i,async(tx,actor)=>{
      const row=await this.asset(tx,actor,permission,id);
      if(row.revision!==i.revision) throw new ConflictException('卡片版本已变化');
      const businessDateValue=new Date(i.businessDate);
      const last=await tx.assetAction.findFirst({where:{assetId:id},orderBy:{businessDate:'desc'}});
      if(i.businessDate>businessDate()||last&&businessDateValue<last.businessDate)throw new ConflictException('日期不能晚于今日或早于已登记历史');
      let data:Prisma.FixedAssetUncheckedUpdateInput={revision:{increment:1}};
      if(kind==='accept'&&row.status==='DRAFT'){
        if(row.createdById===actor.id) throw new ForbiddenException('资产建档人不能验收本人卡片');
        await this.custodian(tx,actor,row.departmentId,row.custodianId,p.review);
        if(businessDateValue<row.rule.effectiveOn) throw new ConflictException('验收日期早于折旧规则生效');
        data={...data,status:'ACTIVE',acceptedOn:businessDateValue};
      }else if(kind==='transfer'&&row.status==='ACTIVE'&&i.departmentId&&i.custodianId){
        await this.custodian(tx,actor,i.departmentId,i.custodianId);
        data={...data,departmentId:i.departmentId,custodianId:i.custodianId};
      }else if(kind==='dispose'&&row.status==='ACTIVE'){
        const lastPeriod=await tx.assetDepreciation.findFirst({where:{assetId:id},include:{period:true},orderBy:{ordinal:'desc'}});
        if(lastPeriod&&businessDateValue<=lastPeriod.period.endsOn) throw new ConflictException('处置日期必须晚于已计提期间');
        data={...data,status:'DISPOSED',disposedOn:businessDateValue};
      }else if(!['count_found','count_difference'].includes(kind)||row.status!=='ACTIVE'){
        throw new ConflictException('卡片状态或操作内容不允许办理');
      }
      const updated=await tx.fixedAsset.update({where:{id},data});
      await tx.assetAction.create({data:{assetId:id,actorId:actor.id,kind:kind.toUpperCase(),businessDate:businessDateValue,
        departmentId:updated.departmentId,custodianId:updated.custodianId,note:i.note}});
      return updated;
    });
  }

  depreciate(req:AuthRequest,id:string,raw:unknown) {
    const i=v.calculate.parse(raw);
    return this.command(req,p.write,'depreciation.calculate:'+id,i,async(tx,actor)=>{
      const asset=await this.asset(tx,actor,p.write,id);
      const period=await tx.accountingPeriod.findFirst({where:{id:i.periodId,bookId:asset.bookId,status:'OPEN'}});
      if(!period||!asset.acceptedOn) throw new ConflictException('需要已验收资产和同账套开放期间');
      const start=period.startsOn;
      const end=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0));
      if(start.getUTCDate()!==1||date(period.endsOn)!==date(end)||date(end)>businessDate()||asset.disposedOn&&asset.disposedOn<=end)
        throw new ConflictException('只可计提已届满的完整自然月，且整月早于处置日');
      const accepted=asset.acceptedOn;
      const ordinal=(start.getUTCFullYear()-accepted.getUTCFullYear())*12+start.getUTCMonth()-accepted.getUTCMonth();
      if(ordinal<1||ordinal>asset.rule.months) throw new ConflictException('期间不在验收次月起的折旧年限内');
      const prior=await tx.assetDepreciation.findMany({where:{assetId:id},select:{ordinal:true,amount:true,status:true}});
      if(prior.length!==ordinal-1||prior.some(row=>row.status!=='REVIEWED')) throw new ConflictException('期间重复或前序折旧尚未复核');
      const original=new D(asset.originalValue.toString());
      const residual=original.mul(asset.rule.residualRate.toString()).div(100).toDecimalPlaces(2,D.ROUND_HALF_UP);
      const base=original.sub(residual);
      const remaining=base.sub(prior.reduce((sum,row)=>sum.add(row.amount.toString()),new D(0)));
      const normal=base.div(asset.rule.months).toDecimalPlaces(2,D.ROUND_HALF_UP);
      const amount=ordinal===asset.rule.months||normal.gt(remaining)?remaining:normal;
      const row=await tx.assetDepreciation.create({data:{assetId:id,periodId:period.id,ordinal,amount:amount.toFixed(2),createdById:actor.id}});
      return {...row,bookId:asset.bookId};
    });
  }

  review(req:AuthRequest,id:string,raw:unknown) {
    const i=v.review.parse(raw);
    return this.command(req,p.review,'depreciation.review:'+id,i,async(tx,actor)=>{
      const row=await tx.assetDepreciation.findUnique({where:{id},include:{period:true}});
      if(!row) throw new NotFoundException('折旧记录不存在');
      const asset=await this.asset(tx,actor,p.review,row.assetId);
      if(row.createdById===actor.id) throw new ForbiddenException('计算人不能复核本人折旧');
      if(row.status!=='CALCULATED'||row.revision!==i.revision||row.period.status!=='OPEN')
        throw new ConflictException('折旧版本已变化或期间已锁定');
      const updated=await tx.assetDepreciation.update({where:{id},data:{status:'REVIEWED',reviewedById:actor.id,revision:{increment:1}}});
      return {...updated,bookId:asset.bookId};
    });
  }
}
