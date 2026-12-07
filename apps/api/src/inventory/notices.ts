import { Prisma } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import { scopeFor, userInclude } from '../iam/policy';
// Same transaction as the source command; only minimal identifiers and titles.
export async function notifyInventory(tx:Prisma.TransactionClient, target:{id:string;code:string;departmentId:string;createdById:string;revision:number}, event:string, permission:string, count=false) {
 const users=await tx.user.findMany({where:{enabled:true,employee:{active:true,department:{active:true}}},include:userInclude});
 for(const u of users){const scope=scopeFor(u,permission);if(!scope||!scopeFor(u,'inventory.read')||(scope==='DEPARTMENT'&&u.employee.departmentId!==target.departmentId)||(scope==='SELF'&&u.id!==target.createdById))continue;
  if(event==='SUBMITTED'&&u.id===target.createdById)continue;
  await tx.$executeRaw`INSERT INTO "InventoryNotice" (id,"recipientId","eventKey","documentId","countId",title) VALUES (${randomUUID()},${u.id},${`${count?'count':'doc'}:${target.id}:${target.revision}:${event}`},${count?null:target.id},${count?target.id:null},${`${count?'盘点':'库存单据'} ${target.code}：${event==='SUBMITTED'?'待审核':event==='POSTED'?'已过账':event==='RETURNED'?'已退回':'审核完成'}`}) ON CONFLICT ("recipientId","eventKey") DO NOTHING`;
 }
}
