import type { Metadata } from 'next';
import { AntdRegistry } from '@ant-design/nextjs-registry';
import './styles.css';
import { AccountLinks } from './components/account-links';
import { LocationNavigation, LocationProvider } from './components/location-navigation';
export const metadata: Metadata = { title: 'FactoryOS · 制造协同工作台', description: '面向制造企业的订单、生产与经营协同平台', referrer: 'no-referrer' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body><AntdRegistry><LocationProvider><AccountLinks /><LocationNavigation />{children}</LocationProvider></AntdRegistry></body></html>;
}
