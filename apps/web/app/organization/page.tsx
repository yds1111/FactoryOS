'use client';
import { usePageLocation, LocationNavigation } from '../components/location-navigation';
import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, Checkbox, ConfigProvider, Form, Input, Modal, Select, Space, Switch, Table, Tabs, Tag, Typography } from 'antd';
import zhCN from 'antd/locale/zh_CN';

type Me = { username: string; name: string; departmentName: string; permissions: string[]; csrfToken: string; mustChangePassword: boolean; roles: { name: string }[] };
type Row = { id?: string; code?: string; name?: string; active?: boolean; enabled?: boolean; username?: string; employeeNo?: string; departmentId?: string; positionId?: string; parentId?: string; scope?: string; employee?: { name: string }; department?: { name: string }; position?: { name: string }; roles?: { role: { id: string; name: string } }[]; permissions?: { permissionCode: string; scopeOverride?: string | null }[]; action?: string; outcome?: string; createdAt?: string };
const resources = [
  { key: 'departments', label: '部门', read: 'department.read', write: 'department.write' },
  { key: 'positions', label: '岗位', read: 'position.read', write: 'position.write' },
  { key: 'employees', label: '员工', read: 'employee.read', write: 'employee.write' },
  { key: 'accounts', label: '账号', read: 'account.manage', write: 'account.manage' },
  { key: 'roles', label: '角色权限', read: 'role.manage', write: 'role.manage' },
  { key: 'audit', label: '操作日志', read: 'audit.read', write: '' },
];
async function api(path: string, method = 'GET', body?: unknown, csrf?: string) {
  const response = await fetch(`/api${path}`, {
    method, credentials: 'same-origin', cache: 'no-store',
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(csrf ? { 'x-csrf-token': csrf } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data === 'string' ? data : data.message ?? '请求失败');
  return data;
}
function Workspace() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Me | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('departments');
  const [rows, setRows] = useState<Row[]>([]);
  const [refs, setRefs] = useState<Record<string, Row[]>>({});
  const [editing, setEditing] = useState<Row | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [form] = Form.useForm();
  const [passwordForm] = Form.useForm();
  const resource = resources.find(r => r.key === tab)!;
  async function loadMe() {
    try {
      const user: Me = await api('/auth/me');
      setMe(user);
      window.dispatchEvent(new Event('factoryos-auth-changed'));
      const preferred = new URLSearchParams(window.location.search).get('tab');
      if (preferred && resources.some(r => r.key === preferred && user.permissions.includes(r.read))) { setTab(preferred); return; }
      setTab(current => resources.some(r => r.key === current && user.permissions.includes(r.read))
        ? current : resources.find(r => user.permissions.includes(r.read))?.key ?? 'departments');
    } catch { setMe(null); } finally { setLoading(false); }
  }
  useEffect(() => { void loadMe(); }, []);
  useEffect(() => {
    if (!me || me.mustChangePassword) return;
    let active = true;
    api(`/org/${tab}`).then(data => { if (active) { setRows(data); setError(''); } }).catch(e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [tab, me]);
  async function openEditor(row: Row | null) {
    setError('');
    const choices: Record<string, Row[]> = {};
    try {
      for (const key of ['departments', 'positions', 'employees', 'roles']) {
        const config = resources.find(r => r.key === key)!;
        if (me?.permissions.includes(config.read)) choices[key] = await api(`/org/${key}`);
      }
      if (me?.permissions.includes('role.manage')) choices.permissions = await api('/org/permissions');
      setRefs(choices);
      form.resetFields();
      form.setFieldsValue(row ? {
        ...row, roleIds: row.roles?.map(r => r.role.id), permissionCodes: row.permissions?.map(p => p.permissionCode),
        permissionScopes: Object.fromEntries(row.permissions?.filter(p => p.scopeOverride).map(p => [p.permissionCode, p.scopeOverride]) ?? []),
      } : { active: true, enabled: true, scope: 'SELF', parentId: null, positionId: null });
      setEditing(row);
    } catch (e) { setError((e as Error).message); }
  }
  async function save() {
    try {
      const values = await form.validateFields();
      setSaving(true);
      await api(`/org/${tab}${editing?.id ? `/${editing.id}` : ''}`, editing?.id ? 'PATCH' : 'POST', values, me!.csrfToken);
      setEditing(undefined);
      setRows(await api(`/org/${tab}`));
      message.success('已保存');
    } catch (e) { if (e instanceof Error) message.error(e.message); } finally { setSaving(false); }
  }
  const options = (key: string) => (refs[key] ?? []).filter(r => r.active !== false).map(r => ({ value: r.id ?? r.code, label: r.name ?? r.employeeNo ?? r.username }));
  const textField = (key: string, label: string) => <Form.Item key={key} name={key} label={label} rules={[{ required: true }]}><Input maxLength={80} /></Form.Item>;
  const selectField = (key: string, label: string, source: string, required = true, multiple = false) => <Form.Item key={key} name={key} label={label} rules={[{ required }]}><Select allowClear={!required} mode={multiple ? 'multiple' : undefined} options={options(source)} /></Form.Item>;
  const passwordPanel = <Form form={passwordForm} layout="vertical" onFinish={async values => {
    try {
      setSaving(true);
      await api('/auth/password', 'POST', values, me!.csrfToken);
      setMe(null); window.dispatchEvent(new Event('factoryos-auth-changed')); setPasswordOpen(false); passwordForm.resetFields(); message.success('密码已修改，请重新登录');
    } catch (e) { message.error((e as Error).message); } finally { setSaving(false); }
  }}>
    <Form.Item name="currentPassword" label="当前密码" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
    <Form.Item name="newPassword" label="新密码（12–128字符）" rules={[{ required: true, min: 12, max: 128 }]}><Input.Password autoComplete="new-password" /></Form.Item>
    <Button type="primary" htmlType="submit" loading={saving}>修改密码并退出所有会话</Button>
  </Form>;
 usePageLocation(me ? [resource.label, editing !== undefined && `${editing ? '编辑' : '新增'}${resource.label}`, passwordOpen && '修改密码'] : ['登录']);
  if (loading) return <main>正在验证登录状态…</main>;
  if (!me) return <main className="auth-shell"><Card title="FactoryOS · 登录">
    <Typography.Paragraph type="secondary">使用管理员创建的企业账号登录。首次登录需要修改初始密码。</Typography.Paragraph>
    {error && <Alert type="error" message={error} showIcon />}
    <Form layout="vertical" onFinish={async values => {
      setSaving(true); setError('');
      try {
        const { csrfToken } = await api('/auth/csrf');
        await api('/auth/login', 'POST', values, csrfToken);
        await loadMe();
      } catch (e) { setError((e as Error).message); } finally { setSaving(false); }
    }}>
      <Form.Item name="username" label="账号" rules={[{ required: true }]}><Input autoComplete="username" /></Form.Item>
      <Form.Item name="password" label="密码" rules={[{ required: true }]}><Input.Password autoComplete="current-password" /></Form.Item>
      <Button type="primary" htmlType="submit" loading={saving} block>登录</Button>
    </Form>
    <div className="auth-links"><a href="/forgot-password">忘记密码 / 找回密码</a><a href="/account-help">没有账号？查看开通说明</a></div>
  </Card></main>;
  return <main>
    <header><strong>FactoryOS</strong><span>组织与权限</span><a href="/master">客户 / 供应商 / 产品档案</a></header>
    <Space wrap className="account-bar">
      <Typography.Text>{me.name} · {me.departmentName}</Typography.Text>
      {me.roles.map(r => <Tag key={r.name}>{r.name}</Tag>)}
      <Button onClick={() => setPasswordOpen(true)}>修改密码</Button>
      {me.permissions.includes('account.manage') && <Button href="/account-management" type="primary">账号开通 / 管理 / 密码找回</Button>}
      <Button onClick={async () => {
        try { await api('/auth/logout', 'POST', {}, me.csrfToken); setMe(null); window.dispatchEvent(new Event('factoryos-auth-changed')); setError(''); } catch (e) { message.error((e as Error).message); }
      }}>退出登录</Button>
    </Space>
    {me.mustChangePassword ? <Card title="请先修改初始密码">{passwordPanel}</Card> : <>
      <Alert type="info" showIcon message="列表由服务端按角色和部门过滤。账号停用或权限变更后，已有会话会立即失效。" />
      {error && <Alert type="error" message={error} showIcon />}
      <Tabs activeKey={tab} onChange={key => { setTab(key); setRows([]); }} items={resources.filter(r => me.permissions.includes(r.read)).map(r => ({ key: r.key, label: r.label }))} />
      {resource.write && me.permissions.includes(resource.write) && <Button type="primary" onClick={() => void openEditor(null)}>新增{resource.label}</Button>}
      <Table<Row> rowKey={r => r.id ?? r.code!} dataSource={rows} pagination={{ pageSize: 15 }} scroll={{ x: 700 }} columns={[
        { title: tab === 'audit' ? '操作' : '名称 / 账号', render: (_, r) => r.username ?? r.name ?? r.action },
        { title: '详情', render: (_, r) => tab === 'employees' ? `${r.employeeNo} · ${r.department?.name} · ${r.position?.name ?? '未分配岗位'}` :
          tab === 'accounts' ? `${r.employee?.name} · ${r.roles?.map(x => x.role.name).join('、')}` :
          tab === 'roles' ? `${r.code} · ${{ ALL: '全公司', DEPARTMENT: '本部门', SELF: '本人' }[r.scope ?? 'SELF']}` :
          tab === 'audit' ? `${r.outcome} · ${new Date(r.createdAt!).toLocaleString('zh-CN')}` : r.parentId ? '子部门' : '—' },
        { title: '状态', render: (_, r) => r.active !== undefined || r.enabled !== undefined ? <Tag color={(r.active ?? r.enabled) ? 'green' : 'default'}>{(r.active ?? r.enabled) ? '启用' : '停用'}</Tag> : '—' },
        { title: '操作', render: (_, r) => resource.write && me.permissions.includes(resource.write) && !(tab === 'roles' && r.code === 'ADMIN') ? <Button onClick={() => void openEditor(r)}>编辑</Button> : '—' },
      ]} />
    </>}
    <Modal title={`${editing?.id ? '编辑' : '新增'}${resource.label}`} open={editing !== undefined} onCancel={() => setEditing(undefined)} onOk={() => void save()} confirmLoading={saving} destroyOnHidden><LocationNavigation />
      <Form form={form} layout="vertical" preserve={false}>
        {tab === 'departments' && <>{textField('name', '部门名称')}{selectField('parentId', '上级部门', 'departments', false)}</>}
        {tab === 'positions' && textField('name', '岗位名称')}
        {tab === 'employees' && <>{textField('employeeNo', '员工编号')}{textField('name', '员工姓名')}{selectField('departmentId', '部门', 'departments')}{selectField('positionId', '岗位', 'positions', false)}</>}
        {['departments', 'positions', 'employees'].includes(tab) && <Form.Item name="active" label="启用" valuePropName="checked"><Switch /></Form.Item>}
        {tab === 'accounts' && <>
          {!editing?.id && <>{textField('username', '登录账号（小写英文开头）')}{selectField('employeeId', '员工', 'employees')}
            <Form.Item name="password" label="初始密码（12–128字符，首次登录强制修改）" rules={[{ required: true, min: 12, max: 128 }]}><Input.Password autoComplete="new-password" /></Form.Item></>}
          {selectField('roleIds', '角色', 'roles', true, true)}
          {editing?.id && <Form.Item name="enabled" label="账号启用" valuePropName="checked"><Switch /></Form.Item>}
        </>}
        {tab === 'roles' && <>{textField('code', '角色编码（大写英文）')}{textField('name', '角色名称')}
          <Form.Item name="scope" label="数据范围" rules={[{ required: true }]}><Select options={[{ value: 'ALL', label: '全公司' }, { value: 'DEPARTMENT', label: '本部门' }, { value: 'SELF', label: '本人' }]} /></Form.Item>
          <Form.Item name="permissionCodes" label="授权操作" initialValue={[]}><Checkbox.Group options={options('permissions')} /></Form.Item>
          <Form.Item noStyle shouldUpdate>{() => <>{(form.getFieldValue('permissionCodes') ?? []).map((code: string) =>
            <Form.Item key={code} name={['permissionScopes', code]} label={`${(refs.permissions ?? []).find(p => p.code === code)?.name ?? code} · 范围`}>
              <Select allowClear placeholder="继承角色默认范围" options={[{ value: 'ALL', label: '全公司' }, { value: 'DEPARTMENT', label: '本部门' }, { value: 'SELF', label: '本人' }]} />
            </Form.Item>)}</>}</Form.Item>
        </>}
      </Form>
    </Modal>
    {!me.mustChangePassword && <Modal title="修改密码" open={passwordOpen} onCancel={() => setPasswordOpen(false)} footer={null}><LocationNavigation />{passwordPanel}</Modal>}
  </main>;
}
export default function OrganizationPage() {
  return <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#136b61' } }}><App><Workspace /></App></ConfigProvider>;
}
