'use client';
import { usePageLocation, LocationNavigation } from '../components/location-navigation';
import { useEffect, useRef, useState } from 'react';
import { Alert, App, Button, Card, ConfigProvider, Drawer, Empty, Form, Input, InputNumber, Modal, Pagination, Progress, Select, Space, Spin, Switch, Tabs, Tag, Typography } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { api, ApiError } from '../../lib/api';
import './workplace.css';
import { businessDate } from '@factoryos/shared';

type Me = { id: string; name: string; csrfToken: string; permissions: string[]; permissionScopes: Record<string, string>; mustChangePassword: boolean };
type Task = { id: string; code: string; title: string; instructions: string; kind: 'GENERAL'|'PRODUCTION'; status: string; dueDate: string; assignee: { name: string }; plannedQuantity?: string; approvedGood: string; approvedBad: string; approvedMinutes: number; progress: number; workOrder?: { code: string; productVersion: { name: string; version: string; unit: string } } };
type Report = { id: string; code: string; authorId: string; author?: { employee: { name: string } }; kind: 'DAILY'|'PRODUCTION'; status: string; revision: number; taskId?: string; task?: Task; workDate: string; startMinute: number; endMinute: number; minutes: number; content: string; exception: string; completedQuantity: string; goodQuantity: string; badQuantity: string; progress: number; reviewNote?: string; attachments: { id: string; originalName: string }[] };
type Page<T> = { items: T[]; total: number };
type History = { items: { id: string; action: string; createdAt: string; details?: { note?: string } }[]; total: number; submissions: { id: string; revision: number; snapshot: { content: string; exception: string; completedQuantity: string; minutes: number }; createdAt: string }[] };
type Option = { id: string; name?: string; code?: string; title?: string };
type ReportValues = { workDate: string; start: string; end: string; content: string; exception?: string; completedQuantity?: string; goodQuantity?: string; badQuantity?: string; progress?: number };
const statusNames: Record<string, string> = { OPEN: '待完成', COMPLETED: '已完成', DRAFT: '草稿', SUBMITTED: '待审核', RETURNED: '退回修改', APPROVED: '审核通过' };
const actionNames: Record<string, string> = { 'workplace.report.drafted': '保存草稿', 'workplace.report.edited': '修改记录', 'workplace.report.submitted': '提交审核', 'workplace.report.returned': '退回修改', 'workplace.report.approved': '审核通过', 'workplace.photo.uploaded': '补充照片', 'workplace.photo.downloaded': '下载照片' };
const day = () => businessDate();
const clock = (value: number) => `${String(Math.floor(value / 60)).padStart(2,'0')}:${String(value % 60).padStart(2,'0')}`;
const minute = (value: string) => { const [h,m] = value.split(':').map(Number); return h * 60 + m; };

