'use client';

import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Form, Input, InputNumber, Modal, Pagination, Select, Space, Tabs, Tag } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { businessDate } from '@factoryos/shared';
import { api } from '../../lib/api';
import { LocationNavigation, usePageLocation } from '../components/location-navigation';
import '../inventory/inventory.css';

type Option = { id: string; name: string };
type Qualification = Option & { departmentId: string; validityDays: number };
type Course = { id: string; title: string; description: string; departmentId: string; passScore: number; qualification?: Qualification };
type Certificate = { id: string; code: string; validThrough: string; revokedOn?: string; revision: number };
type Participant = { id: string; employeeName: string; status: string; score?: number; revision: number; certificate?: Certificate };
type Session = { id: string; title: string; sessionOn: string; course: Course; trainer: Option; status: string; revision: number; participants?: Participant[] };
type Options = { employees: Option[]; departments: Option[]; courses: Course[]; qualifications: Qualification[] };
type Login = { csrfToken: string; permissions: string[]; departmentId: string };
type Dialog = { mode: string; title: string; path: string; data: Record<string, unknown>; key: string };
const p = 'hr.training.';
const options = (rows: Option[]) => rows.map(row => ({ value: row.id, label: row.name }));
const day = (value: string) => value.slice(0, 10);
const status: Record<string, string> = {
  OPEN: '开放', CLOSED: '已关闭', ENROLLED: '已报名', ATTENDED: '已签到', ABSENT: '缺席', PASSED: '通过', FAILED: '未通过',
};

export default function Page() {
  return <ConfigProvider locale={zhCN}><App><Workbench /></App></ConfigProvider>;
}

