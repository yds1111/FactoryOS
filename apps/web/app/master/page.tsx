'use client';
import { usePageLocation, LocationNavigation } from '../components/location-navigation';
import { useEffect, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Descriptions, Drawer, Form, Input, Modal, Pagination, Popconfirm, Select, Space, Table, Tabs, Tag, Typography } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { api, ApiError } from '../../lib/api';

type Kind = 'customers' | 'suppliers' | 'products';
type Me = { name: string; permissions: string[]; permissionScopes: Record<string, string>; csrfToken: string; mustChangePassword: boolean };
type Row = { id: string; code?: string; sku?: string; name: string; contact?: string; phone?: string; address?: string; paymentTerms?: string; category?: string; qualifications?: string; reviewStatus?: string; reviewNote?: string; specification?: string; unit?: string; productionMode?: string; businessType?: string; version?: string; active: boolean; revision: number; department?: { id: string; name: string } };
type FileRow = { id: string; originalName: string; size: number; createdAt: string; productVersionId?: string };
type Audit = { id: string; action: string; createdAt: string; actorId?: string; outcome: string; details?: Record<string, unknown> };
type Version = { id: string; version: string; name: string; specification: string; unit: string; createdAt: string };
type Page<T> = { items: T[]; total: number; page: number; pageSize: number };
const configs = { customers: { name: '客户', prefix: 'customer' }, suppliers: { name: '供应商', prefix: 'supplier' }, products: { name: '产品', prefix: 'product' } };
const business = [{ value: 'CUSTOM_PROCESSING', label: '定制加工' }, { value: 'CUSTOMER_MATERIAL', label: '来料加工' }, { value: 'OWN_PRODUCT', label: '自主产品' }];
const categories = [{ value: 'MATERIAL', label: '材料供应商' }, { value: 'OUTSOURCE', label: '外协供应商' }, { value: 'SERVICE', label: '服务供应商' }];
const reviews = [{ value: 'PENDING', label: '待审核' }, { value: 'APPROVED', label: '审核通过' }, { value: 'REJECTED', label: '审核驳回' }];
function Workspace() {
  const { message } = App.useApp();
  const [me, setMe] = useState<Me | null>(null);
  const [ready, setReady] = useState(false);
  const [kind, setKind] = useState<Kind>('customers');
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(20);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [data, setData] = useState<Page<Row>>({ items: [], total: 0, page: 1, pageSize: 20 });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Row | null | undefined>();
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);
  const [detailTab, setDetailTab] = useState('info');
  const [detailPage, setDetailPage] = useState(1);
  const [files, setFiles] = useState<Page<FileRow>>({ items: [], total: 0, page: 1, pageSize: 10 });
  const [versions, setVersions] = useState<Page<Version>>({ items: [], total: 0, page: 1, pageSize: 10 });
  const [logs, setLogs] = useState<Page<Audit>>({ items: [], total: 0, page: 1, pageSize: 10 });
  const [currentVersionId, setCurrentVersionId] = useState('');
  const [upload, setUpload] = useState<File | null>(null);
  const [reviewing, setReviewing] = useState<Row | null>(null);
  const [form] = Form.useForm();
  const [reviewForm] = Form.useForm();
  const [searchForm] = Form.useForm();
  const config = configs[kind];
  const canWrite = me?.permissions.includes(`${config.prefix}.write`);
  function failure(e: unknown) { setError((e as Error).message); if (e instanceof ApiError && e.status === 401) setMe(null); }
  useEffect(() => {
    api('/auth/me').then((user: Me) => {
      setMe(user);
      setKind((Object.keys(configs) as Kind[]).find(k => user.permissions.includes(`${configs[k].prefix}.read`)) ?? 'customers');
    }).catch(failure).finally(() => setReady(true));
  }, []);
  useEffect(() => {
    if (!me || me.mustChangePassword || !me.permissions.includes(`${configs[kind].prefix}.read`)) return;
    let active = true;
    setLoading(true);
    const query = new URLSearchParams({ ...filters, page: String(page), pageSize: String(size) });
    api(`/master/${kind}?${query}`).then(result => { if (active) { setData(result); setError(''); } }).catch(e => { if (active) failure(e); }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [kind, page, size, filters, me]);
  async function reload() {
    const query = new URLSearchParams({ ...filters, page: String(page), pageSize: String(size) });
    setData(await api(`/master/${kind}?${query}`));
  }
  useEffect(() => {
    if (!detail || detailTab === 'info') return;
    let active = true;
    const suffix = detailTab === 'files' ? 'attachments' : detailTab === 'versions' ? 'versions' : 'audit';
    api(`/master/${kind}/${detail.id}/${suffix}?page=${detailPage}&pageSize=10`).then(result => {
      if (!active) return;
      if (detailTab === 'files') setFiles(result); else if (detailTab === 'versions') setVersions(result); else setLogs(result);
    }).catch(e => { if (active) failure(e); });
    return () => { active = false; };
  }, [detail, detailTab, detailPage, kind]);
  async function openEdit(row: Row | null) {
    try {
      if (!row && me?.permissionScopes[`${config.prefix}.write`] === 'ALL' && me.permissions.includes('department.read')) setDepartments(await api('/org/departments'));
      form.resetFields();
      form.setFieldsValue(row ? { ...row, ...(kind === 'products' ? { version: '' } : {}) } : { contact: '', phone: '', address: '', paymentTerms: '', qualifications: '', specification: '', unit: '件', category: kind === 'suppliers' ? 'MATERIAL' : '成品', productionMode: 'MTO', businessType: 'CUSTOM_PROCESSING', version: 'V1' });
      setEditing(row);
    } catch (e) { failure(e); }
  }
  async function showDetail(row: Row) {
    try {
      setDetail(await api(`/master/${kind}/${row.id}`)); setDetailTab('info'); setDetailPage(1); setUpload(null);
      if (kind === 'products') {
        const result: Page<Version> = await api(`/master/products/${row.id}/versions?pageSize=1`);
        setCurrentVersionId(result.items[0]?.id ?? '');
      }
    } catch (e) { failure(e); }
  }
  const input = (name: string, label: string, required = true, multiline = false, maxLength = 120) => <Form.Item key={name} name={name} label={label} rules={[{ required }]}>{multiline ? <Input.TextArea maxLength={maxLength} rows={3} /> : <Input maxLength={maxLength} disabled={name === 'sku' && !!editing} />}</Form.Item>;
 usePageLocation(me ? [`${config.name}档案`, detail && `${detail.code ?? detail.sku ?? ''} · ${detail.name}`, detail && ({info:'档案详情',versions:'版本记录',files:'图纸与附件',audit:'操作审计'}[detailTab]), editing !== undefined && `${editing ? '编辑' : '新增'}${config.name}`, reviewing && '供应商审核'] : []);
  if (!ready) return <main>正在验证账号…</main>;
  if (!me || me.mustChangePassword) return <main><Card title="请先登录并完成初始密码修改"><a href="/organization">前往登录 / 修改密码</a></Card></main>;
  const visible = (Object.keys(configs) as Kind[]).filter(k => me.permissions.includes(`${configs[k].prefix}.read`));
  if (!visible.length) return <main><Alert type="warning" message="当前账号没有档案查看权限" /><a href="/organization">返回账号工作台</a></main>;
  return <main>
    <header><strong>FactoryOS</strong><span>基础档案</span><a href="/organization">{me.name} · 账号与组织</a></header>
    <Typography.Title level={2}>客户、供应商与产品</Typography.Title>
    <Typography.Paragraph type="secondary">档案按权限共享，产品按版本追溯。附件仅向有权查看所属档案的人员开放。</Typography.Paragraph>
    {error && <Alert type="error" message={error} showIcon closable onClose={() => setError('')} />}
    <Tabs activeKey={kind} onChange={value => { setKind(value as Kind); setPage(1); setFilters({}); searchForm.resetFields(); setDetail(null); }} items={visible.map(key => ({ key, label: `${configs[key].name}档案` }))} />
    <Form form={searchForm} layout="inline" className="master-filters" onFinish={values => { setPage(1); setFilters(Object.fromEntries(Object.entries(values).filter(([, v]) => typeof v === 'string' && v !== '')) as Record<string, string>); }}>
      <Form.Item name="q"><Input aria-label="查询编号或名称" placeholder="编号 / SKU / 名称" allowClear /></Form.Item>
      <Form.Item name="active"><Select aria-label="档案状态筛选" placeholder="全部状态" allowClear style={{ width: 120 }} options={[{ value: 'true', label: '启用' }, { value: 'false', label: '停用' }]} /></Form.Item>
      {kind === 'suppliers' && <><Form.Item name="category"><Select placeholder="供应商类别" allowClear style={{ width: 150 }} options={categories} /></Form.Item><Form.Item name="reviewStatus"><Select placeholder="审核状态" allowClear style={{ width: 140 }} options={reviews} /></Form.Item></>}
      {kind === 'products' && <><Form.Item name="category"><Input placeholder="产品类别（精确）" /></Form.Item><Form.Item name="businessType"><Select placeholder="业务类型" allowClear style={{ width: 140 }} options={business} /></Form.Item><Form.Item name="productionMode"><Select placeholder="生产模式" allowClear style={{ width: 120 }} options={[{ value: 'MTO', label: 'MTO 按单' }, { value: 'MTS', label: 'MTS 备货' }]} /></Form.Item></>}
      <Form.Item><Button htmlType="submit">查询</Button></Form.Item>
      {canWrite && <Form.Item><Button type="primary" onClick={() => void openEdit(null)}>新增{config.name}</Button></Form.Item>}
    </Form>
    <Table<Row> rowKey="id" loading={loading} dataSource={data.items} scroll={{ x: 900 }} pagination={{ current: page, pageSize: size, total: data.total, showSizeChanger: true, pageSizeOptions: [10, 20, 50, 100], onChange: (p, s) => { setPage(p); setSize(s); } }} columns={[
      { title: '编号 / SKU', render: (_, row) => <Button type="link" onClick={() => void showDetail(row)}>{row.code ?? row.sku}</Button> },
      { title: '名称', dataIndex: 'name' },
      { title: '部门', render: (_, row) => row.department?.name },
      { title: kind === 'products' ? '模式 / 版本' : '联系人', render: (_, row) => kind === 'products' ? `${row.productionMode} · ${row.version}` : row.contact || '—' },
      { title: '状态', render: (_, row) => <Space><Tag color={row.active ? 'green' : 'default'}>{row.active ? '启用' : '停用'}</Tag>{kind === 'suppliers' && <Tag>{reviews.find(r => r.value === row.reviewStatus)?.label}</Tag>}</Space> },
      { title: '操作', render: (_, row) => <Space wrap>
        <Button onClick={() => void showDetail(row)}>详情 / 附件</Button>
        {canWrite && <><Button disabled={!row.active} onClick={() => void openEdit(row)}>{kind === 'products' ? '编辑并升版' : '编辑'}</Button><Popconfirm title={`确认${row.active ? '停用' : '启用'}此档案？`} onConfirm={async () => {
          try { await api(`/master/${kind}/${row.id}/status`, 'PATCH', { active: !row.active, revision: row.revision }, me.csrfToken); await reload(); message.success('状态已更新'); } catch (e) { failure(e); }
        }}><Button danger={row.active}>{row.active ? '停用' : '启用'}</Button></Popconfirm></>}
        {kind === 'suppliers' && me.permissions.includes('supplier.review') && <Button disabled={!row.active} onClick={() => { reviewForm.resetFields(); setReviewing(row); }}>审核</Button>}
      </Space> },
    ]} />
    <Modal title={`${editing ? '编辑' : '新增'}${config.name}${kind === 'products' && editing ? ' · 创建新版本' : ''}`} open={editing !== undefined} onCancel={() => setEditing(undefined)} confirmLoading={saving} onOk={async () => {
      try {
        const values = await form.validateFields(); setSaving(true);
        await api(`/master/${kind}${editing ? `/${editing.id}` : ''}`, editing ? 'PATCH' : 'POST', { ...values, ...(editing ? { revision: editing.revision } : {}) }, me.csrfToken);
        setEditing(undefined); await reload(); message.success('档案已保存');
      } catch (e) { if (e instanceof Error) message.error(e.message); } finally { setSaving(false); }
    }} destroyOnHidden><LocationNavigation />
      <Form form={form} layout="vertical" preserve={false}>
        {input(kind === 'products' ? 'sku' : 'code', kind === 'products' ? 'SKU' : '编号', true, false, 40)}{input('name', '名称')}
        {!editing && me.permissionScopes[`${config.prefix}.write`] === 'ALL' && <Form.Item name="departmentId" label="归属部门（不选则为本人部门）"><Select allowClear options={departments.map(d => ({ value: d.id, label: d.name }))} /></Form.Item>}
        {kind !== 'products' && <>{input('contact', '联系人', false, false, 80)}{input('phone', '电话', false, false, 40)}</>}
        {kind === 'customers' && <>{input('address', '地址', false, true, 500)}{input('paymentTerms', '结算条件', false, true, 300)}</>}
        {kind === 'suppliers' && <><Form.Item name="category" label="供应商类别" rules={[{ required: true }]}><Select options={categories} /></Form.Item>{input('qualifications', '资质说明（证明文件在附件中上传）', false, true, 2000)}<Alert type="info" message="修改档案或上传新资质附件后，审核状态会回到待审核。" /></>}
        {kind === 'products' && <>{input('specification', '规格', false, true, 2000)}{input('unit', '单位', true, false, 30)}{input('category', '类别', true, false, 60)}
          <Form.Item name="businessType" label="业务类型" rules={[{ required: true }]}><Select options={business} /></Form.Item>
          <Form.Item name="productionMode" label="生产模式" rules={[{ required: true }]}><Select options={[{ value: 'MTO', label: 'MTO 按单生产' }, { value: 'MTS', label: 'MTS 备货生产' }]} /></Form.Item>
          {input('version', editing ? `新版本号（当前 ${editing.version}，禁止覆盖历史）` : '版本号', true, false, 30)}</>}
      </Form>
    </Modal>
    <Modal title="供应商审核" open={!!reviewing} onCancel={() => setReviewing(null)} confirmLoading={saving} onOk={async () => {
      try { const values = await reviewForm.validateFields(); setSaving(true); await api(`/master/suppliers/${reviewing!.id}/review`, 'POST', { ...values, revision: reviewing!.revision }, me.csrfToken); setReviewing(null); await reload(); message.success('审核已记录'); }
      catch (e) { if (e instanceof Error) message.error(e.message); } finally { setSaving(false); }
    }}><LocationNavigation />
      <Form form={reviewForm} layout="vertical"><Form.Item name="reviewStatus" label="结论" rules={[{ required: true }]}><Select options={reviews.filter(r => r.value !== 'PENDING')} /></Form.Item><Form.Item name="reviewNote" label="审核意见" rules={[{ required: true }]}><Input.TextArea maxLength={1000} /></Form.Item></Form>
    </Modal>
    <Drawer title={`${detail?.code ?? detail?.sku ?? ''} · ${detail?.name ?? ''}`} open={!!detail} onClose={() => setDetail(null)} size="large"><LocationNavigation />
      <Tabs activeKey={detailTab} onChange={key => { setDetailTab(key); setDetailPage(1); }} items={[{ key: 'info', label: '档案详情' }, ...(kind === 'products' ? [{ key: 'versions', label: '版本记录' }] : []), { key: 'files', label: '图纸与附件' }, { key: 'audit', label: '操作审计' }]} />
      {detailTab === 'info' && detail && <Descriptions column={1} bordered items={Object.entries({ 编号: detail.code ?? detail.sku, 名称: detail.name, 联系人: detail.contact, 电话: detail.phone, 地址: detail.address, 结算条件: detail.paymentTerms, 资质: detail.qualifications, 审核意见: detail.reviewNote, 规格: detail.specification, 单位: detail.unit, 类别: detail.category, 生产模式: detail.productionMode, 业务类型: business.find(b => b.value === detail.businessType)?.label, 版本: detail.version, 状态: detail.active ? '启用' : '停用', 归属部门: detail.department?.name }).filter(([, v]) => v !== undefined).map(([label, children]) => ({ label, children: children || '—' }))} />}
      {detailTab === 'versions' && <><Table rowKey="id" dataSource={versions.items} pagination={false} columns={[{ title: '版本', dataIndex: 'version' }, { title: '名称', dataIndex: 'name' }, { title: '规格', dataIndex: 'specification' }, { title: '单位', dataIndex: 'unit' }]} /><Pagination current={detailPage} pageSize={10} total={versions.total} onChange={setDetailPage} /></>}
      {detailTab === 'files' && <>
        <Alert type="info" message={`仅接受PDF、PNG、JPEG，单文件不超过5MB。${kind === 'products' ? `上传将绑定当前版本 ${detail?.version}，历史版本附件不可覆盖。` : ''}`} />
        {canWrite && detail?.active && <Space wrap className="attachment-actions"><input aria-label="选择图纸或附件" type="file" accept=".pdf,.png,.jpg,.jpeg" onChange={event => setUpload(event.target.files?.[0] ?? null)} /><Button loading={saving} disabled={!upload} onClick={async () => {
          if (!upload || !detail) return;
          if (upload.size > 5 * 1024 * 1024) { message.error('文件不能超过5MB'); return; }
          try {
            setSaving(true); const body = new FormData(); body.set('file', upload); if (kind === 'products') body.set('versionId', currentVersionId);
            await api(`/master/${kind}/${detail.id}/attachments`, 'POST', body, me.csrfToken);
            setUpload(null); setDetail(await api(`/master/${kind}/${detail.id}`)); await reload(); message.success('附件已保存');
          } catch (e) { failure(e); } finally { setSaving(false); }
        }}>上传</Button></Space>}
        <Table rowKey="id" dataSource={files.items} pagination={false} columns={[{ title: '名称', dataIndex: 'originalName' }, { title: '大小', render: (_, r) => `${(r.size / 1024).toFixed(1)} KB` }, { title: '版本ID', render: (_, r) => r.productVersionId ?? '—' }, { title: '操作', render: (_, r) => <a href={`/api/master/${kind}/${detail!.id}/attachments/${r.id}`}>下载</a> }]} />
        <Pagination current={detailPage} pageSize={10} total={files.total} onChange={setDetailPage} />
      </>}
      {detailTab === 'audit' && <><Table rowKey="id" dataSource={logs.items} pagination={false} columns={[{ title: '动作', dataIndex: 'action' }, { title: '结果', dataIndex: 'outcome' }, { title: '时间', render: (_, r) => new Date(r.createdAt).toLocaleString('zh-CN') }]} /><Pagination current={detailPage} pageSize={10} total={logs.total} onChange={setDetailPage} /></>}
    </Drawer>
  </main>;
}
export default function MasterPage() { return <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#136b61' } }}><App><Workspace /></App></ConfigProvider>; }