function Workplace() {
  const { message } = App.useApp();
  const [me,setMe] = useState<Me|null>(null), [ready,setReady] = useState(false), [error,setError] = useState(''), [busy,setBusy] = useState(false);
  const [tab,setTab] = useState('tasks'), [team,setTeam] = useState(false), [page,setPage] = useState(1), [status,setStatus] = useState<string>(), [overdue,setOverdue] = useState(false);
  const [tasks,setTasks] = useState<Page<Task>>({items:[],total:0}), [reports,setReports] = useState<Page<Report>>({items:[],total:0});
  const [task,setTask] = useState<Task|null>(null), [report,setReport] = useState<Report|null>(null);
  const [comments,setComments] = useState<Page<{id:string;content:string;author:{employee:{name:string}}}>>({items:[],total:0}), [comment,setComment] = useState(''), [commentPage,setCommentPage] = useState(1);
  const [history,setHistory] = useState<History>({items:[],total:0,submissions:[]}), [historyPage,setHistoryPage] = useState(1), [reviewNote,setReviewNote] = useState('');
  const [editing,setEditing] = useState<{kind:'DAILY'|'PRODUCTION';task?:Task;report?:Report}|null>(null), [assigning,setAssigning] = useState(false);
  const [employees,setEmployees] = useState<Option[]>([]), [works,setWorks] = useState<Option[]>([]), [employeeQuery,setEmployeeQuery] = useState(''), [workQuery,setWorkQuery] = useState(''), [employeePage,setEmployeePage] = useState(1), [workPage,setWorkPage] = useState(1);
  const [from,setFrom] = useState(day()), [to,setTo] = useState(day()), [summary,setSummary] = useState<{kind:string;_sum:{minutes:number;completedQuantity:string;goodQuantity:string;badQuantity:string};_count:number}[]>([]);
  const [form] = Form.useForm<ReportValues>(), [assignment] = Form.useForm();
  const taskKind = Form.useWatch('kind',assignment);
  const requestKeys = useRef(new Map<string,string>());
  const canTeam = !!me && ['ALL','DEPARTMENT'].includes(me.permissionScopes['report.read']);
  const canAssign = me?.permissions.includes('task.assign');
  function fail(e: unknown) { setError((e as Error).message); if(e instanceof ApiError && e.status===401) setMe(null); }
  async function load() {
    const params = new URLSearchParams({view:team?'team':'mine',page:String(page),pageSize:'10'});
    if(status) params.set('status',status);
    if(tab==='tasks') { if(overdue) params.set('overdue','true'); setTasks(await api(`/workplace/tasks?${params}`)); }
    else { params.set('kind',tab==='daily'?'DAILY':'PRODUCTION'); setReports(await api(`/workplace/reports?${params}`)); }
  }
  useEffect(()=>{ api('/auth/me').then(setMe).catch(fail).finally(()=>setReady(true)); },[]);
  useEffect(()=>{ if(me&&!me.mustChangePassword) load().catch(fail); /* page controls drive reload */
  },[me,tab,team,page,status,overdue]);
  useEffect(()=>{ if(assigning) api(`/workplace/options?type=employees&q=${encodeURIComponent(employeeQuery)}&page=${employeePage}`).then(setEmployees).catch(fail); },[assigning,employeeQuery,employeePage]);
  useEffect(()=>{ if(assigning) api(`/workplace/options?type=works&q=${encodeURIComponent(workQuery)}&page=${workPage}`).then(setWorks).catch(fail); },[assigning,workQuery,workPage]);
  useEffect(()=>{ if(task) api(`/workplace/tasks/${task.id}/comments?page=${commentPage}&pageSize=10`).then(setComments).catch(fail); },[task,commentPage]);
  useEffect(()=>{ if(report) api(`/workplace/reports/${report.id}/history?page=${historyPage}&pageSize=10`).then(setHistory).catch(fail); },[report,historyPage]);
  async function act(fn:()=>Promise<void>) { setBusy(true); setError(''); try { await fn(); } catch(e) {fail(e);} finally {setBusy(false);} }
  async function showReport(id:string) { setReport(await api(`/workplace/reports/${id}`)); setHistoryPage(1); setReviewNote(''); }
  function edit(kind:'DAILY'|'PRODUCTION', selectedTask?:Task, selectedReport?:Report) {
    setEditing({kind,task:selectedTask,report:selectedReport}); form.resetFields();
    form.setFieldsValue(selectedReport ? {...selectedReport,workDate:selectedReport.workDate.slice(0,10),start:clock(selectedReport.startMinute),end:clock(selectedReport.endMinute)} : {workDate:day(),start:'09:00',end:'10:00',progress:selectedTask?.progress??0,goodQuantity:'0',badQuantity:'0'});
  }
  async function save(values:ReportValues) { await act(async()=>{
    const e=editing!;
    const body={kind:e.kind,taskId:e.report?.taskId??e.task?.id,workDate:values.workDate,startMinute:minute(values.start),endMinute:minute(values.end),content:values.content,exception:values.exception??'',...(e.kind==='DAILY'?{progress:values.progress??0}:{completedQuantity:values.completedQuantity,goodQuantity:values.goodQuantity,badQuantity:values.badQuantity}),...(e.report?{revision:e.report.revision}:{})};
    const row=await api(`/workplace/reports${e.report?`/${e.report.id}`:''}`,e.report?'PATCH':'POST',body,me!.csrfToken);
    setEditing(null); setTab(e.kind==='DAILY'?'daily':'production'); setPage(1); setTeam(false); setStatus(undefined); await load(); await showReport(row.id); message.success('已保存，可添加照片后提交');
  }); }
  async function submit() { if(!report) return; await act(async()=>{
    const key=`${report.id}:${report.revision}`; if(!requestKeys.current.has(key)) requestKeys.current.set(key,crypto.randomUUID());
    await api(`/workplace/reports/${report.id}/submit`,'POST',{revision:report.revision,requestKey:requestKeys.current.get(key)},me!.csrfToken); await showReport(report.id); await load(); message.success('已提交，审核通过后才计入正式进度');
  }); }
  async function review(decision:string) { if(!report) return; await act(async()=>{ await api(`/workplace/reports/${report.id}/review`,'POST',{revision:report.revision,decision,note:reviewNote},me!.csrfToken); await showReport(report.id); await load(); message.success(decision==='APPROVED'?'审核通过，正式进度已更新':'已退回修改'); }); }
 usePageLocation(me ? [team ? '团队工作' : '我的工作', tab === 'tasks' ? '任务' : tab === 'daily' ? '普通日报' : '生产报工', task?.title, report?.code, editing && (editing.kind === 'PRODUCTION' ? '生产报工草稿' : '普通日报草稿'), assigning && '主管派工'] : []);
  if(!ready) return <main><p><a href="/production">工序工单请进入手机工序报工 →</a></p><Spin/></main>;
  if(!me||me.mustChangePassword) return <main><p><a href="/production">工序工单请进入手机工序报工 →</a></p><Alert message="请先登录并完成初始密码修改" type="info"/><a href="/organization">前往登录</a></main>;
  return <main className="employee-platform">
    <header><div><strong>员工工作台</strong><p>{me.name} · 今天 {day()}</p></div><a href="/">首页</a></header>
    {error&&<Alert role="alert" message={error} type="error" closable onClose={()=>setError('')}/>}
    <Alert message="普通日报记录非生产工作；生产报工记录实际产量。两者分别统计，同一时段不可重复提交，审核通过才计入正式进度。" type="info"/>
    <Space wrap className="work-actions">
      {me.permissions.includes('report.write')&&<Button type="primary" onClick={()=>edit('DAILY')}>写普通日报</Button>}
      {canAssign&&<Button onClick={()=>{assignment.resetFields();assignment.setFieldsValue({kind:'GENERAL',dueDate:day()});setAssigning(true);}}>主管派工</Button>}
      {canTeam&&<Space>团队视图<Switch checked={team} onChange={v=>{setTeam(v);setPage(1);}}/></Space>}
      <Button onClick={()=>act(load)}>刷新</Button><a href="/business">订单与工单</a>
    </Space>
    <Tabs activeKey={tab} onChange={v=>{setTab(v);setPage(1);setStatus(undefined);}} items={[{key:'tasks',label:'我的任务 / 团队任务'},{key:'daily',label:'普通日报'},{key:'production',label:'生产报工'}]}/>
    <Space wrap className="work-actions"><Select aria-label="状态筛选" placeholder="全部状态" allowClear value={status} style={{minWidth:160}} onChange={v=>{setStatus(v);setPage(1);}} options={(tab==='tasks'?['OPEN','COMPLETED']:['DRAFT','SUBMITTED','RETURNED','APPROVED']).map(value=>({value,label:statusNames[value]}))}/>{tab==='tasks'&&<Space>仅逾期<Switch checked={overdue} onChange={v=>{setOverdue(v);setPage(1);}}/></Space>}{tab!=='tasks'&&<Button onClick={()=>{setStatus(team?'SUBMITTED':'RETURNED');setPage(1);}}>查看待办</Button>}</Space>
    <div className="work-cards">{tab==='tasks'?tasks.items.map(t=><Card key={t.id} title={t.title} extra={<Tag color={t.status==='COMPLETED'?'green':'blue'}>{statusNames[t.status]}</Tag>}>
      <p>{t.kind==='PRODUCTION'?'生产任务':'普通任务'} · {t.assignee.name}</p><p>截止 {t.dueDate.slice(0,10)} {t.status==='OPEN'&&t.dueDate.slice(0,10)<day()&&<Tag color="red">已逾期</Tag>}</p>
      <Progress percent={t.progress}/><p>已审核工时：{t.approvedMinutes} 分钟</p>{t.kind==='PRODUCTION'&&<p>计划 {t.plannedQuantity} · 合格 {t.approvedGood} · 不良 {t.approvedBad}</p>}
      <Space wrap><Button onClick={()=>{setTask(t);setCommentPage(1);}}>详情与评论</Button>{!team&&t.status==='OPEN'&&me.permissions.includes('report.write')&&<Button type="primary" onClick={()=>edit(t.kind==='PRODUCTION'?'PRODUCTION':'DAILY',t)}>{t.kind==='PRODUCTION'?'生产报工':'填写日报'}</Button>}</Space>
    </Card>):reports.items.map(r=><Card key={r.id} title={`${r.workDate.slice(0,10)} · ${r.task?.title??'普通工作'}`} extra={<Tag color={r.status==='APPROVED'?'green':r.status==='RETURNED'?'orange':'blue'}>{statusNames[r.status]}</Tag>}><p>{r.author?.employee.name} · {clock(r.startMinute)}—{clock(r.endMinute)} · {r.minutes}分钟</p><p className="work-excerpt">{r.content}</p>{r.kind==='PRODUCTION'&&<p>完成 {r.completedQuantity} / 合格 {r.goodQuantity} / 不良 {r.badQuantity}</p>}{r.exception&&<Tag color="red">有异常反馈</Tag>}<Button block onClick={()=>act(()=>showReport(r.id))}>查看 / 处理</Button></Card>)}</div>
    {(tab==='tasks'?tasks.total:reports.total)===0&&<Empty description="暂无记录"/>}<Pagination current={page} pageSize={10} total={tab==='tasks'?tasks.total:reports.total} onChange={setPage} showSizeChanger={false}/>
    <Card title="已审核统计（分类记账）" className="work-summary"><Space wrap><Input aria-label="统计开始日期" type="date" value={from} onChange={e=>setFrom(e.target.value)}/><Input aria-label="统计结束日期" type="date" value={to} onChange={e=>setTo(e.target.value)}/><Button onClick={()=>act(async()=>{setSummary((await api(`/workplace/summary?view=${team?'team':'mine'}&from=${from}&to=${to}`)).items);})}>查询统计</Button></Space>{summary.map(s=><p key={s.kind}>{s.kind==='DAILY'?'普通工作':'生产报工'}：{s._count}条，{s._sum.minutes}分钟{s.kind==='PRODUCTION'&&`，完成 ${s._sum.completedQuantity}，合格 ${s._sum.goodQuantity}，不良 ${s._sum.badQuantity}`}</p>)}</Card>
    <Modal title={editing?.kind==='PRODUCTION'?'生产报工草稿':'普通工作日报草稿'} open={!!editing} onCancel={()=>setEditing(null)} onOk={()=>form.submit()} confirmLoading={busy} okText="保存草稿" width={580} destroyOnHidden><LocationNavigation />
      <Form form={form} layout="vertical" onFinish={save}><p>{editing?.task?.title??editing?.report?.task?.title??'非生产工作记录'}</p><Form.Item label="工作日期" name="workDate" rules={[{required:true}]}><Input type="date"/></Form.Item><div className="work-form-pair"><Form.Item label="开始时间" name="start" rules={[{required:true}]}><Input type="time"/></Form.Item><Form.Item label="结束时间" name="end" rules={[{required:true}]}><Input type="time"/></Form.Item></div><Form.Item label="工作内容" name="content" rules={[{required:true}]}><Input.TextArea rows={4} maxLength={8000}/></Form.Item><Form.Item label="异常反馈（如有）" name="exception"><Input.TextArea rows={3} maxLength={4000}/></Form.Item>
      {editing?.kind==='PRODUCTION'?['completedQuantity','goodQuantity','badQuantity'].map((name,i)=><Form.Item key={name} label={['完成数量（合格 + 不良）','合格数量','不良数量'][i]} name={name} rules={[{required:true}]}><Input inputMode="decimal" placeholder="最多4位小数"/></Form.Item>):<Form.Item label="任务累计完成百分比（未关联任务时填0）" name="progress"><InputNumber min={0} max={100} precision={0}/></Form.Item>}</Form><Alert message="保存后可拍照上传，再提交主管审核。跨日工作请按天分开记录。" type="info"/>
    </Modal>
    <Modal title="主管派工" open={assigning} onCancel={()=>setAssigning(false)} onOk={()=>assignment.submit()} confirmLoading={busy} okText="派工" destroyOnHidden><LocationNavigation /><Form form={assignment} layout="vertical" onFinish={v=>act(async()=>{await api('/workplace/tasks','POST',v,me.csrfToken);setAssigning(false);await load();message.success('任务已派发');})}>
      <Form.Item name="kind" label="任务类型" rules={[{required:true}]}><Select options={[{value:'GENERAL',label:'普通工作'},{value:'PRODUCTION',label:'生产任务'}]}/></Form.Item><Form.Item name="title" label="任务名称" rules={[{required:true}]}><Input maxLength={120}/></Form.Item><Form.Item name="instructions" label="工作说明"><Input.TextArea maxLength={4000}/></Form.Item>
      <Form.Item name="assigneeId" label="执行员工" rules={[{required:true}]}><Select showSearch filterOption={false} onSearch={v=>{setEmployeeQuery(v);setEmployeePage(1);}} options={employees.map(e=>({value:e.id,label:e.name}))}/></Form.Item><Space><Button disabled={employeePage===1} onClick={()=>setEmployeePage(p=>p-1)}>上一组员工</Button><Button disabled={employees.length<30} onClick={()=>setEmployeePage(p=>p+1)}>下一组员工</Button></Space>
      <Form.Item name="dueDate" label="截止日期" rules={[{required:true}]}><Input type="date"/></Form.Item>{taskKind==='PRODUCTION'&&<><Form.Item name="workOrderId" label="已下达工单" rules={[{required:true}]} preserve={false}><Select showSearch filterOption={false} onSearch={v=>{setWorkQuery(v);setWorkPage(1);}} options={works.map(w=>({value:w.id,label:`${w.code} · ${w.title}`}))}/></Form.Item><Space><Button disabled={workPage===1} onClick={()=>setWorkPage(p=>p-1)}>上一组工单</Button><Button disabled={works.length<30} onClick={()=>setWorkPage(p=>p+1)}>下一组工单</Button></Space><Form.Item name="plannedQuantity" label="派工数量" rules={[{required:true}]} preserve={false}><Input inputMode="decimal"/></Form.Item></>}</Form></Modal>
    <Drawer title={task?.title} open={!!task} onClose={()=>setTask(null)} width={560}><LocationNavigation /><p>{task?.instructions}</p>{task?.workOrder&&<p>工单 {task.workOrder.code} · {task.workOrder.productVersion.name} / {task.workOrder.productVersion.version}</p>}<p>正式进度 {task?.progress}% · 已审核工时 {task?.approvedMinutes}分钟</p><Typography.Title level={5}>主管评论</Typography.Title>{comments.items.map(c=><Card key={c.id} size="small"><p>{c.author.employee.name}：{c.content}</p></Card>)}<Pagination current={commentPage} pageSize={10} total={comments.total} onChange={setCommentPage} showSizeChanger={false}/>{canAssign&&<><Input.TextArea aria-label="主管评论" value={comment} onChange={e=>setComment(e.target.value)} maxLength={2000}/><Button loading={busy} onClick={()=>act(async()=>{await api(`/workplace/tasks/${task!.id}/comments`,'POST',{content:comment},me.csrfToken);setComment('');setTask({...task!});})}>发布评论</Button></>}</Drawer>
    <Drawer title={report?.kind==='PRODUCTION'?'生产报工详情':'普通日报详情'} open={!!report} onClose={()=>setReport(null)} width={640}><LocationNavigation />
      {error&&<Alert message={error} type="error"/>}{report&&<><Tag>{statusNames[report.status]}</Tag><p>{report.workDate.slice(0,10)} · {clock(report.startMinute)}—{clock(report.endMinute)} · {report.minutes}分钟</p><p className="work-text">{report.content}</p>{report.exception&&<Alert message="异常反馈" description={report.exception} type="warning"/>}{report.kind==='PRODUCTION'?<p>完成 {report.completedQuantity} · 合格 {report.goodQuantity} · 不良 {report.badQuantity}</p>:<p>申报任务进度 {report.progress}%</p>}{report.reviewNote&&<Alert message="审核意见" description={report.reviewNote} type={report.status==='RETURNED'?'warning':'success'}/>}
      <Typography.Title level={5}>照片附件</Typography.Title>{report.attachments?.map(f=><p key={f.id}><a href={`/api/workplace/reports/${report.id}/photos/${f.id}`}>{f.originalName}</a></p>)}
      {report.authorId===me.id&&['DRAFT','RETURNED'].includes(report.status)&&<Space direction="vertical" style={{width:'100%'}}><label className="work-photo">拍照或选择照片（PNG/JPEG，最大5MiB）<input aria-label="添加工作照片" type="file" accept="image/png,image/jpeg" capture="environment" disabled={busy} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)act(async()=>{const body=new FormData();body.append('file',file);body.append('revision',String(report.revision));await api(`/workplace/reports/${report.id}/photos`,'POST',body,me.csrfToken);await showReport(report.id);});}}/></label><Button block onClick={()=>edit(report.kind,report.task,report)}>修改内容</Button><Button block type="primary" loading={busy} onClick={submit}>{report.status==='RETURNED'?'再次提交':'提交审核'}</Button></Space>}
      {report.status==='SUBMITTED'&&me.permissions.includes('report.review')&&report.authorId!==me.id&&<><Input.TextArea aria-label="审核意见" placeholder="审核意见必填；退回时说明如何修改" value={reviewNote} onChange={e=>setReviewNote(e.target.value)} maxLength={2000}/><Space className="work-actions"><Button type="primary" loading={busy} disabled={!reviewNote.trim()} onClick={()=>review('APPROVED')}>审核通过</Button><Button danger loading={busy} disabled={!reviewNote.trim()} onClick={()=>review('RETURNED')}>退回修改</Button></Space></>}
      <Typography.Title level={5}>历史记录</Typography.Title>{history.items.map(h=><p key={h.id}>{new Date(h.createdAt).toLocaleString()} · {actionNames[h.action]??h.action}{h.details?.note&&`：${h.details.note}`}</p>)}<Typography.Title level={5}>历次提交快照</Typography.Title>{history.submissions.map(s=><Card key={s.id} size="small" title={`提交版本 ${s.revision}`}><p className="work-text">{s.snapshot.content}</p><p>{s.snapshot.minutes}分钟 · 完成数量 {s.snapshot.completedQuantity}</p>{s.snapshot.exception&&<p>异常：{s.snapshot.exception}</p>}</Card>)}<Pagination current={historyPage} pageSize={10} total={Math.max(history.total,history.submissions.length)} onChange={setHistoryPage} showSizeChanger={false}/></>}
    </Drawer>
  </main>;
}
export default function Page(){return <ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#136b61',borderRadius:10,controlHeight:44}}}><App><Workplace/></App></ConfigProvider>;}