function Workbench() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Login>();
  const [tab, setTab] = useState('');
  const [department, setDepartment] = useState<string>();
  const [config, setConfig] = useState<Options>({ employees: [], departments: [], courses: [], qualifications: [] });
  const [list, setList] = useState<{ items: Session[]; total: number; pageSize: number }>({ items: [], total: 0, pageSize: 15 });
  const [detail, setDetail] = useState<Session>();
  const [enrollmentOptions, setEnrollmentOptions] = useState<Option[]>([]);
  const [page, setPage] = useState(1);
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState<Dialog>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [form] = Form.useForm();
  const allowed = (permission: string) => me?.permissions.includes(p + permission);
  const tabs = [
    ...(allowed('self') ? [{ key: 'mine', label: '本人培训与证书' }] : []),
    ...(allowed('read') ? [{ key: 'department', label: '部门班次' }] : []),
    ...(allowed('manage') ? [{ key: 'courses', label: '资质与课程' }] : []),
  ];
  usePageLocation([tabs.find(row => row.key === tab)?.label, detail?.title, dialog?.title]);

  useEffect(() => {
    void api('/auth/me').then((actor: Login) => {
      setMe(actor); setDepartment(actor.departmentId);
      setTab(actor.permissions.includes(p + 'self') ? 'mine' : actor.permissions.includes(p + 'read') ? 'department' :
        actor.permissions.includes(p + 'manage') ? 'courses' : '');
    }).catch((e: Error) => setError(e.message));
  }, []);

  async function getOptions(dept?: string): Promise<Options> {
    return api('/training/options' + (dept ? '?departmentId=' + dept : ''));
  }
  useEffect(() => {
    if (tab !== 'courses') return;
    void getOptions(department).then(setConfig).catch((e: Error) => setError(e.message));
  }, [tab, department]);
  async function getSessions(view: string, at: number, filter: string) {
    return api('/training/sessions?' + new URLSearchParams({ view, page: String(at), q: filter }));
  }
  useEffect(() => {
    if (!['mine', 'department'].includes(tab)) return;
    void getSessions(tab, page, query).then(setList).catch((e: Error) => setError(e.message));
  }, [tab, page, query]);

  const fail = (e: unknown) => message.error((e as Error).message);
  async function open(id: string) {
    try { setDetail(await api('/training/sessions/' + id + '?view=' + tab)); } catch (e) { fail(e); }
  }
  function start(mode: string, title: string, path: string, data: Record<string, unknown> = {}, initial = {}) {
    form.resetFields();
    form.setFieldsValue(initial);
    setDialog({ mode, title, path, data, key: crypto.randomUUID() });
  }
  async function enroll(row: Session) {
    try {
      setEnrollmentOptions((await getOptions(row.course.departmentId)).employees);
      start('enroll', '添加学员', 'sessions/' + row.id + '/enroll');
    } catch (e) { fail(e); }
  }
  async function save() {
    if (!dialog || !me || busy) return;
    const values = await form.validateFields().catch(() => null);
    if (!values) return;
    setBusy(true);
    try {
      await api('/training/' + dialog.path, 'POST', { ...dialog.data, ...values, requestKey: dialog.key }, me.csrfToken);
      setDialog(undefined);
      message.success('培训记录已保存');
      if (tab === 'courses') setConfig(await getOptions(department));
      else setList(await getSessions(tab, page, query));
      if (detail) await open(detail.id);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }
  const field = (name: string, label: string, child: React.ReactElement, required = true) =>
    <Form.Item name={name} label={label} rules={required ? [{ required: true, message: '请填写' + label }] : undefined}>{child}</Form.Item>;
  function fields() {
    switch (dialog?.mode) {
      case 'qualification': return <>
        {field('name', '资质名称', <Input maxLength={100} />)}
        {field('validityDays', '证书有效天数', <InputNumber min={1} max={3650} precision={0} />)}
      </>;
      case 'course': return <>
        {field('title', '课程名称', <Input maxLength={100} />)}
        {field('description', '课程内容', <Input.TextArea maxLength={600} />)}
        {field('qualificationId', '对应资质', <Select allowClear options={options(config.qualifications)} />, false)}
        {field('passScore', '及格分', <InputNumber min={0} max={100} precision={0} />)}
      </>;
      case 'session': return <>
        {field('title', '班次名称', <Input maxLength={100} />)}
        {field('trainerId', '讲师', <Select options={options(config.employees)} />)}
        {field('sessionOn', '培训日期', <Input type="date" min={businessDate()} />)}
      </>;
      case 'enroll': return field('employeeId', '学员', <Select options={options(enrollmentOptions)} />);
      case 'assess': return field('score', '考核成绩', <InputNumber min={0} max={100} precision={0} />);
      case 'revoke': return field('note', '撤销理由', <Input.TextArea maxLength={600} />);
      default: return dialog && <p>确认{dialog.title}？</p>;
    }
  }
  return <main className="inventory-page">
    <LocationNavigation />
    <h1>培训与工序资质</h1>
    {error && <Alert showIcon type="error" message={error} />}
    {me && !tabs.length && <Alert showIcon type="warning" message="培训记录需要企业授权" />}
    <Tabs activeKey={tab} items={tabs} onChange={key => { setTab(key); setQuery(''); setPage(1); setError(''); }} />
    {tab === 'courses' && <Space direction="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <Select options={options(config.departments)} value={department} onChange={setDepartment} style={{ minWidth: 160 }} placeholder="所属部门" />
        <Button disabled={!department} onClick={() => start('qualification', '建立资质', 'qualifications', { departmentId: department })}>建立资质</Button>
        <Button disabled={!department} type="primary" onClick={() => start('course', '建立课程', 'courses', { departmentId: department })}>建立课程</Button>
      </Space>
      {config.qualifications.map(row => <Card key={row.id} size="small" title={row.name}>证书有效 {row.validityDays} 天</Card>)}
      {config.courses.map(row => <Card key={row.id} size="small" title={row.title}>
        <p>{row.description}</p><p>及格分 {row.passScore} · {row.qualification?.name ?? '普通培训'}</p>
        <Button onClick={() => start('session', '安排培训班次', 'sessions', { courseId: row.id }, { sessionOn: businessDate() })}>安排班次</Button>
      </Card>)}
    </Space>}
    {['department', 'mine'].includes(tab) && <Space direction="vertical" style={{ width: '100%' }}>
      <Input.Search key={tab} placeholder="搜索班次、课程或编号" onSearch={value => { setQuery(value); setPage(1); }} allowClear />
      {list.items.map(row => <Card key={row.id} size="small" title={row.title} extra={<Tag>{status[row.status]}</Tag>}>
        <p>{row.course.title} · {day(row.sessionOn)} · 讲师 {row.trainer.name}</p><Button onClick={() => void open(row.id)}>查看班次</Button>
      </Card>)}
      {!list.items.length && <p>暂无培训班次。</p>}
      <Pagination total={list.total} pageSize={list.pageSize} current={page} onChange={setPage} showSizeChanger={false} />
    </Space>}
    <Drawer width="min(680px, 100vw)" open={!!detail} title={detail?.title} onClose={() => setDetail(undefined)}>
      {detail && <>
        <p>{detail.course.description}</p><p>{day(detail.sessionOn)} · {status[detail.status]} · 及格分 {detail.course.passScore}</p>
        {tab === 'department' && allowed('manage') && detail.status === 'OPEN' && <Space wrap>
          {day(detail.sessionOn) >= businessDate() && <Button onClick={() => void enroll(detail)}>添加学员</Button>}
          <Button onClick={() => start('confirm', '关闭班次', 'sessions/' + detail.id + '/close', { revision: detail.revision })}>关闭班次</Button>
        </Space>}
        {detail.participants?.map(row => <Card key={row.id} size="small" title={row.employeeName} extra={<Tag>{status[row.status]}</Tag>}>
          {row.score != null && <p>考核成绩 {row.score}</p>}
          {row.certificate && <p>{row.certificate.code} · {row.certificate.revokedOn ? '已撤销' : day(row.certificate.validThrough) < businessDate() ? '已过期' : '有效'} · 有效至 {day(row.certificate.validThrough)}</p>}
          {tab === 'department' && <Space wrap>
            {detail.status === 'OPEN' && row.status === 'ENROLLED' && allowed('manage') &&
              [true,false].map(attended => <Button key={String(attended)} onClick={() => start('confirm', attended ? '登记签到' : '登记缺席', 'participants/' + row.id + '/attendance', { revision: row.revision, attended })}>{attended ? '签到' : '缺席'}</Button>)}
            {detail.status === 'OPEN' && row.status === 'ATTENDED' && allowed('assess') &&
              <Button onClick={() => start('assess', '登记成绩', 'participants/' + row.id + '/assess', { revision: row.revision })}>登记成绩</Button>}
            {allowed('certify') && row.status === 'PASSED' && detail.course.qualification && !row.certificate &&
              <Button onClick={() => start('confirm', '签发证书', 'participants/' + row.id + '/certify', { revision: row.revision })}>签发证书</Button>}
            {allowed('certify') && row.certificate && !row.certificate.revokedOn &&
              <Button danger onClick={() => start('revoke', '撤销证书', 'certificates/' + row.certificate!.id + '/revoke', { revision: row.certificate!.revision })}>撤销证书</Button>}
          </Space>}
        </Card>)}
      </>}
    </Drawer>
    <Modal open={!!dialog} title={dialog?.title} onCancel={() => setDialog(undefined)} onOk={() => void save()} confirmLoading={busy} forceRender>
      <Form form={form} layout="vertical">{fields()}</Form>
    </Modal>
  </main>;
}
