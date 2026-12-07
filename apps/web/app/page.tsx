'use client';

import {
  ArrowRightOutlined, BuildOutlined, FileTextOutlined, InboxOutlined,
  SearchOutlined, TeamOutlined, TruckOutlined,
} from '@ant-design/icons';
import { Empty, Input } from 'antd';
import Link from 'next/link';
import { useState } from 'react';
import { groupIcons } from './components/group-icons';
import { moduleGroups, type ModuleGroup } from './components/module-directory';
import './workbench.css';

const shortcuts = [
  { href: '/workplace', title: '员工工作台', description: '查看任务、填日报', icon: TeamOutlined, accent: 'work' },
  { href: '/business', title: '销售订单', description: '跟进订单和合同', icon: FileTextOutlined, accent: 'sales' },
  { href: '/production', title: '工序生产', description: '查看工单和进度', icon: BuildOutlined, accent: 'production' },
  { href: '/stock', title: '库存单据', description: '办理收发与调拨', icon: InboxOutlined, accent: 'stock' },
] as const;

type Filter = 'all' | ModuleGroup['key'];

export default function Home() {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const searchWords = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  const visibleGroups = moduleGroups
    .filter(group => filter === 'all' || group.key === filter)
    .map(group => ({
      ...group,
      modules: [...group.modules].filter(module => {
        const searchable = `${group.label} ${module.title} ${module.description}`.toLocaleLowerCase();
        return searchWords.every(word => searchable.includes(word));
      }),
    }))
    .filter(group => group.modules.length > 0);

  return <main className="fo-workbench">
    <section className="fo-welcome" aria-labelledby="workbench-title">
      <div className="fo-welcome-content">
        <h1 id="workbench-title">制造协同工作台</h1>
        <p>集中处理订单、生产、库存与日常协作。</p>
        <a className="fo-welcome-action" href="#business-modules">浏览业务模块 <ArrowRightOutlined aria-hidden /></a>
      </div>
      <div className="fo-workflow" aria-hidden="true">
        <span><FileTextOutlined /><small>订单</small></span>
        <i />
        <span className="fo-workflow-current"><BuildOutlined /><small>生产</small></span>
        <i />
        <span><TruckOutlined /><small>交付</small></span>
      </div>
    </section>

    <section className="fo-shortcuts" aria-labelledby="shortcuts-title">
      <h2 id="shortcuts-title">常用入口</h2>
      <div className="fo-shortcut-grid">
        {shortcuts.map(({ href, title, description, icon: Icon, accent }) => <Link key={href} href={href} className="fo-shortcut" data-accent={accent}>
          <span className="fo-module-icon"><Icon aria-hidden /></span>
          <span className="fo-shortcut-text"><strong>{title}</strong><span>{description}</span></span>
          <ArrowRightOutlined className="fo-link-arrow" aria-hidden />
        </Link>)}
      </div>
    </section>

    <section className="fo-directory" id="business-modules" aria-labelledby="module-title">
      <div className="fo-directory-heading">
        <h2 id="module-title">业务模块</h2>
        <Input aria-label="搜索业务模块" value={query} onChange={event => setQuery(event.target.value)} allowClear
          placeholder="搜索模块，例如：库存、报工" prefix={<SearchOutlined aria-hidden />} />
      </div>
      <div className="fo-filters" role="group" aria-label="业务分类">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>全部</button>
        {moduleGroups.map(group => <button type="button" key={group.key} aria-pressed={filter === group.key}
          onClick={() => setFilter(group.key)}>{group.label}</button>)}
      </div>
      {visibleGroups.length ? <div className="fo-module-grid">
        {visibleGroups.map(group => {
          const Icon = groupIcons[group.key];
          return <section className="fo-module-panel" key={group.key} data-accent={group.key} aria-labelledby={`directory-${group.key}`}>
            <div className="fo-module-panel-heading"><span className="fo-module-icon"><Icon aria-hidden /></span>
              <h3 id={`directory-${group.key}`}>{group.label}</h3>
            </div>
            <ul>
              {group.modules.map(module => <li key={module.href}>
                <Link href={module.href} className="fo-module-link">
                  <span><strong>{module.title}</strong><span>{module.description}</span></span>
                  <ArrowRightOutlined className="fo-link-arrow" aria-hidden />
                </Link>
              </li>)}
            </ul>
          </section>;
        })}
      </div> : <div className="fo-directory-empty"><Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有找到符合条件的模块">
        <button type="button" onClick={() => { setQuery(''); setFilter('all'); }}>清除筛选</button>
      </Empty></div>}
    </section>
  </main>;
}
