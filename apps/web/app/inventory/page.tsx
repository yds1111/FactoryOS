'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Descriptions, Drawer, Form, Input, Modal, Pagination, Select, Space, Spin, Switch, Table, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import './inventory.css';
type Kind = 'warehouses' | 'locations';
type Me = { id: string; csrfToken: string; permissions: string[]; mustChangePassword: boolean };
type Option = { id: string; code?: string; name: string };
type Row = { id: string; code: string; name: string; active: boolean; revision: number; kind?: string; departmentId?: string; supplierId?: string; warehouseId?: string; department?: Option; supplier?: Option; warehouse?: Option; _count?: { locations: number }; createdAt: string };
const kinds: Record<string,string> = { RAW:'原料仓', WIP:'半成品仓', FINISHED:'成品仓', QUARANTINE:'隔离／不良仓', LINE_SIDE:'线边仓', OUTSOURCE:'外协仓', TRANSIT:'在途仓' };
function Inventory() {
  const { message } = App.useApp();
  const [me,setMe]=useState<Me|null>(null),[ready,setReady]=useState(false),[error,setError]=useState('');
  const [kind,setKind]=useState<Kind>('warehouses'),[q,setQ]=useState(''),[active,setActive]=useState<string>(),[warehouseId,setWarehouseId]=useState<string>(),[page,setPage]=useState(1),[refresh,setRefresh]=useState(0);
  const [items,setItems]=useState<Row[]>([]),[total,setTotal]=useState(0),[loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
  const [options,setOptions]=useState<{departments:Option[];suppliers:Option[]}>({departments:[],suppliers:[]}),[warehouses,setWarehouses]=useState<Option[]>([]);
  const [edit,setEdit]=useState<Row|null>(),[detail,setDetail]=useState<Row|null>(null); const [form]=Form.useForm();
  const key=useRef(''); const warehouseKind=Form.useWatch('kind',form);
  const allowed=!!me?.permissions.includes('inventory.read')&&!me.mustChangePassword;
  const writable=!!me?.permissions.includes('inventory.write');
  usePageLocation([kind==='warehouses'?'仓库档案':'库位档案',detail&&`${detail.name}详情`,edit!==undefined&&(edit?'编辑档案':'新建档案')]);
  useEffect(()=>{let alive=true;api('/auth/me').then(m=>{if(alive)setMe(m);}).catch(e=>{if(alive)setError((e as Error).message);}).finally(()=>{if(alive)setReady(true);});return()=>{alive=false;};},[]);
  useEffect(()=>{
    if(!allowed)return;let alive=true;setLoading(true);setError('');
    const query=new URLSearchParams({page:String(page),pageSize:'15',q});if(active)query.set('active',active);if(kind==='locations'&&warehouseId)query.set('warehouseId',warehouseId);
    api(`/inventory/${kind}?${query}`).then(data=>{if(alive){setItems(data.items);setTotal(data.total);}}).catch(e=>{if(alive){setError((e as Error).message);setItems([]);setTotal(0);}}).finally(()=>{if(alive)setLoading(false);});
    return()=>{alive=false;};
  },[allowed,kind,q,active,warehouseId,page,refresh]);
  async function action(fn:()=>Promise<void>){setBusy(true);setError('');try{await fn();}catch(e){setError((e as Error).message);}finally{setBusy(false);}}
  async function searchWarehouses(search=''){const result=await api(`/inventory/warehouses?pageSize=100&q=${encodeURIComponent(search)}`);setWarehouses(result.items);}
  async function open(row?:Row){await action(async()=>{
    const [opts,full]=await Promise.all([api('/inventory/options'),row?api(`/inventory/${kind}/${row.id}`):Promise.resolve(null)]);
    setOptions(opts);await searchWarehouses();form.resetFields();
    form.setFieldsValue(full?{code:full.code,name:full.name,active:full.active,kind:full.kind,departmentId:full.departmentId,supplierId:full.supplierId,warehouseId:full.warehouseId}:{active:true,kind:'RAW',warehouseId,departmentId:opts.departments.length===1?opts.departments[0].id:undefined});
    key.current=crypto.randomUUID();setEdit(full);
  });}
  async function save(values:Record<string,unknown>){await action(async()=>{
    const body:Record<string,unknown>={code:values.code,name:values.name,active:values.active,requestKey:key.current,...(edit?{revision:edit.revision}:{})};
    if(kind==='warehouses')Object.assign(body,{kind:values.kind,departmentId:values.departmentId,supplierId:values.kind==='OUTSOURCE'?values.supplierId:null});
    else body.warehouseId=values.warehouseId;
    await api(`/inventory/${kind}${edit?`/${edit.id}`:''}`,edit?'PATCH':'POST',body,me!.csrfToken);setEdit(undefined);setRefresh(v=>v+1);message.success('已保存并记录操作日志');
  });}
  if(!ready)return <Spin />;
  if(!allowed)return <main><Card title="库存基础档案"><Alert type="warning" message={error||'需要库存查看权限；初次登录请先修改密码。'}/><a href="/organization">前往登录与组织权限</a></Card></main>;
  return <main className="inventory-page"><Card title="库存基础档案" extra={<a href="/stock">库存业务</a>}>
    <p>维护仓库及库位。<a href="/stock">进入库存单据、收发存与预留 →</a></p>
    {error&&<Alert type="error" message={error} showIcon closable onClose={()=>setError('')}/>}
    <Tabs activeKey={kind} onChange={value=>{setKind(value as Kind);setPage(1);setDetail(null);setEdit(undefined);setItems([]);void action(()=>searchWarehouses());}} items={[{key:'warehouses',label:'仓库档案'},{key:'locations',label:'库位档案'}]}/>
    <Space wrap className="inventory-toolbar">
      <Input.Search aria-label="搜索编号或名称" placeholder="搜索编号或名称" allowClear onSearch={value=>{setQ(value);setPage(1);}}/>
      <Select aria-label="启用状态" placeholder="全部状态" allowClear value={active} onChange={value=>{setActive(value);setPage(1);}} options={[{value:'true',label:'启用'},{value:'false',label:'停用'}]}/>
      {kind==='locations'&&<Select aria-label="筛选仓库" placeholder="搜索仓库筛选" allowClear showSearch filterOption={false} value={warehouseId} onSearch={v=>void action(()=>searchWarehouses(v))} onChange={value=>{setWarehouseId(value);setPage(1);}} options={warehouses.map(w=>({value:w.id,label:`${w.code} · ${w.name}`}))}/>}
      {writable&&<Button type="primary" loading={busy} onClick={()=>void open()}>新建{kind==='warehouses'?'仓库':'库位'}</Button>}
      <Button onClick={()=>setRefresh(v=>v+1)}>刷新</Button>
    </Space>
    <Table<Row> rowKey="id" dataSource={items} loading={loading} pagination={false} scroll={{x:650}} columns={[
      {title:'编号',dataIndex:'code'},{title:'名称',dataIndex:'name'},
      {title:kind==='warehouses'?'类型／部门':'所属仓库',render:(_,r)=>kind==='warehouses'?`${kinds[r.kind!]??r.kind} · ${r.department?.name}`:r.warehouse?.name},
      {title:'状态',render:(_,r)=><Tag color={r.active?'green':'default'}>{r.active?'启用':'停用'}</Tag>},
      {title:'操作',render:(_,r)=><Space wrap><Button onClick={()=>void action(async()=>setDetail(await api(`/inventory/${kind}/${r.id}`)))}>详情</Button>{writable&&<Button onClick={()=>void open(r)}>编辑／停用</Button>}{kind==='warehouses'&&<Button onClick={()=>{setWarehouseId(r.id);setWarehouses([r]);setKind('locations');setPage(1);}}>查看库位</Button>}</Space>},
    ]}/>
    <Pagination current={page} pageSize={15} total={total} showSizeChanger={false} onChange={setPage} showTotal={n=>`共 ${n} 条`}/>
  </Card>
  <Drawer title="档案详情" open={!!detail} onClose={()=>setDetail(null)} width={440}><LocationNavigation />{detail&&<Descriptions column={1} bordered items={[
    {key:'code',label:'编号',children:detail.code},{key:'name',label:'名称',children:detail.name},
    {key:'status',label:'状态',children:detail.active?'启用':'停用'},{key:'revision',label:'版本',children:detail.revision},
    {key:'place',label:'所属',children:detail.department?.name??detail.warehouse?.name},
    ...(detail.kind?[{key:'kind',label:'类型',children:kinds[detail.kind]},{key:'supplier',label:'外协供应商',children:detail.supplier?.name??'无'},{key:'locations',label:'库位数量',children:detail._count?.locations}]:[]),
    {key:'created',label:'创建时间（北京时间）',children:new Date(detail.createdAt).toLocaleString('zh-CN',{timeZone:'Asia/Shanghai'})},
  ]}/>}</Drawer>
  <Modal title={`${edit?'编辑':'新建'}${kind==='warehouses'?'仓库':'库位'}`} open={edit!==undefined} onCancel={()=>setEdit(undefined)} onOk={()=>form.submit()} confirmLoading={busy} okText="保存" cancelText="取消" destroyOnHidden><LocationNavigation />
    {error&&<Alert type="error" message={error} showIcon/>}
    <Form form={form} layout="vertical" onFinish={save} onValuesChange={()=>{key.current=crypto.randomUUID();}}>
      <Form.Item name="code" label="编号（英文、数字、下划线或短横线）" rules={[{required:true,pattern:/^[A-Za-z0-9][A-Za-z0-9_-]{1,39}$/}]}><Input maxLength={40}/></Form.Item>
      <Form.Item name="name" label="名称" rules={[{required:true,max:100}]}><Input maxLength={100}/></Form.Item>
      {kind==='warehouses'?<>
        <Form.Item name="kind" label="仓库类型" rules={[{required:true}]}><Select options={Object.entries(kinds).map(([value,label])=>({value,label}))}/></Form.Item>
        <Form.Item name="departmentId" label="负责部门" rules={[{required:true}]}><Select options={options.departments.map(o=>({value:o.id,label:o.name}))}/></Form.Item>
        {warehouseKind==='OUTSOURCE'&&<Form.Item name="supplierId" label="审核通过的外协供应商" rules={[{required:true}]}><Select options={options.suppliers.map(o=>({value:o.id,label:`${o.code} · ${o.name}`}))}/></Form.Item>}
      </>:<Form.Item name="warehouseId" label="所属仓库" rules={[{required:true}]}><Select showSearch filterOption={false} onSearch={v=>void action(()=>searchWarehouses(v))} options={warehouses.map(w=>({value:w.id,label:`${w.code} · ${w.name}`}))}/></Form.Item>}
      <Form.Item name="active" label="启用状态" valuePropName="checked"><Switch checkedChildren="启用" unCheckedChildren="停用"/></Form.Item>
      <p>有库存或占用的库位不能停用；已有记录的归属不可随意变更。</p>
    </Form>
  </Modal></main>;
}
export default function InventoryPage(){return <ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#136b61',controlHeight:44}}}><App><Inventory/></App></ConfigProvider>;}
