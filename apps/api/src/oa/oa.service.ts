import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { businessDate } from '@factoryos/shared';
import { createHash, randomUUID } from 'node:crypto';
import { BusinessService } from '../business/business.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { InventoryService } from '../inventory/inventory.service';
import { WorkplaceService } from '../workplace/workplace.service';
import { oaPermissions as p } from './permissions';
import * as v from './validation';

type Tx = Prisma.TransactionClient;
type Source = 'sales'|'works'|'tasks';
type Ref = { id:string; kind:Source };
type Result = {id:string;followUpId:string;revision:number;status:string};
const selectSource={id:true,departmentId:true,code:true,title:true,status:true} as const;
const followInclude={owner:{select:{id:true,employee:{select:{name:true}}}}, document:{select:{...selectSource,kind:true}},task:{select:selectSource}} as const;
const steps={steps:{include:{reviewer:{select:{employee:{select:{name:true}}}},
  actedBy:{select:{employee:{select:{name:true}}}},delegations:{select:{id:true,delegateId:true,startsOn:true,endsOn:true,revokedAt:true,revision:true}}},
  orderBy:[{stage:'asc' as const},{id:'asc' as const}]}};
const serial=(prefix:string)=>prefix+'-'+randomUUID();
const nowDate=()=>new Date(businessDate());
const ref=(row:{taskId:string|null;documentId:string|null;document?:{kind:string}|null}):Ref =>
  row.taskId?{kind:'tasks',id:row.taskId}:{kind:row.document?.kind==='SALES_ORDER'?'sales':'works',id:row.documentId!};

@Injectable()
export class OaService {
  constructor(private readonly core:InventoryService,private readonly business:BusinessService,private readonly work:WorkplaceService){}

  private scoped(actor:Principal,permission:string){
    const scope=scopeFor(actor,permission);
    if(!scope)throw new ForbiddenException('没有 OA 权限');
    return scope==='ALL'?{}:{departmentId:actor.employee.departmentId};
  }

  private async source(tx:Tx,actor:Principal,source:Ref,q=''){
    const match={id:source.id||undefined,...(q&&{OR:[{code:{contains:q}},{title:{contains:q}}]})};
    if(source.kind==='tasks'){
      return tx.employeeTask.findMany({where:{AND:[match,this.work.taskScope(actor)]},select:selectSource,orderBy:{code:'asc'},take:60});
    }
    const type=source.kind==='sales'?'SALES_ORDER':'WORK_ORDER';
    const permission=source.kind==='sales'?'sales.read':'work.read';
    return tx.businessDocument.findMany({where:{kind:type,AND:[match,this.business.scope(actor,permission)]},select:selectSource,orderBy:{code:'asc'},take:60});
  }

  private async visibleSource(tx:Tx,actor:Principal,source:Ref){
    const row=(await this.source(tx,actor,source))[0];
    if(!row)throw new NotFoundException('源单据不存在或无权访问');
    return row;
  }

  private async participant(tx:Tx,id:string,departmentId:string,permission:string,source:Ref){
    const user=await tx.user.findFirst({where:{id,enabled:true,mustChangePassword:false,employee:{active:true,departmentId,department:{active:true}}},include:userInclude});
    if(!user||!scopeFor(user,p.read)||!scopeFor(user,permission)) throw new ForbiddenException('参与人须启用且具备对应 OA 权限');
    await this.visibleSource(tx,user,source);
    return user;
  }

  private async followRow(tx:Tx,actor:Principal,permission:string,id:string){
    const row=await tx.oaFollowUp.findFirst({where:{id,...this.scoped(actor,permission)},include:{document:{select:{kind:true}}}});
    if(!row)throw new NotFoundException('跟进不存在或不在授权部门');
    await this.visibleSource(tx,actor,ref(row));
    if(scopeFor(actor,permission)==='SELF'&&row.ownerId!==actor.id&&row.createdById!==actor.id&&
      !await tx.oaApprovalStep.count({where:{approval:{followUpId:id},OR:[{reviewerId:actor.id},{actedById:actor.id},
        {delegations:{some:{delegateId:actor.id,revokedAt:null,startsOn:{lte:nowDate()},endsOn:{gte:nowDate()}}}}]}}))
      throw new NotFoundException('仅可查看本人参与的跟进');
    return row;
  }

