import {ConflictException} from '@nestjs/common';
import {Prisma} from '@prisma/client';
import { qualificationFields } from '../training/qualification-gate';
import {effectiveBom} from '../plm/effective-bom';
export async function bindRouting(tx:Prisma.TransactionClient,workId:string,actorId:string,routingId?:string){
 const w=await tx.businessDocument.findUniqueOrThrow({where:{id:workId},include:{productVersion:true}});
 if(w.kind!=='WORK_ORDER'||w.status!=='DRAFT'||!w.bomRevisionId||!w.productVersionId||!w.startDate||!w.plannedQuantity)throw new ConflictException('仅可为有批准BOM的工单草稿固定路线');
 // MRP conversion already pins a reviewed route in the same creation transaction.
 // Releasing that draft reuses the snapshot and must not create a second execution.
 if(w.planningOrderId){
  const plan=await tx.plannedOrder.findUniqueOrThrow({where:{id:w.planningOrderId}}),existing=await tx.productionExecution.findUnique({where:{workOrderId:w.id}});
  if(existing){if(!['APPROVED','CONVERTED'].includes(plan.status)||existing.bomRevisionId!==plan.bomRevisionId||existing.routingVersionId!==plan.routingVersionId||routingId&&routingId!==existing.routingVersionId)throw new ConflictException('MRP固定的BOM/路线不可更换');await effectiveBom(tx,w.productVersionId,w.startDate,w.bomRevisionId);return existing;}
 }
 // Prisma DATE is represented at UTC midnight. Next Shanghai midnight is 16:00Z
 // on that date; never use the Windows/PostgreSQL host timezone for this boundary.
 const matches=await tx.routingVersion.findMany({where:{...(routingId?{id:routingId}:{}),departmentId:w.departmentId,productVersionId:w.productVersionId,status:'APPROVED',effectiveFrom:{lte:w.startDate},approvedAt:{lt:new Date(w.startDate.getTime()+16*60*60*1000)},OR:[{effectiveTo:null},{effectiveTo:{gt:w.startDate}}]},include:{mes_RoutingStep_routingVersion:{orderBy:{position:'asc'},include:{trainingRequirement:qualificationFields}}},take:2});
 if(!matches.length&&!routingId)return null; // Explicit compatibility for the existing work-order reporting protocol.
 if(matches.length!==1)throw new ConflictException('请明确选择计划开工日有效的已批准路线版本，不自动取最新版本');
 const r=matches[0];if(!r.mes_RoutingStep_routingVersion.length)throw new ConflictException('路线没有工序');
 if(await tx.employeeTask.count({where:{workOrderId:w.id}})||await tx.productionExecution.count({where:{workOrderId:w.id}}))throw new ConflictException('工单已有派工或执行口径，不可重复固定路线或混用报工');
 await effectiveBom(tx,w.productVersionId,w.startDate,w.bomRevisionId);
 const bom=await tx.bomRevision.findUniqueOrThrow({where:{id:w.bomRevisionId},include:{lines:{include:{componentVersion:{select:{id:true,name:true,version:true,unit:true}}}}}});
 const e=await tx.productionExecution.create({data:{workOrderId:w.id,routingVersionId:r.id,bomRevisionId:bom.id,productVersionId:w.productVersionId,departmentId:w.departmentId,createdById:actorId,plannedQuantity:w.plannedQuantity,unitSnapshot:w.productVersion!.unit,snapshot:JSON.parse(JSON.stringify({productVersionId:w.productVersionId,plannedQuantity:w.plannedQuantity,routing:{id:r.id,code:r.code,version:r.version,steps:r.mes_RoutingStep_routingVersion},bom:{id:bom.id,version:bom.version,lines:bom.lines}})),mes_WorkOrderOperation_execution:{create:r.mes_RoutingStep_routingVersion.map(s=>({routingStepId:s.id,position:s.position,code:s.code,name:s.name,workCenter:s.workCenter,instructions:s.instructions,assigneeId:w.responsibleId}))}}});
 await tx.productionEvent.create({data:{eventKey:'production.bound:'+e.id,eventType:'production.bound',executionId:e.id,actorId,snapshot:{workOrderId:w.id,routingVersionId:r.id,bomRevisionId:bom.id}}});return e;
}
