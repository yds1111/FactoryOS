import{Prisma}from'@prisma/client';
export type ComponentInput={kind:string;direction:string;quantity:string;unitAmount:string};
export type Contribution={kind:string;employeeRate:string;employerRate:string;minimumBase:string;maximumBase:string};
// 12 integer + 6 fractional digits per operand: avoid premature/double rounding.
const D=Prisma.Decimal.clone({precision:60,rounding:Prisma.Decimal.ROUND_HALF_UP}),round=(v:Prisma.Decimal)=>v.toDecimalPlaces(2,D.ROUND_HALF_UP);
/** Explicit simulation inputs only. No statutory rate, overtime multiplier or tax formula is inferred. */
export function calculate(components:ComponentInput[],configs:Contribution[],input:{socialBase:string|null;fundBase:string|null;taxInput:string|null}){
 let gross=new D(0),deductions=new D(0);const amounts=components.map(c=>{const amount=round(new D(c.quantity).mul(c.unitAmount));if(c.direction==='ADD')gross=gross.add(amount);else deductions=deductions.add(amount);return amount.toFixed(2);});
 const warnings=['模拟试算，不能用于正式发薪','月薪折算、考勤、加班倍率和计件资格均未自动确认'];
 const contribution=(kind:string,base:string|null)=>{const rule=configs.find(c=>c.kind===kind);if(!rule||base===null){warnings.push((kind==='SOCIAL'?'社保':'公积金')+'配置或基数未提供，本项未计入');return[new D(0),new D(0)];}const actual=new D(base);if(actual.lt(rule.minimumBase)||actual.gt(rule.maximumBase))throw new Error('缴纳基数不在显式配置范围，不能静默截断');return[round(actual.mul(rule.employeeRate)),round(actual.mul(rule.employerRate))];};
 const[socialEmployee,socialEmployer]=contribution('SOCIAL',input.socialBase),[fundEmployee,fundEmployer]=contribution('FUND',input.fundBase),tax=new D(input.taxInput??0);
 warnings.push(input.taxInput===null?'个税未提供，本项未计入':'个税为人工模拟输入，不是累计预扣计算结果');
 const net=gross.sub(deductions).sub(socialEmployee).sub(fundEmployee).sub(tax);if(net.isNegative())throw new Error('模拟实发额为负，须调整输入');
 return{amounts,gross:gross.toFixed(2),deductions:deductions.toFixed(2),socialEmployee:socialEmployee.toFixed(2),socialEmployer:socialEmployer.toFixed(2),fundEmployee:fundEmployee.toFixed(2),fundEmployer:fundEmployer.toFixed(2),tax:tax.toFixed(2),net:net.toFixed(2),warnings};
}
