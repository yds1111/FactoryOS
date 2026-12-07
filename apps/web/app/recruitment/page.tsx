'use client';

import { useCallback, useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, InputNumber, Modal, Pagination, Select, Space, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';
import './recruitment.css';

type Session = { id: string; csrfToken: string; permissions: string[] };
type Option = { id: string; name: string };
type State = { id: string; code: string; status: string; revision: number; createdById: string };
type Plan = State & { seats: number; active: number; reserved: number; rationale: string; department: Option; position: Option };
type Request = State & { title: string; openings: number; rationale: string; plan: Plan; filled?: number; interviewerOptions?: Option[] };
type Offer = State & { version: number; startsOn: string; expiresOn: string; grade: string };
type Candidate = State & { displayName: string; channel: string };
type CandidateDetail = Candidate & {
  interviews: { id: string; interviewer: { name: string }; interviewOn: string; outcome: string; notes: string }[];
  offers: Offer[];
  hire?: { employee: { employeeNo: string }; eventId: string };
};
type Contact = { email: string | null; phone: string | null; revision: number };
type Page<T> = { items: T[]; total: number; pageSize: number };
type Mode = 'plan' | 'request' | 'candidate' | 'interview' | 'offer' | 'contact' | 'hire' | 'transition';
type Dialog = { mode: Mode; path: string; requestKey: string; payload: Record<string, unknown>; label: string };

const permission = (name: string) => 'hr.recruitment.' + name;
const statuses: Record<string, string> = {
  DRAFT: '草稿', SUBMITTED: '待审核', APPROVED: '已批准', SUPERSEDED: '历史版本', CANCELLED: '已取消',
  OPEN: '招聘中', CLOSED: '已关闭', NEW: '新登记', INTERVIEW: '面试与 Offer', REJECTED: '已淘汰', HIRED: '已录用',
  ACCEPTED: '已接受', DECLINED: '已拒绝', WITHDRAWN: '已撤回', PASS: '通过', HOLD: '待评估', FAIL: '未通过',
};
const labels: Record<string, string> = {
  submit: '提交审核', approve: '独立审核', cancel: '取消', close: '关闭需求', reject: '淘汰',
  accept: '登记接受', decline: '登记拒绝', withdraw: '撤回 Offer',
};
const options = (rows: Option[]) => rows.map(row => ({ value: row.id, label: row.name }));
const date = (value: string) => value.slice(0, 10);
const tag = (status: string) => <Tag color={['APPROVED', 'OPEN', 'ACCEPTED', 'HIRED'].includes(status) ? 'green' : 'default'}>{statuses[status] ?? status}</Tag>;

export default function Page() {
  return <ConfigProvider locale={zhCN}><App><Workbench /></App></ConfigProvider>;
}

function Workbench() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Session>();
  const [org, setOrg] = useState<{ departments: Option[]; positions: Option[] }>({ departments: [], positions: [] });
  const [tab, setTab] = useState('requests');
  const [list, setList] = useState<Page<Plan | Request>>({ items: [], total: 0, pageSize: 15 });
  const [request, setRequest] = useState<Request>();
  const [candidates, setCandidates] = useState<Page<Candidate>>({ items: [], total: 0, pageSize: 15 });
  const [candidate, setCandidate] = useState<CandidateDetail>();
  const [contact, setContact] = useState<Contact>();
  const [compensation, setCompensation] = useState<{ offerId: string; amount: string }>();
  const [dialog, setDialog] = useState<Dialog>();
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [candidatePage, setCandidatePage] = useState(1);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const can = (name: string) => me?.permissions.includes(permission(name));
  const ready = can('read');
  const requestId = request?.id;

  usePageLocation([tab === 'plans' ? '岗位编制' : '招聘需求', request?.title, candidate ? '候选人详情' : null, dialog?.label]);
  useEffect(() => {
    void api('/auth/me').then((session: Session) => {
      setMe(session);
      if (session.permissions.includes(permission('read'))) void api('/recruitment/options').then(setOrg).catch((e: Error) => setError(e.message));
    }).catch((e: Error) => setError(e.message));
  }, []);

  const refreshList = useCallback(async () => {
    const params = new URLSearchParams({ page: String(page), q: query, status });
    setList(await api('/recruitment/' + tab + '?' + params));
  }, [tab, page, query, status]);

  const refreshCandidates = useCallback(async () => {
    if (requestId) setCandidates(await api('/recruitment/requests/' + requestId + '/candidates?page=' + candidatePage));
  }, [requestId, candidatePage]);

  useEffect(() => {
    if (ready) void refreshList().catch((e: Error) => setError(e.message));
  }, [ready, refreshList]);
  useEffect(() => {
    if (requestId) void refreshCandidates().catch((e: Error) => setError(e.message));
  }, [requestId, refreshCandidates]);

  function fail(e: unknown) { message.error((e as Error).message || '操作失败，请核对表单'); }
  async function openRequest(id: string) {
    try {
      const row = await api('/recruitment/requests/' + id);
      setCandidates({ items: [], total: 0, pageSize: 15 });
      setCandidatePage(1);
      setRequest(row);
    } catch (e) { fail(e); }
  }
  async function openCandidate(id: string) {
    try {
      setContact(undefined);
      setCompensation(undefined);
      setCandidate(await api('/recruitment/candidates/' + id));
    } catch (e) { fail(e); }
  }

  function start(mode: Mode, path: string, label: string, payload: Record<string, unknown> = {}, initial: Record<string, unknown> = {}) {
    form.resetFields();
    form.setFieldsValue(initial);
    setDialog({ mode, path, label, payload, requestKey: crypto.randomUUID() });
  }
  function transition(path: string, row: State, action: string) {
    return <Button key={action} onClick={() => start('transition', path + '/' + row.id + '/' + action, labels[action], { revision: row.revision })}>
      {labels[action]}
    </Button>;
  }

  async function save() {
    if (!dialog || !me || busy) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setBusy(true);
    try {
      const input = { ...dialog.payload, ...values, requestKey: dialog.requestKey };
      if (dialog.mode === 'contact') {
        input.email = values.email?.trim() || null;
        input.phone = values.phone?.trim() || null;
      }
      await api('/recruitment/' + dialog.path, 'POST', input, me.csrfToken);
      message.success('操作已记录');
      setDialog(undefined);
      setContact(undefined);
      setCompensation(undefined);
      await refreshList();
      if (request) {
        setRequest(await api('/recruitment/requests/' + request.id));
        await refreshCandidates();
      }
      if (candidate) setCandidate(await api('/recruitment/candidates/' + candidate.id));
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  const actions = (row: State, path: 'plans' | 'requests') => <Space wrap>
    {can('write') && row.status === 'DRAFT' && transition(path, row, 'submit')}
    {can('write') && ['DRAFT', 'SUBMITTED'].includes(row.status) && transition(path, row, 'cancel')}
    {can('review') && row.status === 'SUBMITTED' && row.createdById !== me?.id && transition(path, row, 'approve')}
    {can('write') && row.status === 'OPEN' && transition(path, row, 'close')}
  </Space>;

  const candidatePath = 'candidates/' + candidate?.id;
  const activeCandidate = candidate && request?.status === 'OPEN' && ['NEW', 'INTERVIEW'].includes(candidate.status);
  const liveOffer = candidate?.offers.find(row => ['DRAFT', 'SUBMITTED', 'APPROVED', 'ACCEPTED'].includes(row.status));

  async function readContact(edit: boolean) {
    try {
      const row: Contact = await api('/recruitment/' + candidatePath + '/contact');
      if (edit) start('contact', candidatePath + '/contact', '维护联系方式', { revision: row.revision }, row);
      else setContact(row);
    } catch (e) { fail(e); }
  }

  const field = (name: string, label: string, node: React.ReactElement, required = true) =>
    <Form.Item name={name} label={label} rules={required ? [{ required: true, message: '请填写' + label }] : undefined}>{node}</Form.Item>;
  const formFields = () => {
    switch (dialog?.mode) {
      case 'plan': return <>{field('departmentId', '部门', <Select options={options(org.departments)} />)}
        {field('positionId', '岗位', <Select options={options(org.positions)} />)}
        {field('seats', '总编制人数', <InputNumber min={1} max={500} precision={0} />)}
        {field('rationale', '编制依据', <Input.TextArea maxLength={500} />)}</>;
      case 'request': return <>{field('title', '招聘需求名称', <Input maxLength={100} />)}
        {field('openings', '招聘人数', <InputNumber min={1} max={500} precision={0} />)}
        {field('rationale', '申请依据', <Input.TextArea maxLength={500} />)}</>;
      case 'candidate': return <>{field('displayName', '姓名', <Input maxLength={100} />)}
        {field('channel', '招聘渠道', <Input maxLength={100} />)}</>;
      case 'interview': return <>{field('interviewerId', '面试官', <Select options={options(request?.interviewerOptions ?? [])} />)}
        {field('interviewOn', '实际面试日期', <Input type="date" max={businessDate()} />)}
        {field('outcome', '面试结论', <Select options={['PASS', 'HOLD', 'FAIL'].map(value => ({ value, label: statuses[value] }))} />)}
        {field('notes', '工作相关的评估记录', <Input.TextArea maxLength={500} />)}</>;
      case 'offer': return <>{field('expiresOn', '答复截止日', <Input type="date" min={businessDate()} />)}
        {field('startsOn', '约定入职日', <Input type="date" min={businessDate()} />)}
        {field('grade', '任职职级', <Input maxLength={100} />)}
        {field('grossMonthly', '税前月薪（人民币）', <Input inputMode="decimal" maxLength={15} autoComplete="off" />)}</>;
      case 'contact': return <>{field('email', '邮箱', <Input type="email" autoComplete="off" />, false)}
        {field('phone', '电话', <Input inputMode="tel" autoComplete="off" />, false)}</>;
      case 'hire': return field('employeeNo', '正式工号', <Input maxLength={32} />);
      case 'transition': return <p>确认{dialog.label}？</p>;
      default: return null;
    }
  };

  return <main className="inventory-page recruitment-page">
    <LocationNavigation />
    <h1>招聘管理</h1>
    {error && <Alert showIcon type="error" message={error} />}
    {me && !ready && <Alert showIcon type="warning" message="招聘记录需由授权人员查看" />}
    {ready && <>
      <Tabs activeKey={tab} onChange={key => { setTab(key); setPage(1); setStatus(''); setQuery(''); setList({ items: [], total: 0, pageSize: 15 }); }}
        items={[{ key: 'requests', label: '招聘需求' }, { key: 'plans', label: '岗位编制' }]} />
      <Space wrap className="recruitment-filters">
        <Input.Search key={tab} allowClear placeholder={tab === 'plans' ? '搜索部门、岗位或编制编号' : '搜索需求名称或编号'}
          onSearch={value => { setQuery(value.trim()); setPage(1); }} />
        <Select allowClear placeholder="筛选状态" value={status || undefined} onChange={value => { setStatus(value ?? ''); setPage(1); }}
          options={(tab === 'plans' ? ['DRAFT', 'SUBMITTED', 'APPROVED', 'SUPERSEDED', 'CANCELLED'] : ['DRAFT', 'SUBMITTED', 'OPEN', 'CLOSED', 'CANCELLED'])
            .map(value => ({ value, label: statuses[value] }))} />
        {can('write') && tab === 'plans' && <Button type="primary" onClick={() => start('plan', 'plans', '新编制 / 编制换版')}>新编制 / 编制换版</Button>}
      </Space>
      <div className="recruitment-grid">{list.items.map(row => 'seats' in row
        ? <Card key={row.id} size="small" title={row.department.name + ' · ' + row.position.name} extra={tag(row.status)}>
          <p>编制 {row.seats} 人 · 当前在职 {row.active} 人 · 已留招聘名额 {row.reserved} 人</p>
          <p>{row.rationale}</p><small>{row.code}</small>
          <Space wrap className="recruitment-actions">{actions(row, 'plans')}
            {can('write') && row.status === 'APPROVED' && <Button type="primary" onClick={() => start('request', 'requests', '发起招聘需求', { planId: row.id })}>发起招聘需求</Button>}
          </Space>
        </Card>
        : <Card key={row.id} size="small" title={<Button type="link" onClick={() => void openRequest(row.id)}>{row.title}</Button>} extra={tag(row.status)}>
          <p>{row.plan.department.name} · {row.plan.position.name} · 招聘 {row.openings} 人</p>
          <small>{row.code}</small><div className="recruitment-actions">{actions(row, 'requests')}</div>
        </Card>)}</div>
      {!list.items.length && <p>当前没有匹配记录。</p>}
      <Pagination current={page} total={list.total} pageSize={list.pageSize} onChange={setPage} showSizeChanger={false} />
    </>}

    <Drawer width="min(700px, 100vw)" title={request?.title} open={!!request} onClose={() => { setRequest(undefined); setCandidate(undefined); }} destroyOnHidden>
      {request && <>
        <p>{request.plan.department.name} · {request.plan.position.name} · {tag(request.status)}</p>
        <p>已录用 {request.filled} / {request.openings} 人</p>
        <p>{request.rationale}</p>
        <Space wrap>{actions(request, 'requests')}
          {can('write') && request.status === 'OPEN' && <Button type="primary" onClick={() => start('candidate', 'candidates', '登记候选人', { requestId: request.id })}>登记候选人</Button>}
        </Space>
        <h2>候选人</h2>
        <div className="recruitment-grid">{candidates.items.map(row => <Card size="small" key={row.id} extra={tag(row.status)}
          title={<Button type="link" onClick={() => void openCandidate(row.id)}>{row.displayName}</Button>}>{row.channel}</Card>)}</div>
        {!candidates.items.length && <p>尚无候选人。</p>}
        <Pagination current={candidatePage} total={candidates.total} pageSize={candidates.pageSize} onChange={setCandidatePage} showSizeChanger={false} />
      </>}
      <Drawer width="min(620px, 100vw)" title={candidate?.displayName} open={!!candidate} destroyOnHidden
        onClose={() => { setCandidate(undefined); setContact(undefined); setCompensation(undefined); }}>
        {candidate && <>
          <p>{candidate.channel} · {tag(candidate.status)}</p>
          <Space wrap>
            {can('contact.read') && <Button onClick={() => contact ? setContact(undefined) : void readContact(false)}>{contact ? '收起联系方式' : '查看联系方式'}</Button>}
            {activeCandidate && can('contact.read') && can('contact.write') && <Button onClick={() => void readContact(true)}>维护联系方式</Button>}
            {activeCandidate && !liveOffer && can('write') && transition('candidates', candidate, 'reject')}
          </Space>
          {contact && <p>邮箱 {contact.email || '未登记'} · 电话 {contact.phone || '未登记'}</p>}
          {candidate.hire && <Alert type="success" message={'已录用，正式工号 ' + candidate.hire.employee.employeeNo} description="账号开通由组织与权限模块另行办理。" />}
          <h2>面试记录</h2>
          {activeCandidate && !liveOffer && can('write') && <Button onClick={() => start('interview', candidatePath + '/interviews', '登记面试结果', { revision: candidate.revision }, { interviewOn: businessDate() })}>登记面试结果</Button>}
          {candidate.interviews.map(row => <Card size="small" key={row.id} title={date(row.interviewOn) + ' · ' + row.interviewer.name} extra={tag(row.outcome)}>{row.notes}</Card>)}
          <h2>Offer</h2>
          {activeCandidate && !liveOffer && candidate.interviews[0]?.outcome === 'PASS' && can('offer.write') &&
            <Button onClick={() => start('offer', candidatePath + '/offers', '编制 Offer', { revision: candidate.revision }, { expiresOn: businessDate(), startsOn: businessDate() })}>编制 Offer</Button>}
          {candidate.offers.map(row => <Card size="small" key={row.id} title={'版本 ' + row.version} extra={tag(row.status)}>
            <p>答复截止 {date(row.expiresOn)} · 入职日 {date(row.startsOn)} · 职级 {row.grade}</p>
            {compensation?.offerId === row.id && <p>税前月薪 ¥{compensation.amount}</p>}
            <Space wrap>
              {can('offer.read') && <Button onClick={async () => {
                if (compensation?.offerId === row.id) { setCompensation(undefined); return; }
                try {
                  const pay = await api('/recruitment/offers/' + row.id + '/compensation');
                  setCompensation({ offerId: row.id, amount: pay.grossMonthly });
                } catch (e) { fail(e); }
              }}>{compensation?.offerId === row.id ? '收起金额' : '查看金额'}</Button>}
              {activeCandidate && <>
                {can('offer.write') && row.status === 'DRAFT' && transition('offers', row, 'submit')}
                {can('offer.write') && ['DRAFT', 'SUBMITTED'].includes(row.status) && transition('offers', row, 'cancel')}
                {can('offer.review') && can('offer.read') && row.status === 'SUBMITTED' && row.createdById !== me?.id && transition('offers', row, 'approve')}
                {can('write') && row.status === 'APPROVED' && <>{transition('offers', row, 'accept')}{transition('offers', row, 'decline')}</>}
                {can('offer.review') && ['APPROVED', 'ACCEPTED'].includes(row.status) && row.createdById !== me?.id && transition('offers', row, 'withdraw')}
                {can('hire') && row.status === 'ACCEPTED' && row.createdById !== me?.id && date(row.startsOn) === businessDate() &&
                  <Button type="primary" onClick={() => start('hire', candidatePath + '/hire', '录用转员工', { revision: candidate.revision })}>录用转员工</Button>}
              </>}
            </Space>
          </Card>)}
        </>}
      </Drawer>
    </Drawer>
    <Modal title={dialog?.label} open={!!dialog} onCancel={() => setDialog(undefined)} onOk={() => void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{formFields()}</Form>
    </Modal>
  </main>;
}