  private command(req:AuthRequest,permission:string,operation:string,input:{requestKey:string},run:(tx:Tx,actor:Principal)=>Promise<Result>){
    return this.core.run(req,permission,async(tx,actor)=>{
      if(!scopeFor(actor,p.read))throw new ForbiddenException('需要 OA 读取权限');
      const fingerprint=createHash('sha256').update(JSON.stringify([operation,input])).digest('hex');
      const where={actorId_requestKey:{actorId:actor.id,requestKey:input.requestKey}};
      const old=await tx.oaMutation.findUnique({where});
      if(old){
        await this.followRow(tx,actor,permission,old.followUpId);
        if(old.fingerprint!==fingerprint)throw new ConflictException('请求编号已用于其他操作');
        return {id:old.targetId,revision:old.revision,status:old.status};
      }
      const row=await run(tx,actor);
      await tx.oaMutation.create({data:{actorId:actor.id,requestKey:input.requestKey,fingerprint,followUpId:row.followUpId,
        targetId:row.id,revision:row.revision,status:row.status}});
      await tx.auditLog.create({data:{actorId:actor.id,targetId:row.id,action:'oa.'+operation.split(':')[0],outcome:'SUCCESS',
        details:{followUpId:row.followUpId,status:row.status,revision:row.revision}}});
      return {id:row.id,revision:row.revision,status:row.status};
    });
  }

  sources(req:AuthRequest,raw:unknown){
    const i=v.querySources.parse(raw);
    return this.core.run(req,p.read,(tx,actor)=>this.source(tx,actor,{kind:i.kind,id:''},i.q));
  }

  users(req:AuthRequest,id:string){
    return this.core.run(req,p.read,async(tx,actor)=>{
      const row=await this.followRow(tx,actor,p.read,id);
      if(row.createdById!==actor.id&&row.ownerId!==actor.id&&!scopeFor(actor,p.review))throw new ForbiddenException('无权选择办理人');
      return this.people(tx,ref(row),row.departmentId,p.review);
    });
  }

  owners(req:AuthRequest,raw:unknown){
    const i=v.querySources.extend({id:v.follow.shape.sourceId}).omit({q:true}).parse(raw);
    return this.core.run(req,p.manage,async(tx,actor)=>{
      const source={kind:i.kind,id:i.id};
      const row=await this.visibleSource(tx,actor,source);
      if(this.scoped(actor,p.manage).departmentId&&actor.employee.departmentId!==row.departmentId)throw new ForbiddenException('跟进超出部门范围');
      return this.people(tx,source,row.departmentId,p.manage);
    });
  }

  private async people(tx:Tx,source:Ref,departmentId:string,permission:string){
    const users=await tx.user.findMany({where:{enabled:true,mustChangePassword:false,employee:{departmentId,active:true,department:{active:true}}},
      include:userInclude,orderBy:{id:'asc'},take:250});
    const items=[];
    for(const user of users){
      if(!scopeFor(user,p.read)||!scopeFor(user,permission))continue;
      try{
        if((await this.source(tx,user,source)).length)items.push({id:user.id,name:user.employee.name});
      }catch(e){if(!(e instanceof ForbiddenException))throw e;}
    }
    return items;
  }

