import{hasSensitiveRole}from'../iam/sensitive-policy';
import{Prisma,PrismaClient}from'@prisma/client';
import{businessDate}from'@factoryos/shared';
type Tx=Prisma.TransactionClient;
async function revoke(tx:Tx,employeeId:string){const u=await tx.user.findUnique({where:{employeeId}});if(!u)return;await tx.session.deleteMany({where:{userId:u.id}});await tx.passwordResetToken.updateMany({where:{userId:u.id,usedAt:null,revokedAt:null},data:{revokedAt:new Date()}});await tx.passwordResetRequest.updateMany({where:{userId:u.id,status:{in:['PENDING','ISSUED']}},data:{status:'RESOLVED',handledAt:new Date()}});}
/** Caller holds the same security advisory lock as all authorization changes. */
export async function applyDueEmployment(tx:Tx,today=businessDate(),eventId?:string){
 const events=await tx.employmentEvent.findMany({where:{id:eventId,status:'APPROVED',effectiveOn:{lte:new Date(today)}},orderBy:[{effectiveOn:'asc'},{id:'asc'}],take:100});
 for(const e of events){const emp=await tx.employee.findUniqueOrThrow({where:{id:e.employeeId},include:{department:true,position:true,user:{include:{roles:{include:{role:{include:{permissions:true}}}}}}}}),prior=e.priorSnapshot as {departmentId:string;positionId:string|null;active:boolean};
  const target=await tx.department.findUnique({where:{id:e.targetDepartmentId}}),pos=e.targetPositionId?await tx.position.findUnique({where:{id:e.targetPositionId}}):null;
  if(emp.user&&(hasSensitiveRole(emp.user)||emp.user.roles.some(r=>['ADMIN','BOSS'].includes(r.role.code)))||emp.departmentId!==prior.departmentId||emp.positionId!==prior.positionId||emp.active!==prior.active||!target?.active||e.targetPositionId&&!pos?.active){await tx.employmentEvent.update({where:{id:e.id},data:{status:'BLOCKED',revision:{increment:1}}});await tx.personnelAuditEvent.create({data:{employeeId:emp.id,eventId:e.id,action:'employment.blocked',revision:e.revision+1,note:'当前员工或目标组织已变化，须取消后重新审核'}});continue;}
  await tx.employmentEvent.update({where:{id:e.id},data:{status:'APPLIED',appliedAt:new Date(),revision:{increment:1}}});
  const status=e.kind==='EXIT'?'EXITED':e.kind==='ONBOARD'?'PROBATION':e.kind==='REGULARIZE'?'REGULAR':(await tx.employmentAssignment.findFirst({where:{employeeId:emp.id},orderBy:{effectiveFrom:'desc'}}))?.employmentStatus??'ACTIVE';
  await tx.employmentAssignment.create({data:{employeeId:emp.id,eventId:e.id,departmentId:target.id,positionId:e.targetPositionId,departmentName:target.name,positionName:pos?.name,employeeName:emp.name,grade:e.grade,employmentStatus:status,effectiveFrom:e.effectiveOn}});
  await tx.employee.update({where:{id:emp.id},data:{departmentId:target.id,positionId:e.targetPositionId,active:e.kind!=='EXIT'}});await revoke(tx,emp.id);
  if(e.kind==='EXIT'&&emp.user)await tx.user.update({where:{id:emp.user.id},data:{enabled:false}});
  // Keep original source/department unchanged. Explicit handover facts route unfinished work for review.
  if(['EXIT','TRANSFER'].includes(e.kind)){
   const common={eventId:e.id,employeeId:emp.id,departmentId:e.departmentId};
   for(const t of await tx.employeeTask.findMany({where:{assigneeId:emp.id,status:{not:'COMPLETED'}},select:{id:true,kind:true,status:true,departmentId:true}}))if(!await tx.employmentHandover.count({where:{taskId:t.id,status:{not:'COMPLETED'}}}))await tx.employmentHandover.create({data:{...common,departmentId:t.departmentId,kind:'TASK',taskId:t.id,snapshot:t}});
   for(const o of await tx.workOrderOperation.findMany({where:{assigneeId:emp.id,status:{not:'COMPLETED'}},select:{id:true,status:true,executionId:true,execution:{select:{departmentId:true}}}}))if(!await tx.employmentHandover.count({where:{operationId:o.id,status:{not:'COMPLETED'}}}))await tx.employmentHandover.create({data:{...common,departmentId:o.execution.departmentId,kind:'OPERATION',operationId:o.id,snapshot:o}});
   for(const d of await tx.businessDocument.findMany({where:{responsibleId:emp.id,status:{notIn:['COMPLETED','CANCELLED']}},select:{id:true,kind:true,status:true,departmentId:true}}))if(!await tx.employmentHandover.count({where:{documentId:d.id,status:{not:'COMPLETED'}}}))await tx.employmentHandover.create({data:{...common,departmentId:d.departmentId,kind:'DOCUMENT',documentId:d.id,snapshot:d}});
   for(const c of await tx.correctiveAction.findMany({where:{assigneeId:emp.id,status:{not:'CLOSED'}},select:{id:true,status:true,departmentId:true}}))if(!await tx.employmentHandover.count({where:{capaId:c.id,status:{not:'COMPLETED'}}}))await tx.employmentHandover.create({data:{...common,departmentId:c.departmentId,kind:'CAPA',capaId:c.id,snapshot:c}});
   await tx.employmentHandover.create({data:{...common,kind:'CHECKLIST',snapshot:{source:'人事交接清单',requiresReview:true}}});
  }
  await tx.personnelAuditEvent.create({data:{employeeId:emp.id,eventId:e.id,action:'employment.applied',revision:e.revision+1,note:'按批准生效日期执行；原业务部门快照保持不变'}});await tx.auditLog.create({data:{action:'employment.applied',targetId:e.id,outcome:'SUCCESS',details:{employeeId:emp.id,kind:e.kind,effectiveOn:e.effectiveOn.toISOString().slice(0,10)}}});
 }
 return events.length;
}
export async function enforceEmploymentDates(db:PrismaClient){return db.$transaction(async tx=>{await tx.$executeRaw`SELECT pg_advisory_xact_lock(46102917)`;return applyDueEmployment(tx);},{timeout:15000});}
