'use client';

import { AppstoreOutlined, HomeOutlined, MenuOutlined } from '@ant-design/icons';
import { ConfigProvider, Drawer, Menu, type MenuProps } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { AccountLinks } from './account-links';
import { groupIcons } from './group-icons';
import { LocationNavigation } from './location-navigation';
import { groupForPath, moduleGroups } from './module-directory';

function Brand() {
  return <Link href="/" className="fo-brand" aria-label="FactoryOS 首页">
    <span className="fo-brand-icon"><AppstoreOutlined aria-hidden /></span>
    <span>Factory<span>OS</span></span>
  </Link>;
}

function ModuleMenu({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  const [expanded, setExpanded] = useState<{ path: string; keys: string[] }>();
  const activeGroup = groupForPath(pathname);
  const openKeys = expanded?.path === pathname ? expanded.keys : activeGroup ? [activeGroup.key] : [];
  const items: MenuProps['items'] = [
    { key: '/', icon: <HomeOutlined />, label: <Link href="/" aria-current={pathname === '/' ? 'page' : undefined} onClick={onNavigate}>工作台</Link> },
    ...moduleGroups.map(group => {
      const Icon = groupIcons[group.key];
      return { key: group.key, icon: <Icon />, label: group.label, children: group.modules.map(module => ({
        key: module.href,
        label: <Link href={module.href} aria-current={pathname === module.href ? 'page' : undefined} onClick={onNavigate}>{module.title}</Link>,
      })) };
    }),
  ];
  return <nav aria-label="业务导航">
    <Menu className="fo-menu" mode="inline" inlineIndent={17} items={items} selectedKeys={[pathname]} openKeys={openKeys}
      onOpenChange={keys => setExpanded({ path: pathname, keys })} />
  </nav>;
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  return <ConfigProvider locale={zhCN} theme={{
    token: { colorPrimary: '#136b61', borderRadius: 8, colorText: '#182630', colorTextSecondary: '#556573' },
    components: { Menu: { itemHeight: 42, itemMarginInline: 0, itemSelectedBg: '#e6f2ef', itemSelectedColor: '#125e55', subMenuItemBg: 'transparent' } },
  }}>
    <div className="fo-shell">
      <a className="fo-skip" href="#main-workspace">跳到主要内容</a>
      <aside className="fo-sidebar"><Brand /><ModuleMenu pathname={pathname} /></aside>
      <div className="fo-main">
        <header className="fo-topbar">
          <div className="fo-mobile-brand"><button type="button" className="fo-icon-button" aria-label="打开业务导航"
            aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><MenuOutlined aria-hidden /></button><Brand /></div>
          <div className="fo-top-location"><LocationNavigation inShell /></div>
          <AccountLinks />
        </header>
        <div className="fo-mobile-location"><LocationNavigation inShell /></div>
        <div className="fo-content" id="main-workspace" tabIndex={-1}>{children}</div>
      </div>
      <Drawer title="业务导航" placement="left" width={276} open={menuOpen} onClose={() => setMenuOpen(false)}
        destroyOnHidden classNames={{ body: 'fo-mobile-drawer-body' }}>
        <ModuleMenu pathname={pathname} onNavigate={() => setMenuOpen(false)} />
      </Drawer>
    </div>
  </ConfigProvider>;
}
