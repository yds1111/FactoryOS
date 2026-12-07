'use client';

import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, Modal, Pagination, Select, Space, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';

type Source = { id:string; code:string; title:string };
type Actor = { id:string; permissions:string[]; csrfToken:string };
type Person = { id:string; name:string };
type RecordState = { id:string; status:string; revision:number };
type Delegation = { id:string; delegateId:string; startsOn:string; endsOn:string; revokedAt?:string; revision:number };
type Step = { id:string; stage:number; reviewerId:string; reviewer:{employee:{name:string}}; status:string; note?:string;
  dueOn:string; actedBy?:{employee:{name:string}}; delegations:Delegation[] };
type Approval = RecordState & { code:string; note:string; createdById:string; steps:Step[] };
type Follow = RecordState & { code:string; title:string; dueOn:string; ownerId:string; createdById:string; document?:Source; task?:Source;
  owner:{employee:{name:string}}; requests?:Approval[] };
type Notice = { id:string; title:string; followUpId:string; readAt?:string };
type Link = { id:string; originalName:string; size:number; href:string };
type Dialog = { mode:string; title:string; path:string; data:Record<string,unknown>; key:string };
const sourceNames:Record<string,string>={sales:'销售订单',works:'生产工单',tasks:'员工任务'};
const fileNames:Record<string,string>={customers:'客户档案',suppliers:'供应商档案',products:'产品档案',contracts:'业务合同',reports:'工作日报或报工',
  designs:'研发设计版本',deliveries:'交付记录',returns:'销售退货',quality:'质量记录',labor:'劳动合同',
  purchaseRequests:'采购申请',purchaseOrders:'采购订单',purchaseQuotes:'采购询价'};
const status:Record<string,string>={OPEN:'待提交',REVIEW:'审批中',PENDING:'待处理',APPROVED:'已批准',REJECTED:'已拒绝'};
const names:Record<string,string>={follow:'单据跟进',files:'统一文件入口',inbox:'站内提醒'};
const date=(v:string)=>v.slice(0,10);
const choices=(rows:Person[])=>rows.map(row=>({value:row.id,label:row.name}));
const labeled=(rows:Record<string,string>)=>Object.entries(rows).map(([value,label])=>({value,label}));

export default function Page(){return <ConfigProvider locale={zhCN}><App><Workbench/></App></ConfigProvider>;}

