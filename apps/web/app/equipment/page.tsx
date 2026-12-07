'use client';

import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, InputNumber, Modal, Pagination, Select, Space, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';

type Row = { id: string; code: string; status: string; revision: number };
type Center = { id: string; name: string; dailyMinutes: number; department: { name: string }; _count: { machines: number } };
type Fault = Row & { note: string; occurredAt: string; repairNote?: string; verificationNote?: string };
type Machine = Row & { name: string; model: string; nextCheckOn?: string; checkEveryDays: number; workCenter: Center;
  checks: { id: string; checkedOn: string; note: string; result: string }[]; faults: Fault[] };
type Downtime = { items: { code: string; equipment: { name: string; workCenter: { name: string } }; seconds: number }[]; totalSeconds: number; asOf: string };
type Session = { permissions: string[]; csrfToken: string };
type Dialog = { mode: string; label: string; path: string; data: Record<string, unknown>; key: string };
const status: Record<string, string> = { ACTIVE: '在用', RETIRED: '已停用', REPORTED: '待开修', REPAIRING: '维修中',
  AWAITING_VERIFY: '待复机', RESTORED: '已恢复', PASS: '通过', FAIL: '异常' };
const names: Record<string, string> = { machines: '设备台账', centers: '工作中心', downtime: '停机分析' };
const localTime = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', dateStyle: 'short', timeStyle: 'medium' });
const minutes = (seconds: number) => (seconds / 60).toFixed(1) + ' 分钟';

export default function Page() {
  return <ConfigProvider locale={zhCN}><App><Workbench /></App></ConfigProvider>;
}

