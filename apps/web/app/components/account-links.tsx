'use client';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { api } from '../../lib/api';
export function AccountLinks() {
  const pathname = usePathname();
  const [me, setMe] = useState<{ name: string; permissions: string[]; csrfToken: string } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const refresh = () => { api('/auth/me').then(v => { if (active) setMe(v); }).catch(() => { if (active) setMe(null); }); };
    refresh(); window.addEventListener('factoryos-auth-changed', refresh);
    return () => { active = false; window.removeEventListener('factoryos-auth-changed', refresh); };
  }, [pathname]);
  return <nav className="global-account-nav" aria-label="账号与安全入口"><a href="/workplace">员工工作台</a>{me ? <><span>{me.name}</span><a href="/account">修改密码</a>{me.permissions.includes('account.manage') && <a href="/account-management">账号管理</a>}<button type="button" onClick={async () => { try { await api('/auth/logout', 'POST', {}, me.csrfToken); window.location.assign('/organization'); } catch (e) { setError((e as Error).message); } }}>退出登录</button></> : <><a href="/organization">登录</a><a href="/forgot-password">忘记密码</a></>}<a href="/account-help">账号开通说明</a>{error && <span role="alert">{error}</span>}</nav>;
}
