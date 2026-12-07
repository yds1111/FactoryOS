'use client';
import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, InputNumber, Modal, Pagination, Select, Space, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';

type State = { id:string; status:string; revision:number };
type Name = { id:string; name:string };
type Rule = { id:string; bookId:string; title:string; months:number; residualRate:string; effectiveOn:string };
type Asset = State & { code:string; name:string; originalValue:string; acceptedOn?:string; disposedOn?:string;
  department:{name:string}; custodian:{name:string}; equipment?:Name; rule:Rule;
  actions?:{id:string;kind:string;businessDate:string;department:{name:string};custodian:{name:string};note:string}[];
  depreciation?:(State & {amount:string;period:{code:string;status:string}})[] };
type Options = { books:Name[]; departments:Name[]; employees:(Name & {departmentId:string})[]; rules:Rule[];
  equipment:(Name & {workCenter:{departmentId:string}})[]; periods:{id:string;bookId:string;code:string}[] };
type Login = { permissions:string[]; csrfToken:string };
type Dialog = { mode:string; title:string; path:string; payload:Record<string,unknown>; key:string };
const empty:Options = {books:[],departments:[],employees:[],equipment:[],rules:[],periods:[]};
const names:Record<string,string> = {DRAFT:'待验收',ACTIVE:'在用',DISPOSED:'已处置',CALCULATED:'待复核',REVIEWED:'已复核',
  ACCEPT:'验收',TRANSFER:'调拨',COUNT_FOUND:'盘点在位',COUNT_DIFFERENCE:'盘点差异',DISPOSE:'处置'};
const day=(value:string)=>value.slice(0,10);
const choices=(rows:Name[])=>rows.map(row=>({value:row.id,label:row.name}));

export default function Page() { return <ConfigProvider locale={zhCN}><App><Workbench /></App></ConfigProvider>; }