  follow(req:AuthRequest,raw:unknown){
    const i=v.follow.parse(raw);
    return this.command(req,p.manage,'follow.create',i,async(tx,actor)=>{
      const source={kind:i.kind,id:i.sourceId};
      const row=await this.visibleSource(tx,actor,source);
      const dept=this.scoped(actor,p.manage).departmentId;
      if(dept&&row.departmentId!==dept)throw new ForbiddenException('跟进超出部门范围');
      if(i.dueOn<businessDate())throw new ConflictException('跟进期限不能早于今日');
      await this.participant(tx,i.ownerId,row.departmentId,p.manage,source);
      const result=await tx.oaFollowUp.create({data:{code:serial('FOLLOW'),departmentId:row.departmentId,
        documentId:i.kind==='tasks'?null:row.id,taskId:i.kind==='tasks'?row.id:null,dueOn:new Date(i.dueOn),
        title:i.title,ownerId:i.ownerId,createdById:actor.id}});
      return {...result,followUpId:result.id};
    });
  }

  list(req:AuthRequest,raw:unknown){
    const i=v.list.parse(raw);
    return this.core.run(req,p.read,async(tx,actor)=>{
      const sourceWhere:Prisma.OaFollowUpWhereInput[]=[];
      if(scopeFor(actor,'sales.read'))sourceWhere.push({document:{kind:'SALES_ORDER',...this.business.scope(actor,'sales.read')}});
      if(scopeFor(actor,'work.read'))sourceWhere.push({document:{kind:'WORK_ORDER',...this.business.scope(actor,'work.read')}});
      if(scopeFor(actor,'task.read'))sourceWhere.push({task:this.work.taskScope(actor)});
      const where:Prisma.OaFollowUpWhereInput={...this.scoped(actor,p.read),AND:[{OR:sourceWhere},
        ...(i.q?[{OR:[{code:{contains:i.q}},{title:{contains:i.q}}]}]:[]),
        ...(scopeFor(actor,p.read)==='SELF'?[{OR:[{createdById:actor.id},{ownerId:actor.id},
          {requests:{some:{steps:{some:{OR:[{reviewerId:actor.id},{actedById:actor.id},{delegations:{some:{delegateId:actor.id,revokedAt:null,
            startsOn:{lte:nowDate()},endsOn:{gte:nowDate()}}}}]}}}}}]}]:[])]};
      return {items:await tx.oaFollowUp.findMany({where,include:followInclude,orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(i.page-1)*15,take:15}),
        total:await tx.oaFollowUp.count({where}),pageSize:15};
    });
  }

  detail(req:AuthRequest,id:string){
    return this.core.run(req,p.read,async(tx,actor)=>{
      await this.followRow(tx,actor,p.read,id);
      return tx.oaFollowUp.findUniqueOrThrow({where:{id},include:{...followInclude,
        requests:{include:steps,orderBy:[{createdAt:'desc'},{id:'asc'}],take:20}}});
    });
  }

  submit(req:AuthRequest,id:string,raw:unknown){
    const i=v.submit.parse(raw);
    return this.command(req,p.manage,'approval.submit:'+id,i,async(tx,actor)=>{
      const row=await this.followRow(tx,actor,p.manage,id);
      if(actor.id!==row.createdById&&actor.id!==row.ownerId)throw new ForbiddenException('仅跟进发起人或负责人可提交');
      if(row.revision!==i.revision||!['OPEN','REJECTED'].includes(row.status))throw new ConflictException('跟进状态或版本变化');
      const ids=i.stages.flatMap(stage=>stage.reviewerIds);
      if(new Set(ids).size!==ids.length||ids.includes(actor.id)||ids.includes(row.createdById)||ids.includes(row.ownerId))
        throw new ConflictException('审批人不能重复、也不能是发起人或负责人');
      if(i.stages.some((stage,index)=>stage.dueOn>row.dueOn.toISOString().slice(0,10)||index>0&&stage.dueOn<i.stages[index-1].dueOn))
        throw new ConflictException('各阶段期限须由早到晚，且不晚于跟进截止日');
      for(const reviewer of ids)await this.participant(tx,reviewer,row.departmentId,p.review,ref(row));
      const result=await tx.oaApproval.create({data:{code:serial('OA'),followUpId:id,createdById:actor.id,note:i.note,
        steps:{create:i.stages.flatMap((stage,index)=>stage.reviewerIds.map(reviewerId=>({reviewerId,stage:index+1,dueOn:new Date(stage.dueOn)})))}}});
      await tx.oaFollowUp.update({where:{id},data:{status:'REVIEW',revision:{increment:1}}});
      return result;
    });
  }

