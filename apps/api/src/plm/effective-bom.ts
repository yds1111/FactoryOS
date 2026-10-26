import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
export async function effectiveBom(tx:Prisma.TransactionClient,productVersionId:string,date:Date,id?:string){
 const rows=await tx.bomRevision.findMany({where:{...(id?{id}:{}),productVersionId,status:'APPROVED',effectiveFrom:{lte:date},approvedAt:{lt:new Date(date.getTime()+86400000)},OR:[{effectiveTo:null},{effectiveTo:{gt:date}}]},take:2});
 if(rows.length!==1)throw new ConflictException('计划开工日必须恰好匹配一个已批准的产品/BOM版本；请先完成研发审批或调整日期');
 return rows[0];
}
