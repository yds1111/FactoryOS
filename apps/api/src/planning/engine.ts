import {Prisma} from '@prisma/client';
import {createHash} from 'node:crypto';
const D=Prisma.Decimal.clone({precision:60});
export type Item={id:string;unit:string;kind:'MAKE'|'BUY';ownership:'COMPANY'|'CUSTOMER';scale:number;leadDays:number;minimum:string;multiple:string;scrapRate:string;safetyStock:string;capacityPerDay?:string;bom?:{id:string;from:string;to?:string;approvedAt:string;lines:{productId:string;quantity:string;alternatives:{productId:string;ratio:string}[]}[]};routing?:{id:string;from:string;to?:string;approvedAt:string;steps:string[]}};
export type Supply={key:string;label?:string;productId:string;quantity:string;dueDate:string;kind:'STOCK'|'RESERVATION'|'PURCHASE'|'WORK'|'PLANNED';customerId?:string;sourceDocumentId?:string;sourceLineId?:string;balanceId?:string;reservationId?:string;purchaseLineId?:string;workOrderId?:string;plannedKey?:string};
export type Input={engineVersion:'MRP-1';asOf:string;startsOn:string;endsOn:string;bucket:'DAY'|'WEEK'|'MONTH';items:Item[];lines:{id:string;position:number;productId:string;kind:'ORDER'|'FORECAST'|'STOCK';quantity:string;dueDate:string;customerId?:string;useCustomerMaterial:boolean;sourceLineId?:string;sourceDocumentId?:string}[];supplies:Supply[]};
export type Demand={key:string;parentKey?:string;lineId:string;productId:string;customerId?:string;useCustomerMaterial:boolean;quantity:string;netQuantity:string;fulfilledQuantity:string;forecastConsumed:string;dueDate:string;depth:number;safety:string};
export type Plan={key:string;demandKey:string;productId:string;kind:string;quantity:string;startOn:string;dueDate:string;bomId?:string;routingId?:string};
export type Peg={demandKey:string;supply:Supply;quantity:string;supplyQuantity:string;ratio:string};
export function hash(value:unknown){const canonical=(v:unknown):unknown=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])):v;return createHash('sha256').update(JSON.stringify(canonical(JSON.parse(JSON.stringify(value))))).digest('hex');}
function day(date:string,n:number){return new Date(new Date(date).getTime()+n*86400000).toISOString().slice(0,10);}
function bucket(date:string,kind:Input['bucket']){if(kind==='MONTH')return date.slice(0,7);if(kind==='DAY')return date;const d=new Date(date);return day(date,-((d.getUTCDay()+6)%7));}
export function calculate(input:Input){
 if(input.engineVersion!=='MRP-1')throw new Error('不支持的计划算法版本');
 const items=new Map(input.items.map(i=>[i.id,i])),supplies=input.supplies.map(s=>({...s,left:new D(s.quantity)})),demands:Demand[]=[],planned:Plan[]=[],pegging:Peg[]=[],warnings:string[]=[],safetyApplied=new Set<string>();
 const orders=new Map<string,Prisma.Decimal>();
 for(const l of input.lines.filter(l=>l.kind==='ORDER'&&!l.useCustomerMaterial)){const k=l.productId+':'+bucket(l.dueDate,input.bucket);orders.set(k,(orders.get(k)??new D(0)).add(l.quantity));}
 const effective=(i:Item,date:string)=>{if(!i.bom||!i.routing)throw new Error('自制物料缺少固定的批准BOM或路线');for(const v of[i.bom,i.routing])if(v.from>date||v.to&&v.to<=date||new Date(v.approvedAt)>=new Date(date+'T16:00:00Z'))throw new Error('BOM/路线在建议开工日未生效');};
 function visit(line:Input['lines'][number],productId:string,gross:Prisma.Decimal,dueDate:string,parentKey?:string,path:string[]=[],alternatives:{productId:string;ratio:string}[]=[],forecastConsumed='0'){
  if(demands.length>=1000||path.length>=20)throw new Error('计划展开超过1000需求或20层上限，请缩小范围');
  if(path.includes(productId))throw new Error('发现循环BOM，禁止运行');
  const found=items.get(productId);if(!found)throw new Error('物料缺少本规则版本策略');const item:Item=found;
  if(item.ownership==='CUSTOMER'&&(!line.customerId||!line.useCustomerMaterial))throw new Error('客户物料需求缺少明确客户使用授权');
  const round=(n:Prisma.Decimal)=>n.toDecimalPlaces(item.scale,D.ROUND_UP),key='D'+demands.length;
  let safety=new D(0);if(item.ownership==='COMPANY'&&!safetyApplied.has(productId)&&gross.gt(0)){safetyApplied.add(productId);safety=new D(item.safetyStock);}
  const quantity=round(gross.mul(new D(1).add(item.scrapRate)).add(safety));let need=quantity;
  const demand:Demand={key,parentKey,lineId:line.id,productId,customerId:line.customerId,useCustomerMaterial:line.useCustomerMaterial,quantity:quantity.toFixed(6),netQuantity:'0',fulfilledQuantity:'0',forecastConsumed,dueDate,depth:path.length,safety:safety.toFixed(6)};demands.push(demand);
  function take(id:string,ratio:string){const alternate=items.get(id);if(!alternate)throw new Error('替代料缺少策略和单位快照');if(alternate.ownership!==item.ownership)throw new Error('替代料不能改变权属口径');const r=new D(ratio);if(r.lte(0))throw new Error('替代比例必须大于零');
   for(const s of supplies.filter(s=>s.productId===id&&s.dueDate<=dueDate&&s.left.gt(0)).sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||a.key.localeCompare(b.key))){
    if(need.lte(0))break;
    if(item.ownership==='CUSTOMER'?s.customerId!==line.customerId:!!s.customerId)continue;
    if(s.sourceDocumentId&&s.sourceDocumentId!==line.sourceDocumentId||s.sourceLineId&&s.sourceLineId!==line.sourceLineId)continue;
    const available=s.left.div(r).toDecimalPlaces(item.scale,D.ROUND_DOWN),q=D.min(need,available);if(q.lte(0))continue;const used=q.mul(r).toDecimalPlaces(alternate.scale,D.ROUND_UP);if(used.gt(s.left))continue;
    s.left=s.left.sub(used);need=need.sub(q);const{left:_,...snapshot}=s;void _;pegging.push({demandKey:key,supply:snapshot,quantity:q.toFixed(6),supplyQuantity:used.toFixed(6),ratio:r.toString()});
   }
  }
  take(productId,'1');for(const a of [...alternatives].sort((a,b)=>a.productId.localeCompare(b.productId)))if(need.gt(0))take(a.productId,a.ratio);
  demand.netQuantity=need.toFixed(6);demand.fulfilledQuantity=quantity.sub(need).toFixed(6);
  if(!need.gt(0))return;
  const multiple=new D(item.multiple),batch=D.max(need,item.minimum).div(multiple).ceil().mul(multiple).toDecimalPlaces(item.scale,D.ROUND_UP),startOn=day(dueDate,-item.leadDays),p:Plan={key:'P'+planned.length,demandKey:key,productId,kind:item.ownership==='CUSTOMER'?'CUSTOMER_REQUEST':item.kind,quantity:batch.toFixed(6),startOn,dueDate};
  if(p.kind==='MAKE'){effective(item,startOn);p.bomId=item.bom!.id;p.routingId=item.routing!.id;}
  planned.push(p);
  if(startOn<input.asOf||startOn<input.startsOn)warnings.push(p.key+'：建议开始日在运行日或计划范围前，交期有风险');
  if(item.capacityPerDay&&batch.div(item.capacityPerDay).gt(item.leadDays))warnings.push(p.key+'：按未验证日能力估算可能超负荷，不能承诺精确排产');
  if(p.kind==='CUSTOMER_REQUEST')warnings.push(p.key+'：客户来料缺口，仅通知客户补料，不得转公司采购');
  const excess=batch.sub(need);if(excess.gt(0)&&p.kind!=='CUSTOMER_REQUEST')supplies.push({key:p.key,plannedKey:p.key,productId,quantity:excess.toFixed(6),dueDate,kind:'PLANNED',customerId:item.ownership==='CUSTOMER'?line.customerId:undefined,left:excess,sourceLineId:item.kind==='MAKE'&&line.kind==='ORDER'?line.sourceLineId:undefined});
  if(p.kind==='MAKE')for(const c of item.bom!.lines)visit(line,c.productId,batch.mul(c.quantity),startOn,key,[...path,productId],c.alternatives);
 }
 const lines=[...input.lines].sort((a,b)=>a.dueDate.localeCompare(b.dueDate)||((a.kind==='ORDER'?0:1)-(b.kind==='ORDER'?0:1))||a.position-b.position);
 for(const l of lines){let qty=new D(l.quantity),consumed=new D(0);if(l.kind==='FORECAST'){const k=l.productId+':'+bucket(l.dueDate,input.bucket),available=orders.get(k)??new D(0);consumed=D.min(qty,available);orders.set(k,available.sub(consumed));qty=qty.sub(consumed);}visit(l,l.productId,qty,l.dueDate,undefined,[],[],consumed.toFixed(6));}
 return{demands,planned,pegging,warnings:[...new Set(['采购/工单在途是预计供应，未放行实物不算可用库存；结果不是领料预留或精确排产承诺',...warnings])]};
}
