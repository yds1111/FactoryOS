import { ConflictException, ForbiddenException, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { DatabaseService } from '../database.service';
import { securityLock } from '../iam/auth.service';
import { AuthRequest, Principal, scopeFor, userInclude } from '../iam/policy';
import { validateAttachment } from '../master/file-validation';
import { projectInput, taskInput, designInput, projectDeleteInput, projectListInput, transitionInput } from './validation';
import { projectHistoryInput, readProjectHistory } from '../project-history';
type Tx = Prisma.TransactionClient;
const fileSelect = { id:true,documentCode:true,version:true,originalName:true,mimeType:true,size:true,sha256:true,createdAt:true } as const;
const designDetails = { productVersion:true, lines:{orderBy:{position:'asc' as const},include:{componentVersion:true,substitutes:{include:{componentVersion:true}}}}, files:{select:fileSelect,orderBy:{createdAt:'desc' as const}} } as const;
@Injectable()
export class PlmService {
 constructor(private readonly db:DatabaseService){}
 private async run<T>(req:AuthRequest,action:string,fn:(tx:Tx,actor:Principal)=>Promise<T>){
  try{return await this.db.$transaction(async tx=>{await securityLock(tx);const actor=await tx.user.findUnique({where:{id:req.principal!.id},include:userInclude});const session=await tx.session.findUnique({where:{id:req.sessionId!}});
   if(!actor?.enabled||!actor.employee.active||!actor.employee.department.active||!session||session.userId!==actor.id||session.expiresAt<=new Date())throw new UnauthorizedException('会话失效');
   if(actor.mustChangePassword||!scopeFor(actor,`plm.${action}`))throw new ForbiddenException('没有研发操作权限');return fn(tx,actor);
  },{timeout:20000});}catch(e){if(e instanceof ForbiddenException||e instanceof NotFoundException)await this.db.auditLog.create({data:{actorId:req.principal?.id,action:'plm.access.denied',outcome:'DENIED',details:{action}}});throw e;}
 }
 private scope(actor:Principal,action:string):Prisma.RdProjectWhereInput{const scope=scopeFor(actor,`plm.${action}`);if(!scope)throw new ForbiddenException('没有研发权限');return scope==='ALL'?{}:scope==='DEPARTMENT'?{departmentId:actor.employee.departmentId}:{OR:[{createdById:actor.id},{responsibleId:actor.employeeId},{tasks:{some:{assignedToId:actor.employeeId}}}]};}
 private async project(tx:Tx,actor:Principal,id:string,action='read'){const row=await tx.rdProject.findFirst({where:{id,...this.scope(actor,action)}});if(!row)throw new NotFoundException('项目不存在或无权访问');return row;}
 private async design(tx:Tx,actor:Principal,id:string,action='read'){const row=await tx.bomRevision.findFirst({where:{id,project:{is:this.scope(actor,action)}},include:{...designDetails,project:true}});if(!row)throw new NotFoundException('设计版本不存在或无权访问');return row;}
 private log(tx:Tx,req:AuthRequest,id:string,action:string,details:Prisma.InputJsonObject={}){return tx.auditLog.create({data:{actorId:req.principal!.id,targetId:id,action:`plm.${action}`,outcome:'SUCCESS',ip:req.ip,details}});}
 private async employee(tx:Tx,id:string,departmentId?:string){const row=await tx.employee.findFirst({where:{id,active:true,department:{active:true},...(departmentId?{departmentId}:{})}});if(!row)throw new ConflictException('负责人必须是项目部门的启用员工');return row;}
 private async product(tx:Tx,actor:Principal,id:string){const scope=scopeFor(actor,'product.read');if(!scope)throw new ForbiddenException('缺少产品读取权限');const row=await tx.productVersion.findFirst({where:{id,product:{active:true,...(scope==='ALL'?{}:scope==='DEPARTMENT'?{departmentId:actor.employee.departmentId}:{createdById:actor.id})}},include:{product:true}});if(!row)throw new NotFoundException('产品/物料版本不可用或无权引用');return row;}
 list(req:AuthRequest,query:unknown){
  const input=projectListInput.parse(query);
  const views:Record<typeof input.view, Prisma.RdProjectWhereInput> = { ALL:{deletedAt:null}, ACTIVE:{status:'ACTIVE',deletedAt:null}, COMPLETED:{status:'COMPLETED'}, CANCELLED:{status:'CANCELLED',deletedAt:null}, DELETED:{deletedAt:{not:null}} };
  return this.run(req,'read',async(tx,a)=>{
   const where:Prisma.RdProjectWhereInput={AND:[this.scope(a,'read'),views[input.view],{OR:[{name:{contains:input.q,mode:'insensitive'}},{code:{contains:input.q,mode:'insensitive'}}]}]};
   return {items:await tx.rdProject.findMany({where,include:{responsible:{select:{name:true}}},orderBy:[{createdAt:'desc'},{id:'desc'}],skip:(input.page-1)*input.pageSize,take:input.pageSize}),total:await tx.rdProject.count({where})};
  });
 }
 get(req:AuthRequest,id:string){return this.run(req,'read',async(tx,a)=>{const project=await this.project(tx,a,id);return {...project,tasks:await tx.rdTask.findMany({where:{projectId:id},include:{assignedTo:{select:{name:true}}},orderBy:{createdAt:'asc'}}),designs:await tx.bomRevision.findMany({where:{projectId:id},include:{productVersion:true},orderBy:{createdAt:'desc'}})};});}
 projectHistory(req:AuthRequest,id:string,raw:unknown){
  const input=projectHistoryInput.parse(raw);
  return this.run(req,'read',async(tx,a)=>{
   await this.project(tx,a,id);
   return readProjectHistory(tx,id,['plm.project.saved','plm.project.completed','plm.project.cancelled','plm.project.deleted','plm.task.saved'],input);
  });
 }
 deleteProject(req:AuthRequest,id:string,raw:unknown){
  const {revision}=projectDeleteInput.parse(raw);
  return this.run(req,'write',async(tx,a)=>{
   await this.project(tx,a,id);
   const project=await this.project(tx,a,id,'write');
   if(project.deletedAt)return project;
   if(project.revision!==revision)throw new ConflictException('项目已变化，请刷新后再删除');
   const deleted=await tx.rdProject.update({where:{id},data:{deletedAt:new Date(),revision:{increment:1}}});
   await this.log(tx,req,id,'project.deleted',{revision:deleted.revision});
   return deleted;
  });
 }
 saveProject(req:AuthRequest,body:unknown,id?:string){const object=z.record(z.string(),z.unknown()).parse(body),revision=id?z.number().int().positive().parse(object.revision):undefined;const raw={...object};delete raw.revision;const input=projectInput.parse(raw);
  return this.run(req,'write',async(tx,a)=>{const before=id?await this.project(tx,a,id,'write'):null;if(before&&(before.revision!==revision||before.status!=='ACTIVE'||before.deletedAt))throw new ConflictException('项目已变化、关闭或删除');const owner=await this.employee(tx,input.responsibleId,before?.departmentId);if(scopeFor(a,'plm.write')!=='ALL'&&owner.departmentId!==a.employee.departmentId)throw new ForbiddenException('不能越部门创建项目');if(before&&before.businessType!==input.businessType)throw new ConflictException('项目业务类型不可修改');if(input.status==='COMPLETED'&&id&&await tx.rdTask.count({where:{projectId:id,progress:{lt:100}}}))throw new ConflictException('还有未完成研发任务');
   const row=before?await tx.rdProject.update({where:{id},data:{...input,revision:{increment:1}}}):await tx.rdProject.create({data:{...input,code:`RD-${randomUUID().replaceAll('-','').toUpperCase()}`,departmentId:owner.departmentId,createdById:a.id}});
   const action=input.status==='COMPLETED'?'project.completed':input.status==='CANCELLED'?'project.cancelled':'project.saved';
   await this.log(tx,req,row.id,action,{revision:row.revision});return row;});
 }
 saveTask(req:AuthRequest,projectId:string,body:unknown,id?:string){const object=z.record(z.string(),z.unknown()).parse(body),revision=id?z.number().int().positive().parse(object.revision):undefined;const raw={...object};delete raw.revision;const input=taskInput.parse(raw);return this.run(req,'write',async(tx,a)=>{const project=await this.project(tx,a,projectId,'write');if(project.status!=='ACTIVE'||project.deletedAt)throw new ConflictException('项目已经关闭');await this.employee(tx,input.assignedToId,project.departmentId);const before=id?await tx.rdTask.findFirst({where:{id,projectId}}):null;if(id&&(!before||before.revision!==revision))throw new ConflictException('任务已变化或不存在');const row=id?await tx.rdTask.update({where:{id},data:{...input,revision:{increment:1}}}):await tx.rdTask.create({data:{...input,projectId}});await this.log(tx,req,projectId,'task.saved',{taskId:row.id,progress:row.progress});return row;});}
 getDesign(req:AuthRequest,id:string){return this.run(req,'read',(tx,a)=>this.design(tx,a,id));}
 saveDesign(req:AuthRequest,projectId:string,body:unknown,id?:string){const object=z.record(z.string(),z.unknown()).parse(body),revision=id?z.number().int().positive().parse(object.revision):undefined;const raw={...object};delete raw.revision;const input=designInput.parse(raw);
  return this.run(req,'write',async(tx,a)=>{const project=await this.project(tx,a,projectId,'write');if(project.status!=='ACTIVE'||project.deletedAt)throw new ConflictException('项目已经关闭');const before=id?await this.design(tx,a,id,'write'):null;if(before&&(before.projectId!==projectId||before.revision!==revision||!['DRAFT','REJECTED'].includes(before.status)))throw new ConflictException('版本已冻结或已变化');if(before&&(before.productVersionId!==input.productVersionId||before.version!==input.version))throw new ConflictException('产品及设计版本号不可改，须创建新版本');const product=await this.product(tx,a,input.productVersionId);if(product.product.departmentId!==project.departmentId||product.businessType!==project.businessType)throw new ConflictException('产品部门及业务类型必须匹配研发项目');
   const seen=new Set<string>();for(const line of input.lines){if(seen.has(line.componentVersionId))throw new ConflictException('BOM明细不能重复物料版本');seen.add(line.componentVersionId);const component=await this.product(tx,a,line.componentVersionId);if(component.productId===product.productId)throw new ConflictException('BOM不能引用自身产品的任何版本');const alternates=new Set<string>();for(const alternative of line.substitutes){const substitute=await this.product(tx,a,alternative.componentVersionId);if(substitute.productId===product.productId||alternative.componentVersionId===line.componentVersionId||alternates.has(alternative.componentVersionId))throw new ConflictException('替代料不能重复、等于主料或引用自身');if(substitute.unit!==component.unit)throw new ConflictException('基础版替代料必须使用相同单位');alternates.add(alternative.componentVersionId);}}
   const {lines,...header}=input;const row=before?await tx.bomRevision.update({where:{id:before.id},data:{...header,status:'DRAFT',revision:{increment:1}}}):await tx.bomRevision.create({data:{...header,projectId}});
   if(before){await tx.bomSubstitute.deleteMany({where:{line:{bomRevisionId:row.id}}});await tx.bomLine.deleteMany({where:{bomRevisionId:row.id}});}
   for(const [i,line] of lines.entries())await tx.bomLine.create({data:{bomRevisionId:row.id,position:i+1,componentVersionId:line.componentVersionId,quantity:new Prisma.Decimal(line.quantity),notes:line.notes,substitutes:{create:line.substitutes.map(s=>({...s,ratio:new Prisma.Decimal(s.ratio)}))}}});
   await this.log(tx,req,row.id,'design.edited',{projectId,revision:row.revision});return this.design(tx,a,row.id,'write');});
 }
 transition(req:AuthRequest,id:string,body:unknown){const input=transitionInput.parse(body),action=input.status==='SUBMITTED'?'write':'approve';return this.run(req,action,async(tx,a)=>{const row=await this.design(tx,a,id,action);if(row.project!.status!=='ACTIVE'||row.project!.deletedAt||row.revision!==input.revision||!(input.status==='SUBMITTED'?['DRAFT','REJECTED'].includes(row.status):row.status==='SUBMITTED'))throw new ConflictException('版本状态不允许或已变化');if(action==='approve'&&(row.project!.responsibleId===a.employeeId||await tx.auditLog.count({where:{targetId:id,actorId:a.id,action:{in:['plm.design.edited','plm.file.uploaded']}}})))throw new ForbiddenException('设计编制人、文件上传人及项目负责人不能自审');
   if(input.status==='SUBMITTED'&&!row.files.length)throw new ConflictException('提交前须上传本设计版本图纸');
   if(input.status==='APPROVED'){
    const today=new Date(new Date().toISOString().slice(0,10)+'T00:00:00Z');if(!row.effectiveFrom||row.effectiveFrom<today)throw new ConflictException('版本不得追溯生效，请设置今天或未来日期');
    if(!row.lines.length)throw new ConflictException('BOM至少需要一条物料');
    const graph=new Map<string,Set<string>>();
    const all=await tx.bomRevision.findMany({where:{status:'APPROVED'},include:{productVersion:true,lines:{include:{componentVersion:true,substitutes:{include:{componentVersion:true}}}}}});
    for(const b of [...all,row]){const children=graph.get(b.productVersion.productId)??new Set<string>();for(const l of b.lines){children.add(l.componentVersion.productId);for(const s of l.substitutes)children.add(s.componentVersion.productId);}graph.set(b.productVersion.productId,children);}
    const visited=new Set<string>(),stack=[...(graph.get(row.productVersion.productId)??[])];while(stack.length){const current=stack.pop()!;if(current===row.productVersion.productId)throw new ConflictException('BOM或替代物料形成循环引用');if(!visited.has(current)){visited.add(current);stack.push(...(graph.get(current)??[]));}}
    await this.product(tx,a,row.productVersionId);for(const line of row.lines){await this.product(tx,a,line.componentVersionId);for(const s of line.substitutes)await this.product(tx,a,s.componentVersionId);}
    const overlaps=await tx.bomRevision.count({where:{id:{not:id},status:'APPROVED',productVersionId:row.productVersionId,AND:[{OR:[{effectiveTo:null},{effectiveTo:{gt:row.effectiveFrom}}]},...(row.effectiveTo?[{effectiveFrom:{lt:row.effectiveTo}}]:[])]}});if(overlaps)throw new ConflictException('同一产品版本的已批准BOM生效区间不能重叠，请新建产品版本或预先设置有限区间');
   }
   const result=await tx.bomRevision.update({where:{id},data:{status:input.status,revision:{increment:1},...(input.status==='APPROVED'?{approvedAt:new Date()}: {})}});await this.log(tx,req,id,'design.status',{from:row.status,to:input.status,note:input.note});return result;});}
 async upload(req:AuthRequest,id:string,body:unknown,file?:Express.Multer.File){const input=z.object({revision:z.coerce.number().int().positive(),documentCode:z.string().trim().min(1).max(80),version:z.string().trim().min(1).max(40)}).strict().parse(body);await this.run(req,'write',(tx,a)=>this.design(tx,a,id,'write'));const data=await validateAttachment(file);return this.run(req,'write',async(tx,a)=>{const row=await this.design(tx,a,id,'write');if(!['DRAFT','REJECTED'].includes(row.status)||row.revision!==input.revision||row.project!.status!=='ACTIVE'||row.project!.deletedAt)throw new ConflictException('版本已冻结或已变化');if(row.files.length>=50)throw new ConflictException('设计版本最多50个文件');const result=await tx.plmFile.create({data:{...data,bomRevisionId:id,documentCode:input.documentCode,version:input.version,uploadedById:a.id},select:fileSelect});await tx.bomRevision.update({where:{id},data:{revision:{increment:1}}});await this.log(tx,req,id,'file.uploaded',{fileId:result.id,documentCode:input.documentCode,version:input.version,sha256:data.sha256});return result;});}
 download(req:AuthRequest,id:string,fileId:string){return this.run(req,'read',async(tx,a)=>{await this.design(tx,a,id);const file=await tx.plmFile.findFirst({where:{id:fileId,bomRevisionId:id}});if(!file)throw new NotFoundException('文件不存在');await this.log(tx,req,id,'file.downloaded',{fileId});return file;});}
 history(req:AuthRequest,id:string){return this.run(req,'read',async(tx,a)=>{await this.design(tx,a,id);return tx.auditLog.findMany({where:{targetId:id},orderBy:[{createdAt:'desc'},{id:'desc'}],take:200});});}
 options(req:AuthRequest,query:unknown){const input=z.object({type:z.enum(['products','employees']),q:z.string().max(120).default(''),page:z.coerce.number().int().positive().default(1)}).strict().parse(query);return this.run(req,'read',async(tx,a)=>{const paging={skip:(input.page-1)*30,take:30};if(input.type==='employees')return tx.employee.findMany({where:{active:true,department:{active:true},...(scopeFor(a,'plm.read')==='ALL'?{}:{departmentId:a.employee.departmentId}),name:{contains:input.q,mode:'insensitive'}},select:{id:true,name:true,departmentId:true},orderBy:{id:'asc'},...paging});const scope=scopeFor(a,'product.read');if(!scope)throw new ForbiddenException('缺少产品读取权限');return tx.productVersion.findMany({where:{name:{contains:input.q,mode:'insensitive'},product:{active:true,...(scope==='ALL'?{}:scope==='DEPARTMENT'?{departmentId:a.employee.departmentId}:{createdById:a.id})}},select:{id:true,name:true,version:true,unit:true,businessType:true},orderBy:{id:'asc'},...paging});});}
}
