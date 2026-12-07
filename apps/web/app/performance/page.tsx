'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, Modal, Pagination, Select, Space, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';

type Session = { id: string; permissions: string[]; csrfToken: string };
type Option = { id: string; name: string; employeeId?: string };
type State = { id: string; status: string; revision: number };
type Metric = { id: string; code: string; label: string; description: string; weight: string };
type Template = State & { title: string; version: number; createdById: string; department: Option; metrics: Metric[] };
type Cycle = State & { title: string; startsOn: string; endsOn: string; appealBy: string; department: Option };
type Row = State & { code: string; employeeName: string; employeeNo: string; cycle: Cycle; appeal?: { status: string } };
type Detail = Row & {
  cycle: Cycle & { kpiVersion: Template };
  actions: { own: boolean; assigned: boolean; canResolve: boolean };
  scores: { metricId: string; phase: string; value: string }[];
  selfComment?: string; supervisorComment?: string; supervisorTotal?: string;
  evidence: { id: string; note: string; workReport?: { code: string }; qualityRecord?: { code: string } }[];
  appeal?: State & { reason: string; conclusion?: string };
};
type Settings = { departments: Option[]; employees: Option[]; evaluators: Option[]; templates: Template[]; cycles: Cycle[] };
type Dialog = { mode: string; path: string; title: string; payload: Record<string, unknown>; key: string };
const status: Record<string, string> = {
  DRAFT: '草稿 / 待自评', APPROVED: '已批准', OPEN: '开放', CLOSED: '已关闭',
  SELF_SUBMITTED: '已自评', EVALUATED: '待发布', PUBLISHED: '已发布', RESOLVED: '已处理',
};
const blank: Settings = { departments: [], employees: [], evaluators: [], templates: [], cycles: [] };
const day = (value: string) => value.slice(0, 10);
const options = (rows: Option[]) => rows.map(row => ({ value: row.id, label: row.name }));
const perm = (value: string) => 'hr.performance.' + value;
const viewName: Record<string, string> = { self: '本人考核', team: '主管评价', manage: '考核台账', appeals: '申诉处理', settings: '指标与周期' };

export default function Page() { return <ConfigProvider locale={zhCN}><App><Workbench /></App></ConfigProvider>; }

