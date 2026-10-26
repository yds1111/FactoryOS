'use client';
import { useEffect, useRef, useState } from 'react';
import { Alert, Button, Card, ConfigProvider, Form, Input } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { api } from '../../lib/api';
export default function ResetPassword() {
  const [token,setToken]=useState<string|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[done,setDone]=useState(false);
  const loaded=useRef(false);
  useEffect(()=>{if(loaded.current)return;loaded.current=true;const value=new URLSearchParams(window.location.hash.slice(1)).get('token')??'';setToken(/^[a-f0-9]{64}$/.test(value)?value:'');window.history.replaceState(null,'',window.location.pathname);},[]);
  return <ConfigProvider locale={zhCN} theme={{token:{colorPrimary:'#136b61',controlHeight:44}}}><main className="auth-shell"><Card title="设置新密码">{token===null?<p>读取重置链接…</p>:done?<Alert type="success" message="密码已重置，所有会话已退出，请使用新密码登录。"/>:!token?<Alert type="warning" message="缺少有效重置链接，请联系管理员重新生成。"/>:<><Alert type="info" message="链接15分钟有效，只能使用一次。请设置与原密码不同的新密码，重置后需重新登录。"/>{error&&<Alert type="error" message={error}/>}<Form layout="vertical" onFinish={async values=>{setBusy(true);setError('');try{const {csrfToken}=await api('/auth/csrf');await api('/auth/reset-password','POST',{token,newPassword:values.newPassword},csrfToken);setToken('');setDone(true);window.dispatchEvent(new Event('factoryos-auth-changed'));}catch(e){setError((e as Error).message);}finally{setBusy(false);}}}><Form.Item name="newPassword" label="新密码（12–128字符）" rules={[{required:true,min:12,max:128}]}><Input.Password autoComplete="new-password"/></Form.Item><Form.Item name="confirmPassword" label="再次输入新密码" dependencies={['newPassword']} rules={[{required:true},({getFieldValue})=>({validator:(_,value)=>value===getFieldValue('newPassword')?Promise.resolve():Promise.reject(new Error('两次密码不一致'))})]}><Input.Password autoComplete="new-password"/></Form.Item><Button type="primary" htmlType="submit" loading={busy} block>重置密码</Button></Form></>}<div className="auth-links"><a href="/organization">返回登录</a><a href="/forgot-password">重新申请</a></div></Card></main></ConfigProvider>;
}
