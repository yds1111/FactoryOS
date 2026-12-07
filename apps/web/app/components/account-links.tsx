'use client';
import { DownOutlined, QuestionCircleOutlined, UserOutlined } from '@ant-design/icons';
import { Button, Dropdown, type MenuProps } from 'antd';
import Link from 'next/link';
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
  const accountItems: MenuProps['items'] = me ? [
    { key: 'password', label: <Link href="/account">修改密码</Link> },
    ...(me.permissions.includes('account.manage') ? [{ key: 'accounts', label: <Link href="/account-management">账号管理</Link> }] : []),
    { key: 'logout', label: '退出登录', onClick: async () => {
      try { await api('/auth/logout', 'POST', {}, me.csrfToken); window.location.assign('/organization'); }
      catch (e) { setError((e as Error).message); }
    } },
  ] : [{ key: 'forgot', label: <Link href="/forgot-password">忘记密码</Link> }];

  return <nav className="global-account-nav" aria-label="账号与安全入口">
    <Link className="fo-help-link" href="/account-help" aria-label="账号开通与找回帮助">
      <QuestionCircleOutlined aria-hidden /><span>账号帮助</span>
    </Link>
    {!me && <Button type="primary" href="/organization">登录</Button>}
    <Dropdown menu={{ items: accountItems }} trigger={['click']}>
      <Button className="fo-account-button" aria-label={me ? me.name + '的账号菜单' : '账号选项'}>
        <span className="fo-user-icon"><UserOutlined aria-hidden /></span>
        {me && <span className="fo-user-name">{me.name}</span>}<DownOutlined aria-hidden />
      </Button>
    </Dropdown>
    {error && <span className="fo-account-error" role="alert">{error}</span>}
  </nav>;
}
