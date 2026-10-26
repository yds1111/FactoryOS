import type { PrismaClient } from '@prisma/client';
import { PDFDocument } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { assertTestDatabase } from './seed-test';
export async function seedPlmFixtures(db:PrismaClient){
 assertTestDatabase();
 const supervisor=await db.user.findUniqueOrThrow({where:{username:'demo.supervisor'},include:{employee:true}});
 const employee=await db.user.findUniqueOrThrow({where:{username:'demo.employee'}});
 const products=await db.product.findMany({where:{sku:{in:['DEMO-P001','DEMO-P002','DEMO-P003']}},include:{versions:{orderBy:{createdAt:'asc'}}},orderBy:{sku:'asc'}});
 if(products.length!==3)throw new Error('请先建立虚构基础档案');
 const pdf=await PDFDocument.create();const page=pdf.addPage([500,300]);page.drawText('FactoryOS - FICTIONAL DESIGN SAMPLE',{x:30,y:250,size:16});page.drawText('NOT FOR MANUFACTURING. Use only for local software testing.',{x:30,y:210,size:10});page.drawRectangle({x:120,y:80,width:240,height:80,borderWidth:2});const bytes=await pdf.save();
 await db.$transaction(async tx=>{
  for(const [index,businessType] of (['OWN_PRODUCT','CUSTOM_PROCESSING'] as const).entries()){
   const code=index===0?'RD-DEMO-OWN':'RD-DEMO-CUSTOM';if(await tx.rdProject.findUnique({where:{code}}))continue;
   const product=products[index===0?2:0];
   const project=await tx.rdProject.create({data:{code,name:index===0?'虚构自主装配件研发':'虚构客户定制轴套研发',businessType,description:'虚构PLM演示；仅用于软件测试，不可用于真实生产',departmentId:supervisor.employee.departmentId,responsibleId:supervisor.employeeId,createdById:supervisor.id,dueDate:new Date('2030-12-31T00:00:00Z')}});
   await tx.rdTask.create({data:{projectId:project.id,title:'虚构设计校核与图纸确认',description:'审核尺寸与用量；这是测试任务',assignedToId:employee.employeeId,dueDate:new Date('2030-12-31T00:00:00Z')}});
   const design=await tx.bomRevision.create({data:{projectId:project.id,productVersionId:product.versions[0].id,version:'BOM-DEMO-V1',effectiveFrom:new Date(new Date().toISOString().slice(0,10)+'T00:00:00Z'),notes:'演示草稿，需核实并由非编制人审批',lines:{create:{position:1,componentVersionId:products[1].versions[0].id,quantity:index===0?'2':'0.5',notes:'虚构用料，不代表实际工艺',...(index===0?{substitutes:{create:{componentVersionId:products[0].versions[0].id,ratio:'1',reason:'仅演示替代方案'}}}:{})}}}});
   await tx.plmFile.create({data:{bomRevisionId:design.id,documentCode:'DEMO-DRAWING-001',version:'V1',originalName:'fictional-design.pdf',mimeType:'application/pdf',size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),content:new Uint8Array(bytes),uploadedById:supervisor.id}});
   await tx.auditLog.create({data:{actorId:supervisor.id,targetId:design.id,action:'plm.design.edited',outcome:'SUCCESS',details:{fixture:true,projectId:project.id}}});
   await tx.auditLog.create({data:{actorId:supervisor.id,targetId:project.id,action:'test.plm.fixtures.created',outcome:'SUCCESS'}});
  }
 },{timeout:15000});
}
