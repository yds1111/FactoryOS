import{ConflictException}from'@nestjs/common';
import{Prisma}from'@prisma/client';
type Tx=Prisma.TransactionClient;
/** Approved history remains on its original protocol. Newly governed facts need the common review. */
export async function qualityGate(tx:Tx,stage:string,id:string,productVersionId:string,createdAt:Date,sourceRevision?:number,sourceDate?:Date){
 const where=stage==='INCOMING'?{incomingInspectionId:id}:stage==='FINISHED'?{productionInspectionId:id}:stage==='OUTSOURCE'?{outsourceReceiptId:id}:{operationId:id,sourceRevision};
 const record=await tx.qualityRecord.findFirst({where,orderBy:{createdAt:'desc'}});
 const governed=await tx.qualityStandardProfile.findFirst({where:{status:'APPROVED',stages:{has:stage},createdAt:{lte:createdAt},spec:{productVersionId,status:'APPROVED',effectiveOn:{lte:sourceDate??createdAt}} }});
 if(stage==='PROCESS'&&record?.status==='APPROVED'&&record.verdict==='FAIL')throw new ConflictException('过程检验不合格，须整改并经独立验证后复验，不能以报工审核替代放行');
 if((record||governed)&&record?.status!=='APPROVED')throw new ConflictException('请先在统一质量工作台完成对应版本的检验记录及独立复核');
}