function Workbench() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Session>();
  const [tab, setTab] = useState('machines');
  const [options, setOptions] = useState<{ departments: { id: string; name: string }[]; centers: Center[] }>({ departments: [], centers: [] });
  const [list, setList] = useState<{ items: Machine[]; total: number }>({ items: [], total: 0 });
  const [detail, setDetail] = useState<Machine>();
  const [downtime, setDowntime] = useState<Downtime>();
  const [from, setFrom] = useState(businessDate);
  const [through, setThrough] = useState(businessDate);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const can = (p: string) => me?.permissions.includes('equipment.' + p);
  const canRead = can('read');
  usePageLocation([names[tab], detail?.name, dialog?.label]);

  useEffect(() => { void api('/auth/me').then(setMe).catch((e: Error) => setError(e.message)); }, []);
  async function machines(n: number, q: string) { return api('/equipment/machines?' + new URLSearchParams({ page: String(n), q })); }
  useEffect(() => {
    if (canRead) void api('/equipment/options').then(setOptions).catch((e: Error) => setError(e.message));
  }, [canRead]);
  useEffect(() => {
    if (canRead && tab === 'machines') void machines(page, query).then(setList).catch((e: Error) => setError(e.message));
  }, [canRead, tab, page, query]);
  async function open(id: string) {
    try { setDetail(await api('/equipment/machines/' + id)); } catch (e) { message.error((e as Error).message); }
  }
  async function loadDowntime() {
    if (!from || !through) { message.error('请选择起止日期'); return; }
    try { setDowntime(await api('/equipment/downtime?' + new URLSearchParams({ from, through }))); }
    catch (e) { message.error((e as Error).message); }
  }
  function start(mode: string, label: string, path: string, data: Record<string, unknown> = {}, initial = {}) {
    form.resetFields();
    form.setFieldsValue(initial);
    setDialog({ mode, label, path, data, key: crypto.randomUUID() });
  }
  async function save() {
    if (!dialog || !me || busy) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setBusy(true);
    try {
      const payload = { ...dialog.data, ...values, requestKey: dialog.key };
      if (dialog.mode === 'fault') payload.occurredAt = new Date(values.occurredAt + ':00+08:00').toISOString();
      await api('/equipment/' + dialog.path, 'POST', payload, me.csrfToken);
      setDialog(undefined);
      message.success('设备记录已保存');
      setOptions(await api('/equipment/options'));
      if (tab === 'machines') setList(await machines(page, query));
      if (detail) await open(detail.id);
    } catch (e) { message.error((e as Error).message); } finally { setBusy(false); }
  }
  const field = (name: string, text: string, child: React.ReactElement) =>
    <Form.Item name={name} label={text} rules={[{ required: true, message: '请填写' + text }]}>{child}</Form.Item>;
  function fields() {
    switch (dialog?.mode) {
      case 'center': return <>
        {field('departmentId', '部门', <Select options={options.departments.map(row => ({ value: row.id, label: row.name }))} />)}
        {field('name', '工作中心名称', <Input maxLength={100} />)}
        {field('dailyMinutes', '单台设备日名义分钟', <InputNumber min={1} max={1440} precision={0} />)}
      </>;
      case 'machine':
      case 'edit': return <>
        {dialog.mode === 'machine' && field('workCenterId', '工作中心', <Select options={options.centers.map(row => ({ value: row.id, label: row.name }))} />)}
        {field('name', '设备名称', <Input maxLength={100} />)}
        {field('model', '规格型号', <Input maxLength={100} />)}
        {dialog.mode === 'machine' && field('commissionedOn', '投用日期', <Input type="date" max={businessDate()} />)}
        {field('checkEveryDays', '点检间隔（天）', <InputNumber min={1} max={365} precision={0} />)}
      </>;
      case 'inspection': return <>
        {field('result', '点检结论', <Select options={['PASS','FAIL'].map(value => ({ value, label: status[value] }))} />)}
        {field('note', '点检说明', <Input.TextArea maxLength={500} />)}
      </>;
      case 'fault': return <>
        {field('occurredAt', '停机时刻（北京时间）', <Input type="datetime-local" />)}
        {field('note', '故障说明', <Input.TextArea maxLength={500} />)}
      </>;
      case 'transition': return field('note', '操作记录（以打开表单时刻登记）', <Input.TextArea maxLength={500} />);
      default: return <p>确认停用设备？</p>;
    }
  }
  return <main className="inventory-page">
    <LocationNavigation /><h1>设备与工作中心</h1>
    {error && <Alert type="error" showIcon message={error} />}
    {me && !canRead && <Alert type="warning" showIcon message="设备台账需要岗位授权" />}
    {canRead && <>
      <Tabs activeKey={tab} items={Object.entries(names).map(([key,label]) => ({key,label}))} onChange={setTab} />
      {tab === 'centers' && <Space direction="vertical" style={{ width: '100%' }}>
        {can('manage') && <Button type="primary" onClick={() => start('center', '新建工作中心', 'centers')}>新建工作中心</Button>}
        {options.centers.map(row => <Card key={row.id} title={row.name} size="small">
          {row.department.name} · {row._count.machines} 台在用 · 单台日名义 {row.dailyMinutes} 分钟 · 当前名义合计 {row.dailyMinutes * row._count.machines} 分钟
        </Card>)}
      </Space>}
      {tab === 'machines' && <Space direction="vertical" style={{ width: '100%' }}>
        <Space wrap><Input.Search placeholder="查设备名称、编号或工作中心" onSearch={q=>{setQuery(q);setPage(1);}} allowClear />
          {can('manage') && <Button type="primary" onClick={() => start('machine', '新建设备', 'machines', {}, { commissionedOn: businessDate(), checkEveryDays: 7 })}>新建设备</Button>}</Space>
        {list.items.map(row => <Card size="small" key={row.id} title={row.name} extra={<Tag>{status[row.faults[0]?.status ?? row.status]}</Tag>}>
          <p>{row.workCenter.name} · {row.model}</p>
          <p>下次点检 {row.nextCheckOn}{row.nextCheckOn && row.status === 'ACTIVE' && row.nextCheckOn < businessDate() ? '（已逾期）' : ''}</p>
          <Button onClick={() => void open(row.id)}>查看设备</Button>
        </Card>)}
        {!list.items.length && <p>暂无设备记录。</p>}
        <Pagination total={list.total} pageSize={15} current={page} onChange={setPage} showSizeChanger={false} />
      </Space>}
      {tab === 'downtime' && <Space direction="vertical" style={{ width: '100%' }}>
        <Space wrap><label>起始日 <input type="date" value={from} onChange={e=>setFrom(e.target.value)} /></label>
          <label>结束日 <input type="date" value={through} onChange={e=>setThrough(e.target.value)} /></label>
          <Button onClick={() => void loadDowntime()}>查询停机</Button></Space>
        {downtime && <><p>累计停机 {minutes(downtime.totalSeconds)} · 截至 {localTime.format(new Date(downtime.asOf))}</p>
          {downtime.items.map(row => <Card key={row.code} size="small" title={row.equipment.name}>{row.equipment.workCenter.name} · {minutes(row.seconds)} · {row.code}</Card>)}
          {!downtime.items.length && <p>区间内无停机记录。</p>}
        </>}
      </Space>}
    </>}
    <Drawer width="min(720px, 100vw)" title={detail?.name} open={!!detail} onClose={() => setDetail(undefined)}>
      {detail && <>
        <p>{detail.code} · {detail.model} · {detail.workCenter.name} · {status[detail.status]}</p>
        <Space wrap>
          {detail.status === 'ACTIVE' && can('manage') && <>
            <Button onClick={() => start('edit','更新设备档案','machines/'+detail.id+'/edit',{revision:detail.revision},
              {name:detail.name,model:detail.model,checkEveryDays:detail.checkEveryDays})}>编辑</Button>
            <Button onClick={() => start('retire','停用设备','machines/'+detail.id+'/retire',{revision:detail.revision})}>停用</Button>
          </>}
          {detail.status === 'ACTIVE' && can('inspect') && <>
            <Button onClick={() => start('inspection','登记点检','machines/'+detail.id+'/inspect')}>登记点检</Button>
            <Button onClick={() => start('fault','登记故障','machines/'+detail.id+'/fault')}>登记故障</Button>
          </>}
        </Space>
        <h2>故障与维修</h2>
        {detail.faults.map(row => <Card key={row.id} size="small" title={localTime.format(new Date(row.occurredAt))} extra={<Tag>{status[row.status]}</Tag>}>
          <p>{row.note}</p>{row.repairNote && <p>维修：{row.repairNote}</p>}{row.verificationNote && <p>复机：{row.verificationNote}</p>}
          {[{ old: 'REPORTED', permission: 'repair', name:'start', label: '开始维修' },
            { old:'REPAIRING', permission:'repair', name:'repair', label:'提交维修完工' },
            { old:'AWAITING_VERIFY', permission:'verify', name:'restore', label:'验证复机' }]
            .filter(a => a.old === row.status && can(a.permission)).map(a => <Button key={a.name}
              onClick={() => start('transition',a.label,'faults/'+row.id+'/'+a.name,{revision:row.revision,at:new Date().toISOString()})}>{a.label}</Button>)}
        </Card>)}
        <h2>点检记录</h2>
        {detail.checks.map(row => <Card key={row.id} size="small" title={row.checkedOn.slice(0,10)} extra={<Tag>{status[row.result]}</Tag>}>{row.note}</Card>)}
      </>}
    </Drawer>
    <Modal open={!!dialog} title={dialog?.label} onCancel={() => setDialog(undefined)} onOk={()=>void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{fields()}</Form>
    </Modal>
  </main>;
}