  private async approval(tx:Tx,actor:Principal,permission:string,id:string){
    const request=await tx.oaApproval.findUnique({where:{id},include:{steps:true}});
    if(!request)throw new NotFoundException('审批不存在');
    const follow=await this.followRow(tx,actor,permission,request.followUpId);
    return {request,follow};
  }

  private activeStage(rows:{stage:number;status:string}[]){
    return Math.min(...rows.filter(row=>row.status==='PENDING').map(row=>row.stage));
  }

  decide(req:AuthRequest,id:string,raw:unknown){
    const i=v.decide.parse(raw);
    return this.command(req,p.review,'approval.decide:'+id,i,async(tx,actor)=>{
      const {request,follow}=await this.approval(tx,actor,p.review,id);
      const step=request.steps.find(row=>row.id===i.stepId);
      if(request.status!=='PENDING'||request.revision!==i.revision||!step||step.status!=='PENDING'||this.activeStage(request.steps)!==step.stage)
        throw new ConflictException('审批版本、步骤或顺序已变化');
      if([request.createdById,follow.createdById,follow.ownerId].includes(actor.id)||
        request.steps.some(row=>row.actedById===actor.id))throw new ForbiddenException('同案不得重复审批或审批本人事项');
      const own=step.reviewerId===actor.id;
      const delegation=own?null:await tx.oaDelegation.findFirst({where:{stepId:step.id,delegateId:actor.id,revokedAt:null,
        startsOn:{lte:nowDate()},endsOn:{gte:nowDate()}}});
      if(!own){
        if(!delegation||request.steps.some(row=>row.reviewerId===actor.id))throw new ForbiddenException('没有此步骤的有效代理权限');
        await this.participant(tx,step.reviewerId,follow.departmentId,p.review,ref(follow));
      }
      await tx.oaApprovalStep.update({where:{id:step.id},data:{status:i.approve?'APPROVED':'REJECTED',actedById:actor.id,
        delegationId:delegation?.id,note:i.note,actedAt:new Date()}});
      const status=!i.approve?'REJECTED':request.steps.every(row=>row.id===step.id||row.status==='APPROVED')?'APPROVED':'PENDING';
      const next=await tx.oaApproval.update({where:{id},data:{status,revision:{increment:1}}});
      if(status!=='PENDING')await tx.oaFollowUp.update({where:{id:follow.id},data:{status,revision:{increment:1}}});
      return next;
    });
  }

  delegate(req:AuthRequest,id:string,raw:unknown){
    const i=v.delegate.parse(raw);
    return this.command(req,p.review,'approval.delegate:'+id,i,async(tx,actor)=>{
      const {request,follow}=await this.approval(tx,actor,p.review,id);
      const step=request.steps.find(row=>row.id===i.stepId);
      if(request.status!=='PENDING'||request.revision!==i.revision||!step||step.status!=='PENDING')throw new ConflictException('步骤已完成或版本改变');
      if(step.reviewerId!==actor.id||[request.createdById,follow.createdById,follow.ownerId].includes(i.delegateId)||
        request.steps.some(row=>row.reviewerId===i.delegateId||row.actedById===i.delegateId))
        throw new ForbiddenException('仅原审核人可设置其他具备资格人员为代理');
      if(i.startsOn<businessDate()||i.startsOn>i.endsOn||Date.parse(i.endsOn)-Date.parse(i.startsOn)>30*86400000)
        throw new ConflictException('代理日期须有效，长度最多 31 天');
      await this.participant(tx,i.delegateId,follow.departmentId,p.review,ref(follow));
      if(await tx.oaDelegation.count({where:{stepId:step.id,revokedAt:null,endsOn:{gte:new Date(i.startsOn)},startsOn:{lte:new Date(i.endsOn)}}}))
        throw new ConflictException('步骤已有重叠的代理期限');
      const delegation=await tx.oaDelegation.create({data:{stepId:step.id,delegateId:i.delegateId,startsOn:new Date(i.startsOn),endsOn:new Date(i.endsOn)}});
      return {...delegation,followUpId:follow.id,status:'DELEGATED'};
    });
  }

