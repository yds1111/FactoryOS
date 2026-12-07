import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthRequest, scopeFor } from '../iam/policy';
import { BusinessService } from '../business/business.service';
import { DeliveryService } from '../delivery/delivery.service';
import { MasterService } from '../master/master.service';
import { PersonnelService } from '../personnel/personnel.service';
import { PlmService } from '../plm/plm.service';
import { ProcurementService } from '../procurement/procurement.service';
import { QualityService } from '../quality/quality.service';
import { WorkplaceService } from '../workplace/workplace.service';
import { oaPermissions as p } from './permissions';
import { InventoryService } from '../inventory/inventory.service';
import * as v from './validation';

const sourcePermissions = {
  customers:'customer.read',suppliers:'supplier.read',products:'product.read',contracts:'contract.read',reports:'report.read',
  designs:'plm.read',deliveries:'delivery.read',returns:'delivery.read',quality:'quality.read',labor:'hr.contract.download',
  purchaseRequests:'purchase.read',purchaseOrders:'purchase.read',purchaseQuotes:'purchase.read',
} as const;

type FileInfo = { id:string; originalName:string; size:number; mimeType:string };

@Injectable()
export class OaFilesService {
  constructor(private readonly core:InventoryService,private readonly master:MasterService,private readonly business:BusinessService,
    private readonly workplace:WorkplaceService,private readonly plm:PlmService,private readonly delivery:DeliveryService,
    private readonly quality:QualityService,private readonly personnel:PersonnelService,private readonly procurement:ProcurementService) {}

  async files(req:AuthRequest,raw:unknown) {
    const {kind,sourceId,versionId,version}=v.files.parse(raw);
    // Source services acquire the same safety lock and recheck current IAM/source policy.
    const id=await this.core.run(req,p.read,async (tx,actor)=>{
      if(!scopeFor(actor,sourcePermissions[kind]))throw new ForbiddenException('缺少源模块文件权限');
      if(/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(sourceId)) return sourceId;
      const exact={code:sourceId},select={id:true} as const;
      const row=await ({
        customers:()=>tx.customer.findUnique({where:exact,select}),
        suppliers:()=>tx.supplier.findUnique({where:exact,select}),
        products:()=>tx.product.findUnique({where:{sku:sourceId},select}),
        contracts:()=>tx.businessDocument.findFirst({where:{...exact,kind:'CONTRACT'},select}),
        reports:()=>tx.workReport.findUnique({where:exact,select}),
        deliveries:()=>tx.delivery.findUnique({where:exact,select}),
        returns:()=>tx.salesReturn.findUnique({where:exact,select}),
        quality:()=>tx.qualityRecord.findUnique({where:exact,select}),
        labor:()=>tx.laborContract.findUnique({where:exact,select}),
        purchaseRequests:()=>tx.purchaseRequest.findUnique({where:exact,select}),
        purchaseOrders:()=>tx.purchaseOrder.findUnique({where:exact,select}),
        purchaseQuotes:()=>tx.purchaseQuote.findUnique({where:exact,select}),
        designs:()=>Promise.resolve(null),
      }[kind])();
      if(!row)throw new NotFoundException('来源不存在或无法通过该编号定位');
      return row.id;
    });
    const link=(rows:FileInfo[],path:string,suffix='')=>rows.map(row=>({
      id:row.id,originalName:row.originalName,size:row.size,mimeType:row.mimeType,href:'/api'+path+row.id+suffix,
    }));
    switch(kind){
      case 'customers': case 'suppliers': case 'products': {
        const result=await this.master.files(req,kind,id,{versionId,pageSize:50});
        return link(result.items,'/master/'+kind+'/'+id+'/attachments/');
      }
      case 'contracts': {
        const row=await this.business.get(req,'contracts',id);
        return link(row.versions.flatMap(item=>item.attachments),'/business/contracts/'+id+'/attachments/');
      }
      case 'reports': {
        const row=await this.workplace.getReport(req,id);
        return link(row.attachments,'/workplace/reports/'+id+'/photos/');
      }
      case 'designs': {
        const row=await this.plm.getDesign(req,id);
        return link(row.files,'/plm/designs/'+id+'/files/');
      }
      case 'deliveries': case 'returns': {
        const row=await this.delivery.get(req,kind,id);
        return link(row.attachments,'/delivery/files/'+kind+'/'+id+'/');
      }
      case 'quality': {
        const row=await this.quality.get(req,id);
        return link(row.attachments,'/quality/files/'+id+'/');
      }
      case 'labor':
        return link(await this.personnel.fileIndex(req,id),'/personnel/files/'+id+'/');
      case 'purchaseRequests': case 'purchaseQuotes': case 'purchaseOrders': {
        const source={purchaseRequests:'requests',purchaseQuotes:'quotes',purchaseOrders:'orders'}[kind];
        const list=await this.procurement.fileIndex(req,source,id,version);
        return link(list.items,'/procurement/'+source+'/'+id+'/attachments/',list.version?'?version='+list.version:'');
      }
    }
  }
}
