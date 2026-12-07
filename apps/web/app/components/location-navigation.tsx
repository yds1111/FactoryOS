'use client';
import { createContext, useContext, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeftOutlined } from '@ant-design/icons';
import { groupForPath, titleForPath } from './module-directory';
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

export function LocationNavigation({ inShell = false }: { inShell?: boolean }) {
  const pathname = usePathname();
  const { location } = useContext(LocationContext);
  const parts = location.pathname === pathname ? location.parts : [];
  const moduleName = titleForPath(pathname);
  const group = groupForPath(pathname);
  return <nav className={inShell ? 'location-navigation fo-breadcrumb' : 'location-navigation'} aria-label="当前位置">
    {pathname !== '/' && <Link className="home-link" href="/"><ArrowLeftOutlined aria-hidden />返回首页</Link>}
    <ol aria-live="polite">
      <li>{pathname === '/' ? <strong aria-current="page">首页</strong> : <Link href="/">首页</Link>}</li>
      {inShell && group && <li>{group.label}</li>}
      {pathname !== '/' && <li>{parts.length ? <Link href={pathname}>{moduleName}</Link> : <strong aria-current="page">{moduleName}</strong>}</li>}
      {parts.map((part, index) => <li key={`${index}-${part}`}><span aria-current={index === parts.length - 1 ? 'location' : undefined}>{part}</span></li>)}
    </ol>
  </nav>;
}