  revoke(req:AuthRequest,id:string,raw:unknown){
    const i=v.revoke.parse(raw);
    return this.command(req,p.review,'delegation.revoke:'+id,i,async(tx,actor)=>{
      const row=await tx.oaDelegation.findUnique({where:{id},include:{step:{include:{approval:true}}}});
      if(!row)throw new NotFoundException('代理不存在');
      const follow=await this.followRow(tx,actor,p.review,row.step.approval.followUpId);
      if(row.step.reviewerId!==actor.id)throw new ForbiddenException('仅原审核人可撤销代理');
      if(row.revokedAt||row.revision!==i.revision||row.step.status!=='PENDING'||row.step.approval.status!=='PENDING')throw new ConflictException('代理已变化');
      const next=await tx.oaDelegation.update({where:{id},data:{revokedAt:new Date(),revision:{increment:1}}});
      return {...next,followUpId:follow.id,status:'REVOKED'};
    });
  }

  remind(req:AuthRequest,id:string,raw:unknown){
    const i=v.remind.parse(raw);
    return this.command(req,p.manage,'approval.escalate:'+id,i,async(tx,actor)=>{
      const {request,follow}=await this.approval(tx,actor,p.manage,id);
      if(follow.ownerId!==actor.id&&follow.createdById!==actor.id)throw new ForbiddenException('仅跟进负责人或创建人可运行升级检查');
      if(request.revision!==i.revision||request.status!=='PENDING')throw new ConflictException('审批已变化或已完成');
      await this.participant(tx,follow.ownerId,follow.departmentId,p.manage,ref(follow));
      const stage=this.activeStage(request.steps);
      const late=request.steps.filter(step=>step.stage===stage&&step.status==='PENDING'&&step.dueOn<nowDate());
      if(!late.length)throw new ConflictException('当前审批阶段无逾期事项');
      await tx.oaReminder.createMany({data:late.map(step=>({stepId:step.id,recipientId:follow.ownerId})),skipDuplicates:true});
      return {...request,status:'REMINDED'};
    });
  }

  inbox(req:AuthRequest){
    return this.core.run(req,p.read,async(tx,actor)=>{
      const rows=await tx.oaReminder.findMany({where:{recipientId:actor.id},include:{step:{include:{approval:{select:{id:true,followUpId:true}}}}},
        orderBy:{createdAt:'desc'},take:80});
      const result=[];
      for(const row of rows){
        try{
          const follow=await this.followRow(tx,actor,p.read,row.step.approval.followUpId);
          result.push({id:row.id,title:follow.title,followUpId:follow.id,readAt:row.readAt,createdAt:row.createdAt});
        }catch(e){if(!(e instanceof ForbiddenException||e instanceof NotFoundException))throw e;}
      }
      return result;
    });
  }

  acknowledge(req:AuthRequest,id:string,raw:unknown){
    const i=v.acknowledge.parse(raw);
    return this.command(req,p.read,'reminder.read:'+id,i,async(tx,actor)=>{
      const row=await tx.oaReminder.findFirst({where:{id,recipientId:actor.id},include:{step:{include:{approval:true}}}});
      if(!row)throw new NotFoundException('提醒不存在');
      const follow=await this.followRow(tx,actor,p.read,row.step.approval.followUpId);
      if(!row.readAt)await tx.oaReminder.update({where:{id},data:{readAt:new Date()}});
      return {id,followUpId:follow.id,revision:1,status:'READ'};
    });
  }
}