function Workbench(){
  const {message}=App.useApp();
  const [me,setMe]=useState<Login>();
  const [options,setOptions]=useState<Options>(empty);
  const [book,setBook]=useState<string>();
  const [list,setList]=useState<{items:Asset[];total:number;pageSize:number}>({items:[],total:0,pageSize:15});
  const [page,setPage]=useState(1);
  const [q,setQ]=useState('');
  const [detail,setDetail]=useState<Asset>();
  const [dialog,setDialog]=useState<Dialog>();
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [form]=Form.useForm();
  const dept=Form.useWatch('departmentId',form);
  const can=(name:string)=>me?.permissions.includes('finance.asset.'+name);
  usePageLocation([options.books.find(row=>row.id===book)?.name,detail?.name,dialog?.title]);
  useEffect(()=>{
    void api('/auth/me').then(async (user:Login)=>{
      setMe(user);
      if(!user.permissions.includes('finance.asset.read'))return;
      const values:Options=await api('/assets/options');
      setOptions(values);setBook(values.books[0]?.id);
    }).catch((e:Error)=>setError(e.message));
  },[]);
  async function fetchCards(bookId:string,n:number,filter:string){
    return api('/assets/cards?'+new URLSearchParams({bookId,page:String(n),q:filter}));
  }
  useEffect(()=>{ if(book)void fetchCards(book,page,q).then(setList).catch((e:Error)=>setError(e.message)); },[book,page,q]);
  async function show(id:string){
    try {setDetail(await api('/assets/cards/'+id));}catch(e){message.error((e as Error).message);}
  }
  function start(mode:string,title:string,path:string,payload:Record<string,unknown>={},initial={}){
    form.resetFields();form.setFieldsValue(initial);
    setDialog({mode,title,path,payload,key:crypto.randomUUID()});
  }
  async function save(){
    if(!me||!dialog||!book||busy)return;
    const values=await form.validateFields().catch(()=>null);
    if(!values)return;
    setBusy(true);
    try {
      await api('/assets/'+dialog.path,'POST',{...dialog.payload,...values,requestKey:dialog.key},me.csrfToken);
      setDialog(undefined);message.success('资产记录已保存');
      setOptions(await api('/assets/options'));
      setList(await fetchCards(book,page,q));
      if(detail)await show(detail.id);
    }catch(e){message.error((e as Error).message);}finally{setBusy(false);}
  }
  const field=(name:string,label:string,child:React.ReactElement,required=true)=>
    <Form.Item name={name} label={label} rules={required?[{required:true,message:'请填写'+label}]:undefined}>{child}</Form.Item>;
  function fields(){
    switch(dialog?.mode){
      case 'rule':return <>
        {field('title','规则名称',<Input maxLength={100}/>)}
        {field('effectiveOn','生效日期',<Input type="date"/>)}
        {field('months','折旧月数',<InputNumber min={1} max={600} precision={0}/>)}
        {field('residualRate','残值率（%）',<Input inputMode="decimal"/>)}
      </>;
      case 'card':return <>
        {field('name','资产名称',<Input maxLength={100}/>)}
        {field('ruleId','直线法模拟规则',<Select options={options.rules.filter(row=>row.bookId===book).map(row=>({value:row.id,label:row.title+' · '+day(row.effectiveOn)}))}/>)}
        {field('originalValue','原值（人民币）',<Input inputMode="decimal"/>)}
        {field('departmentId','保管部门',<Select options={choices(options.departments)}/>)}
        {field('custodianId','保管人',<Select options={choices(options.employees.filter(row=>row.departmentId===dept))}/>)}
        {field('equipmentId','设备来源（可选）',<Select allowClear options={choices(options.equipment.filter(row=>row.workCenter.departmentId===dept))}/>,false)}
      </>;
      case 'asset-action':return <>
        {dialog.path.endsWith('/transfer')&&<>
          {field('departmentId','接收部门',<Select options={choices(options.departments)}/>)}
          {field('custodianId','接收保管人',<Select options={choices(options.employees.filter(row=>row.departmentId===dept))}/>)}
        </>}
        {field('businessDate','业务日期',<Input type="date" max={businessDate()}/>)}
        {field('note','办理依据',<Input.TextArea maxLength={600}/>)}
      </>;
      case 'depreciate':return field('periodId','开放会计期间',<Select options={options.periods.filter(row=>row.bookId===book).map(row=>({value:row.id,label:row.code}))}/>);
      default:return <p>确认复核本期模拟折旧？</p>;
    }
  }
  function assetAction(kind:string,label:string){
    if(!detail)return;
    start('asset-action',label,'cards/'+detail.id+'/actions/'+kind,{revision:detail.revision},{businessDate:businessDate()});
  }
  return <main className="inventory-page">
    <LocationNavigation/><h1>固定资产</h1>
    <Alert showIcon type="info" message="本工作台使用模拟账套和直线法试算。"/>
    {error&&<Alert type="error" showIcon message={error}/>}
    {me&&!can('read')&&<Alert type="warning" showIcon message="需要固定资产敏感授权"/>}
    {can('read')&&<Space direction="vertical" style={{width:'100%'}}>
      <Space wrap>
        <Select placeholder="选择模拟账套" value={book} options={choices(options.books)} style={{minWidth:180}} onChange={value=>{setBook(value);setPage(1);}}/>
        {can('write')&&book&&<>
          <Button onClick={()=>start('rule','建立模拟规则','rules',{bookId:book},{effectiveOn:businessDate()})}>建立规则</Button>
          <Button type="primary" onClick={()=>start('card','建立资产卡片','cards',{bookId:book})}>建立资产</Button>
        </>}
      </Space>
      {book&&<>
        <Card size="small" title="账套折旧规则">
          {options.rules.filter(row=>row.bookId===book).map(row=><p key={row.id}>{row.title} · {row.months} 月 · 残值 {row.residualRate}% · {day(row.effectiveOn)} 生效</p>)}
        </Card>
        <Input.Search placeholder="搜索资产名称或编号" onSearch={value=>{setQ(value);setPage(1);}} allowClear/>
        {list.items.map(row=><Card size="small" key={row.id} title={row.name} extra={<Tag>{names[row.status]}</Tag>}>
          <p>{row.department.name} · {row.custodian.name} · 原值 ¥{row.originalValue}</p>
          <Button onClick={()=>void show(row.id)}>查看卡片</Button>
        </Card>)}
        {!list.items.length&&<p>暂无资产卡片。</p>}
        <Pagination current={page} pageSize={list.pageSize} total={list.total} showSizeChanger={false} onChange={setPage}/>
      </>}
    </Space>}
    <Drawer width="min(720px, 100vw)" title={detail?.name} open={!!detail} onClose={()=>setDetail(undefined)}>
      {detail&&<>
        <p>{detail.code} · {names[detail.status]} · 原值 ¥{detail.originalValue}</p>
        <p>{detail.department.name} · {detail.custodian.name} · {detail.equipment?.name??'无设备来源'}</p>
        {detail.acceptedOn&&<p>验收 {day(detail.acceptedOn)} {detail.disposedOn?'，处置 '+day(detail.disposedOn):''}</p>}
        <Space wrap>
          {detail.status==='DRAFT'&&can('review')&&<Button onClick={()=>assetAction('accept','验收资产')}>验收</Button>}
          {detail.status==='ACTIVE'&&can('write')&&<>
            <Button onClick={()=>assetAction('transfer','调拨资产')}>调拨</Button>
            <Button onClick={()=>assetAction('count_found','盘点在位')}>盘点在位</Button>
            <Button onClick={()=>assetAction('count_difference','登记差异')}>登记差异</Button>
          </>}
          {detail.status==='ACTIVE'&&can('review')&&<Button danger onClick={()=>assetAction('dispose','处置资产')}>处置</Button>}
          {detail.acceptedOn&&can('write')&&<Button type="primary" onClick={()=>start('depreciate','计算模拟折旧','cards/'+detail.id+'/depreciate')}>计算模拟折旧</Button>}
        </Space>
        <h2>验收与保管历史</h2>
        {detail.actions?.map(row=><Card key={row.id} size="small" title={day(row.businessDate)+' · '+names[row.kind]}>
          {row.department.name} · {row.custodian.name} · {row.note}
        </Card>)}
        <h2>模拟折旧期次</h2>
        {detail.depreciation?.map(row=><Card key={row.id} size="small" title={row.period.code} extra={<Tag>{names[row.status]}</Tag>}>
          <p>折旧金额 ¥{row.amount}</p>
          {can('review')&&row.status==='CALCULATED'&&row.period.status==='OPEN'&&
            <Button onClick={()=>start('review','独立复核折旧','depreciation/'+row.id+'/review',{revision:row.revision})}>复核</Button>}
        </Card>)}
      </>}
    </Drawer>
    <Modal title={dialog?.title} open={!!dialog} onCancel={()=>setDialog(undefined)} onOk={()=>void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{fields()}</Form>
    </Modal>
  </main>;
}
