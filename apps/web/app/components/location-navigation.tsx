'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';

const modules: Record<string, string> = {
  '/': '首页', '/organization': '组织与权限', '/master': '基础档案',
  '/business': '订单、合同与生产计划', '/workplace': '员工工作台', '/plm': '产品研发 PLM',
  '/account': '修改密码', '/account-management': '账号管理',
  '/account-help': '账号开通说明', '/forgot-password': '忘记密码', '/reset-password': '重置密码',
};
type Location = { pathname: string; parts: string[] };
const LocationContext = createContext<{ location: Location; setLocation: (value: Location) => void }>({
  location: { pathname: '', parts: [] }, setLocation: () => {},
});

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<Location>({ pathname: '', parts: [] });
  return <LocationContext.Provider value={{ location, setLocation }}>{children}</LocationContext.Provider>;
}

/** Page state is the source of truth: switching tabs or closing a detail updates the trail. */
export function usePageLocation(parts: (string | null | undefined | false)[]) {
  const pathname = usePathname();
  const { setLocation } = useContext(LocationContext);
  const serialized = JSON.stringify(parts.filter((part): part is string => typeof part === 'string' && !!part));
  useEffect(() => {
    setLocation({ pathname, parts: JSON.parse(serialized) as string[] });
    return () => setLocation({ pathname: '', parts: [] });
  }, [pathname, serialized, setLocation]);
}

export function LocationNavigation() {
  const pathname = usePathname();
  const { location } = useContext(LocationContext);
  const parts = location.pathname === pathname ? location.parts : [];
  const moduleName = modules[pathname] ?? '当前页面';
  return <nav className="location-navigation" aria-label="当前位置">
    <Link className="home-link" href="/">← 返回首页</Link>
    <ol aria-live="polite">
      <li>{pathname === '/' ? <strong aria-current="page">首页</strong> : <Link href="/">首页</Link>}</li>
      {pathname !== '/' && <li>{parts.length ? <Link href={pathname}>{moduleName}</Link> : <strong aria-current="page">{moduleName}</strong>}</li>}
      {parts.map((part, index) => <li key={`${index}-${part}`}><span aria-current={index === parts.length - 1 ? 'location' : undefined}>{part}</span></li>)}
    </ol>
  </nav>;
}