function Workbench(){
  const {message}=App.useApp();
  const [me,setMe]=useState<Actor>();
  const [tab,setTab]=useState('follow');
  const [list,setList]=useState<{items:Follow[];total:number;pageSize:number}>({items:[],total:0,pageSize:15});
  const [notices,setNotices]=useState<Notice[]>([]);
  const [links,setLinks]=useState<Link[]>();
  const [detail,setDetail]=useState<Follow>();
  const [dialog,setDialog]=useState<Dialog>();
  const [sources,setSources]=useState<Source[]>([]);
  const [people,setPeople]=useState<Person[]>([]);
  const [query,setQuery]=useState('');
  const [page,setPage]=useState(1);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [form]=Form.useForm();
  const [filesForm]=Form.useForm();
  const fileKind=Form.useWatch('kind',filesForm);
  const can=(p:string)=>me?.permissions.includes('oa.'+p);
  const canRead=can('read');
  usePageLocation([names[tab],detail?.title,dialog?.title]);
  useEffect(()=>{void api('/auth/me').then(setMe).catch((e:Error)=>setError(e.message));},[]);
  const fetchList=(n:number,q:string)=>api('/oa/follow-ups?'+new URLSearchParams({page:String(n),q}));
  useEffect(()=>{
    if(!canRead)return;
    if(tab==='follow')void fetchList(page,query).then(setList).catch((e:Error)=>setError(e.message));
    if(tab==='inbox')void api('/oa/inbox').then(setNotices).catch((e:Error)=>setError(e.message));
  },[canRead,tab,page,query]);
  async function open(id:string){
    try{setDetail(await api('/oa/follow-ups/'+id));}catch(e){message.error((e as Error).message);}
  }
  function start(mode:string,title:string,path:string,data:Record<string,unknown>={},initial={}){
    form.resetFields();form.setFieldsValue(initial);setDialog({mode,title,path,data,key:crypto.randomUUID()});
  }
  async function chooseSource(kind:string,q=''){
    try{setSources(await api('/oa/sources?'+new URLSearchParams({kind,q})));}
    catch(e){setSources([]);message.error((e as Error).message);}
  }
  async function loadPeople(path:string){
    try{setPeople(await api('/oa/'+path));}catch(e){setPeople([]);message.error((e as Error).message);}
  }
  async function save(){
    if(!dialog||!me||busy)return;
    const values=await form.validateFields().catch(()=>null);
    if(!values)return;
    setBusy(true);
    try{
      await api('/oa/'+dialog.path,'POST',{...dialog.data,...values,requestKey:dialog.key},me.csrfToken);
      setDialog(undefined);message.success('OA 记录已保存');
      setList(await fetchList(page,query));
      if(detail)await open(detail.id);
    }catch(e){message.error((e as Error).message);}finally{setBusy(false);}
  }
  const field=(name:string|(string|number)[],label:string,child:React.ReactElement)=>
    <Form.Item name={name} label={label} rules={[{required:true,message:'请填写'+label}]}>{child}</Form.Item>;
  function fields(){
    switch(dialog?.mode){
      case 'follow':return <>
        {field('kind','来源模块',<Select options={labeled(sourceNames)} onChange={kind=>{
          form.setFieldsValue({sourceId:undefined,ownerId:undefined});setPeople([]);void chooseSource(kind);
        }}/>)}
        {field('sourceId','源单据',<Select showSearch filterOption={false} onSearch={q=>void chooseSource(form.getFieldValue('kind'),q)}
          options={sources.map(row=>({value:row.id,label:row.code+' · '+row.title}))}
          onChange={id=>{form.setFieldValue('ownerId',undefined);void loadPeople('owners?'+new URLSearchParams({kind:form.getFieldValue('kind'),id}));}}/>)}
        {field('ownerId','跟进负责人',<Select options={choices(people)}/>)}
        {field('title','跟进主题',<Input maxLength={120}/>)}
        {field('dueOn','跟进截止日',<Input type="date" min={businessDate()}/>)}
      </>;
      case 'submit':return <>
        {field('note','审批事项',<Input.TextArea maxLength={600}/>)}
        <Form.List name="stages">{(rows,{add,remove})=><>
          {rows.map(row=><Card key={row.key} title={'第 '+(row.name+1)+' 阶段'} size="small">
            {field([row.name,'reviewerIds'],'审核人（多人时会签）',<Select mode="multiple" maxCount={5}
              options={choices(people.filter(person=>person.id!==detail?.ownerId&&person.id!==detail?.createdById&&person.id!==me?.id))}/>)}
            {field([row.name,'dueOn'],'审批截止日',<Input type="date" max={detail?date(detail.dueOn):undefined}/>)}
            {rows.length>1&&<Button onClick={()=>remove(row.name)}>移除阶段</Button>}
          </Card>)}
          <Button disabled={rows.length>=5} onClick={()=>add({dueOn:businessDate()})}>添加下一阶段</Button>
        </>}</Form.List>
      </>;
      case 'decide':return field('note','办理意见',<Input.TextArea maxLength={600}/>);
      case 'delegate':return <>
        {field('delegateId','代理人',<Select options={choices(people.filter(row=>row.id!==detail?.ownerId&&row.id!==detail?.createdById
          &&!detail?.requests?.find(item=>item.status==='PENDING')?.steps.some(step=>step.reviewerId===row.id)))}/>)}
        {field('startsOn','代理开始日',<Input type="date" min={businessDate()}/>)}
        {field('endsOn','代理结束日',<Input type="date" min={businessDate()}/>)}
      </>;
      default:return <p>确认{dialog?.title}？</p>;
    }
  }
  const owns=me?.id===detail?.ownerId||me?.id===detail?.createdById;
  function approvalView(approval:Approval){
    const currentStage=Math.min(...approval.steps.filter(row=>row.status==='PENDING').map(row=>row.stage));
    const pending=approval.status==='PENDING';
    const context='approvals/'+approval.id;
    return <Card key={approval.id} size="small" title={approval.code} extra={<Tag>{status[approval.status]}</Tag>}>
      <p>{approval.note}</p>
      {approval.steps.map(step=>{
        const direct=step.reviewerId===me?.id;
        const proxy=step.delegations.some(row=>row.delegateId===me?.id&&!row.revokedAt&&date(row.startsOn)<=businessDate()&&date(row.endsOn)>=businessDate());
        const available=pending&&step.status==='PENDING';
        return <Card key={step.id} size="small" title={'第 '+step.stage+' 阶段 · '+step.reviewer.employee.name} extra={<Tag>{status[step.status]}</Tag>}>
          <p>办理期限 {date(step.dueOn)} {step.actedBy&&' · 实际处理 '+step.actedBy.employee.name}</p>
          {step.note&&<p>{step.note}</p>}
          {available&&can('review')&&<Space wrap>
            {step.stage===currentStage&&(direct||proxy)&&[true,false].map(approve=>
              <Button key={String(approve)} type={approve?'primary':'default'} onClick={()=>start('decide',approve?'批准':'拒绝',context+'/decide',
                {approve,stepId:step.id,revision:approval.revision})}>{approve?'批准':'拒绝'}</Button>)}
            {direct&&<Button onClick={()=>{void loadPeople('follow-ups/'+detail?.id+'/reviewers');
              start('delegate','设置代理',context+'/delegate',{stepId:step.id,revision:approval.revision},{startsOn:businessDate(),endsOn:businessDate()});
            }}>设置代理</Button>}
            {direct&&step.delegations.filter(row=>!row.revokedAt).map(row=><Button key={row.id} onClick={()=>start('confirm','撤销代理',
              'delegations/'+row.id+'/revoke',{revision:row.revision})}>撤销 {date(row.startsOn)} 至 {date(row.endsOn)} 代理</Button>)}
          </Space>}
        </Card>;
      })}
      {pending&&owns&&can('manage')&&approval.steps.some(row=>row.stage===currentStage&&row.status==='PENDING'&&date(row.dueOn)<businessDate())&&
        <Button onClick={()=>start('confirm','生成逾期提醒',context+'/remind',{revision:approval.revision})}>生成逾期提醒</Button>}
    </Card>;
  }
  return <main className="inventory-page">
    <LocationNavigation/><h1>OA 协作</h1>
    {error&&<Alert showIcon type="error" message={error}/>}
    {me&&!canRead&&<Alert showIcon type="warning" message="OA 协作需要岗位授权"/>}
    {canRead&&<>
      <Tabs activeKey={tab} items={labeled(names).map(({value,label})=>({key:value,label}))} onChange={setTab}/>
      {tab==='follow'&&<Space direction="vertical" style={{width:'100%'}}>
        <Space wrap><Input.Search placeholder="搜索跟进主题或编号" onSearch={q=>{setQuery(q);setPage(1);}} allowClear/>
          {can('manage')&&<Button type="primary" onClick={()=>{setPeople([]);void chooseSource('sales');
            start('follow','新建跟进','follow-ups',{},{kind:'sales',dueOn:businessDate()});}}>新建跟进</Button>}</Space>
        {list.items.map(row=><Card key={row.id} size="small" title={row.title} extra={<Tag>{status[row.status]}</Tag>}>
          <p>{(row.document??row.task)?.code} · {row.owner.employee.name} · {date(row.dueOn)}</p>
          <Button onClick={()=>void open(row.id)}>查看跟进</Button>
        </Card>)}
        {!list.items.length&&<p>暂无授权跟进事项。</p>}
        <Pagination current={page} total={list.total} pageSize={list.pageSize} onChange={setPage} showSizeChanger={false}/>
      </Space>}
      {tab==='files'&&<>
        <Form form={filesForm} initialValues={{kind:'customers'}} layout="vertical" onFinish={async values=>{
          setLinks(undefined);
          try{setLinks(await api('/oa/files?'+new URLSearchParams(Object.entries(values).flatMap(([key,value])=>typeof value==='string'&&value.trim()?[[key,value.trim()]]:[]))));}catch(e){message.error((e as Error).message);}
        }}>
          <Form.Item name="kind" label="文件所属模块" rules={[{required:true}]}><Select options={labeled(fileNames)} onChange={()=>{setLinks(undefined);
            filesForm.setFieldsValue({version:undefined,versionId:undefined,sourceId:undefined});}}/></Form.Item>
          <Form.Item name="sourceId" label={fileKind==='designs'?'研发设计版本 ID':'业务编号、产品 SKU 或记录 ID'} rules={[{required:true,message:'请输入原记录编号或 ID'}]}><Input/></Form.Item>
          {fileKind==='purchaseOrders'&&<Form.Item name="version" label="采购订单版本号（可选）"><Input inputMode="numeric"/></Form.Item>}
          {fileKind==='products'&&<Form.Item name="versionId" label="产品版本 ID（可选）"><Input/></Form.Item>}
          <Button htmlType="submit" type="primary">查找附件</Button>
        </Form>
        {links?.map(row=><Card key={row.id} size="small"><a href={row.href}>{row.originalName}</a> · {Math.ceil(row.size/1024)} KB</Card>)}
        {links?.length===0&&<p>该来源没有附件。</p>}
      </>}
      {tab==='inbox'&&<Space direction="vertical" style={{width:'100%'}}>
        {notices.map(row=><Card key={row.id} title={row.title} size="small" extra={<Tag>{row.readAt?'已读':'已升级提醒'}</Tag>}>
          <Space wrap><Button onClick={()=>void open(row.followUpId)}>查看跟进</Button>
            {!row.readAt&&<Button onClick={async()=>{
              try{await api('/oa/inbox/'+row.id+'/read','POST',{requestKey:crypto.randomUUID()},me?.csrfToken);setNotices(await api('/oa/inbox'));}
              catch(e){message.error((e as Error).message);}
            }}>标为已读</Button>}</Space>
        </Card>)}
        {!notices.length&&<p>暂无升级提醒。</p>}
      </Space>}
    </>}
    <Drawer width="min(760px, 100vw)" open={!!detail} title={detail?.title} onClose={()=>setDetail(undefined)}>
      {detail&&<>
        <p>{detail.code} · {status[detail.status]} · 负责人 {detail.owner.employee.name}</p>
        <p>来源 {(detail.document??detail.task)?.title} · {(detail.document??detail.task)?.code}</p>
        {owns&&can('manage')&&['OPEN','REJECTED'].includes(detail.status)&&<Button type="primary" onClick={()=>{
          void loadPeople('follow-ups/'+detail.id+'/reviewers');
          start('submit','发起多级审批','follow-ups/'+detail.id+'/submit',{revision:detail.revision},{stages:[{dueOn:businessDate()}]});
        }}>发起审批</Button>}
        {detail.requests?.map(approvalView)}
      </>}
    </Drawer>
    <Modal open={!!dialog} title={dialog?.title} onCancel={()=>setDialog(undefined)} onOk={()=>void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{fields()}</Form>
    </Modal>
  </main>;
}