function Workbench() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Session>();
  const [view, setView] = useState('');
  const [settings, setSettings] = useState<Settings>(blank);
  const [department, setDepartment] = useState<string>();
  const [list, setList] = useState<{ items: Row[]; total: number; pageSize: number }>({ items: [], total: 0, pageSize: 15 });
  const [detail, setDetail] = useState<Detail>();
  const [dialog, setDialog] = useState<Dialog>();
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [form] = Form.useForm();
  const evidenceKind = Form.useWatch('kind', form);
  const can = (value: string) => me?.permissions.includes(perm(value));
  const authorized = me?.permissions.some(value => value.startsWith('hr.performance.'));

  usePageLocation([viewName[view], detail ? '考核详情' : null, dialog?.title]);
  useEffect(() => {
    void api('/auth/me').then((session: Session) => {
      setMe(session);
      const first = [['self', 'self'], ['team', 'evaluate'], ['manage', 'manage'], ['appeals', 'appeal'], ['settings', 'approve']]
        .find(([, access]) => session.permissions.includes(perm(access)));
      setView(first?.[0] ?? '');
    }).catch((e: Error) => setError(e.message));
  }, []);

  const refresh = useCallback(async () => {
    if (!view) return;
    if (view === 'settings') {
      setSettings(await api('/performance/options' + (department ? '?departmentId=' + department : '')));
    } else {
      const params = new URLSearchParams({ view, page: String(page), q: query });
      setList(await api('/performance/reviews?' + params));
    }
  }, [view, department, page, query]);

  useEffect(() => { void refresh().catch((e: Error) => setError(e.message)); }, [refresh]);
  const fail = (e: unknown) => message.error((e as Error).message || '操作失败');
  async function open(id: string) {
    try { setDetail(await api('/performance/reviews/' + id)); } catch (e) { fail(e); }
  }
  function start(mode: string, path: string, title: string, payload: Record<string, unknown> = {}, initial: Record<string, unknown> = {}) {
    form.resetFields();
    form.setFieldsValue(initial);
    setDialog({ mode, path, title, payload, key: crypto.randomUUID() });
  }
  const action = (path: string, label: string, revision: number) => start('confirm', path, label, { revision });

  async function save() {
    if (!me || !dialog || busy) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setBusy(true);
    try {
      const input = { ...dialog.payload, ...values, requestKey: dialog.key };
      if (dialog.mode === 'score') input.scores = detail?.cycle.kpiVersion.metrics.map(metric => ({ metricId: metric.id, value: values[metric.id] }));
      if (dialog.mode === 'score') for (const metric of detail?.cycle.kpiVersion.metrics ?? []) delete input[metric.id];
      if (dialog.mode === 'evidence' && values.kind === 'NOTE') delete input.sourceCode;
      await api('/performance/' + dialog.path, 'POST', input, me.csrfToken);
      message.success('已保存');
      setDialog(undefined);
      await refresh();
      if (detail) await open(detail.id);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  const field = (name: string | (string | number)[], label: string, node: React.ReactElement, required = true) =>
    <Form.Item name={name} label={label} rules={required ? [{ required: true, message: '请填写' + label }] : undefined}>{node}</Form.Item>;
  const formFields = () => {
    switch (dialog?.mode) {
      case 'template': return <>
        {field('departmentId', '部门', <Select options={options(settings.departments)} />)}
        {field('title', 'KPI 版本名称', <Input maxLength={100} />)}
        <Form.List name="metrics">{(fields, { add, remove }) => <>
          {fields.map(row => <Card key={row.key} size="small" title={'指标 ' + (row.name + 1)}>
            {field([row.name, 'code'], '指标编码', <Input maxLength={24} />)}
            {field([row.name, 'label'], '指标名称', <Input maxLength={100} />)}
            {field([row.name, 'description'], '目标与评分说明', <Input.TextArea />)}
            {field([row.name, 'weight'], '权重（%）', <Input inputMode="decimal" />)}
            {fields.length > 1 && <Button onClick={() => remove(row.name)}>移除指标</Button>}
          </Card>)}
          <Button onClick={() => add()} disabled={fields.length >= 20}>添加指标</Button>
        </>}</Form.List>
      </>;
      case 'cycle': return <>
        {field('title', '考核周期名称', <Input maxLength={100} />)}
        {field('startsOn', '开始日期', <Input type="date" />)}
        {field('endsOn', '结束日期', <Input type="date" />)}
        {field('appealBy', '申诉截止日', <Input type="date" />)}
      </>;
      case 'extend': return field('appealBy', '新的申诉截止日', <Input type="date" />);
      case 'review': return <>
        {field('employeeId', '被考核员工', <Select options={options(settings.employees)} />)}
        {field('evaluatorId', '指定主管', <Select options={options(settings.evaluators)} />)}
      </>;
      case 'score': return <>
        {detail?.cycle.kpiVersion.metrics.map(metric => <Card key={metric.id} size="small" title={metric.label + ' · ' + metric.weight + '%'}>
          <p>{metric.description}</p>
          {field(metric.id, '得分（0–100）', <Input inputMode="decimal" />)}
        </Card>)}
        {field('comment', '评价说明', <Input.TextArea maxLength={1000} />)}
      </>;
      case 'evidence': return <>
        {field('kind', '证据来源', <Select options={[{ value: 'NOTE', label: '情况说明' }, { value: 'WORK_REPORT', label: '已审核生产报工' }, { value: 'QUALITY', label: '已复核过程质检' }]} />)}
        {evidenceKind && evidenceKind !== 'NOTE' && field('sourceCode', '来源业务单号', <Input maxLength={100} />)}
        {field('note', '证据说明', <Input.TextArea maxLength={1000} />)}
      </>;
      case 'appeal': return field('reason', '申诉理由', <Input.TextArea maxLength={1000} />);
      case 'resolve': return field('conclusion', '申诉处理结论', <Input.TextArea maxLength={1000} />);
      case 'confirm': return <p>确认{dialog.title}？</p>;
      default: return null;
    }
  };

  const reviewPath = 'reviews/' + detail?.id;
  const kpi = detail?.cycle.kpiVersion;
  const tabs = [
    ['self', can('self')], ['team', can('evaluate')], ['manage', can('manage')], ['appeals', can('appeal')], ['settings', can('manage') || can('approve')],
  ].filter(([, visible]) => visible).map(([key]) => ({ key: String(key), label: viewName[String(key)] }));

  return <main className="inventory-page">
    <LocationNavigation />
    <h1>绩效考核</h1>
    {error && <Alert showIcon type="error" message={error} />}
    {me && !authorized && <Alert showIcon type="warning" message="请由企业授权绩效访问范围" />}
    {authorized && <Tabs activeKey={view} onChange={key => {
      setView(key); setQuery(''); setPage(1); setList({ items: [], total: 0, pageSize: 15 });
    }} items={tabs} />}
    {view === 'settings' && <Space direction="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <Select allowClear placeholder="选择部门" value={department} options={options(settings.departments)}
          onChange={setDepartment} style={{ minWidth: 150 }} />
        {can('manage') && <Button type="primary" onClick={() => start('template', 'templates', '新建 KPI 版本', {}, { departmentId: department, metrics: [{}] })}>新建 KPI 版本</Button>}
      </Space>
      {settings.templates.map(row => <Card key={row.id} size="small" title={row.title + ' · 版本 ' + row.version} extra={<Tag>{status[row.status]}</Tag>}>
        <p>{row.department.name} · {row.metrics.map(metric => metric.label + ' ' + metric.weight + '%').join('，')}</p>
        <Space wrap>
          {can('approve') && row.status === 'DRAFT' && row.createdById !== me?.id &&
            <Button onClick={() => action('templates/' + row.id + '/approve', '批准 KPI 版本', row.revision)}>批准 KPI</Button>}
          {can('manage') && row.status === 'APPROVED' && <Button onClick={() => start('cycle', 'cycles', '创建考核周期', { kpiVersionId: row.id }, { startsOn: businessDate(), endsOn: businessDate() })}>创建考核周期</Button>}
        </Space>
      </Card>)}
      <h2>考核周期</h2>
      {settings.cycles.map(row => <Card key={row.id} size="small" title={row.title} extra={<Tag>{status[row.status]}</Tag>}>
        <p>{row.department.name} · {day(row.startsOn)} 至 {day(row.endsOn)} · 申诉截止 {day(row.appealBy)}</p>
        {can('manage') && row.status === 'OPEN' && <Space wrap>
          <Button disabled={!department || !settings.employees.length} onClick={() => start('review', 'reviews', '分配考核', { cycleId: row.id })}>分配考核</Button>
          <Button onClick={() => start('extend', 'cycles/' + row.id + '/extend', '延长申诉截止日', { revision: row.revision })}>延长申诉期限</Button>
          <Button disabled={businessDate() <= day(row.appealBy)} onClick={() => action('cycles/' + row.id + '/close', '关闭考核周期', row.revision)}>关闭周期</Button>
        </Space>}
      </Card>)}
    </Space>}
    {view && view !== 'settings' && <Space direction="vertical" style={{ width: '100%' }}>
      <Input.Search key={view} allowClear placeholder="搜索工号、姓名或考核周期" onSearch={value => { setQuery(value); setPage(1); }} />
      {list.items.map(row => <Card size="small" key={row.id} title={row.employeeName + ' · ' + row.employeeNo} extra={<Tag>{status[row.status]}</Tag>}>
        <p>{row.cycle.title} · {day(row.cycle.startsOn)} 至 {day(row.cycle.endsOn)} {row.appeal && ' · 申诉：' + status[row.appeal.status]}</p>
        <Button onClick={() => void open(row.id)}>查看考核</Button>
      </Card>)}
      {!list.items.length && <p>暂无符合条件的考核。</p>}
      <Pagination current={page} pageSize={list.pageSize} total={list.total} onChange={setPage} showSizeChanger={false} />
    </Space>}
    <Drawer width="min(720px, 100vw)" title={detail?.employeeName + ' · ' + (detail?.cycle.title ?? '')}
      open={!!detail} onClose={() => setDetail(undefined)} destroyOnHidden>
      {detail && <>
        <p>{status[detail.status]} · 申诉截止 {day(detail.cycle.appealBy)}</p>
        <p>KPI 版本 {kpi?.title} · 第 {kpi?.version} 版</p>
        <Space wrap>
          {detail.actions.own && detail.status === 'DRAFT' && <Button type="primary" onClick={() => start('score', reviewPath + '/self', '提交员工自评', { revision: detail.revision })}>提交自评</Button>}
          {detail.actions.assigned && detail.status === 'SELF_SUBMITTED' && <Button type="primary" onClick={() => start('score', reviewPath + '/evaluate', '提交主管评价', { revision: detail.revision })}>提交主管评价</Button>}
          {detail.actions.assigned && detail.status === 'EVALUATED' && <Button type="primary" onClick={() => action(reviewPath + '/publish', '发布考核结果', detail.revision)}>发布考核结果</Button>}
          {(detail.actions.own && detail.status === 'DRAFT' || detail.actions.assigned && detail.status === 'SELF_SUBMITTED') &&
            <Button onClick={() => start('evidence', reviewPath + '/evidence', '添加绩效证据', {
              revision: detail.revision, role: detail.actions.own ? 'SELF' : 'SUPERVISOR',
            }, { kind: 'NOTE' })}>添加证据</Button>}
          {detail.actions.own && detail.status === 'PUBLISHED' && !detail.appeal && businessDate() <= day(detail.cycle.appealBy) &&
            <Button onClick={() => start('appeal', reviewPath + '/appeal', '提交绩效申诉', { revision: detail.revision })}>提交申诉</Button>}
        </Space>
        <h2>分项得分</h2>
        {kpi?.metrics.map(metric => <Card key={metric.id} size="small" title={metric.label + ' · ' + metric.weight + '%'}>
          <p>{metric.description}</p>
          <p>自评 {detail.scores.find(score => score.metricId === metric.id && score.phase === 'SELF')?.value ?? '待提交'} · 主管 {detail.scores.find(score => score.metricId === metric.id && score.phase === 'SUPERVISOR')?.value ?? '待显示'}</p>
        </Card>)}
        {detail.selfComment && <p>自评说明：{detail.selfComment}</p>}
        {detail.supervisorComment && <p>主管评价：{detail.supervisorComment}</p>}
        {detail.supervisorTotal != null && <p><strong>加权得分 {detail.supervisorTotal}</strong></p>}
        <h2>证据</h2>
        {detail.evidence.map(row => <Card key={row.id} size="small" title={row.workReport?.code ?? row.qualityRecord?.code ?? '情况说明'}>{row.note}</Card>)}
        {!detail.evidence.length && <p>暂无证据。</p>}
        {detail.appeal && <Card size="small" title={'申诉 · ' + status[detail.appeal.status]}>
          <p>{detail.appeal.reason}</p>
          {detail.appeal.conclusion && <p>处理结论：{detail.appeal.conclusion}</p>}
          {detail.appeal.status === 'OPEN' && detail.actions.canResolve &&
            <Button onClick={() => start('resolve', 'appeals/' + detail.appeal!.id + '/resolve', '独立处理申诉', { revision: detail.appeal!.revision })}>处理申诉</Button>}
        </Card>}
      </>}
    </Drawer>
    <Modal title={dialog?.title} open={!!dialog} onCancel={() => setDialog(undefined)} onOk={() => void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{formFields()}</Form>
    </Modal>
  </main>;
}
