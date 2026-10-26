'use client';
import { useState } from 'react';
import { Alert, Button, Card, ConfigProvider, Form, Input, Typography } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { api } from '../../lib/api';
export default function ForgotPassword() {
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[success,setSuccess]=useState('');
  return <ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#136b61',controlHeight:44}}}><main className="auth-shell"><Card title="忘记密码 / 找回密码"><Typography.Paragraph>输入你的登录账号，然后通过公司内部渠道联系管理员核实身份。管理员会提供一次性重置链接。</Typography.Paragraph>{error&&<Alert type="error" message={error} showIcon/>}{success?<Alert type="success" message={success} showIcon/>:<Form layout="vertical" onFinish={async values=>{setBusy(true);setError('');try{const {csrfToken}=await api('/auth/csrf');const result=await api('/auth/forgot-password','POST',values,csrfToken);setSuccess(result.message);}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><Form.Item name="username" label="登录账号" rules={[{required:true,min:3,max:50}]}><Input autoComplete="username" placeholder="例如：zhang.san"/></Form.Item><Button htmlType="submit" type="primary" loading={busy} block>提交找回申请</Button></Form>}<p>忘记账号？请让管理员按姓名或员工编号查询。</p><div className="auth-links"><a href="/organization">返回登录</a><a href="/account-help">还没有账号？查看开通说明</a></div></Card></main></ConfigProvider>;
}
