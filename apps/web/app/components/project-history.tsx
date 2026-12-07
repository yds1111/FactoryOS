'use client';

import { Alert, Drawer, Space, Table } from 'antd';
import { useEffect, useState } from 'react';
import { api } from '../../lib/api';
import { LocationNavigation } from './location-navigation';

type Entry = {
  id: string;
  action: string;
  actorName: string | null;
  createdAt: string;
  revision: number | null;
  progress: number | null;
  note: string | null;
};

const titles: Record<string, string> = {
  'plm.project.saved': '保存研发项目',
  'plm.project.completed': '完成研发项目',
  'plm.project.cancelled': '取消研发项目',
  'plm.project.deleted': '删除研发项目',
  'plm.task.saved': '更新研发任务',
  'purchase.project.created': '登记工程项目',
  'purchase.project.completed': '完成工程项目',
  'purchase.project.deleted': '删除工程项目',
};

function HistoryTable({ endpoint }: { endpoint: string }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ items: Entry[]; total: number }>({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    api(endpoint + '?page=' + page)
      .then(data => { if (alive) { setResult(data); setError(''); } })
      .catch((e: Error) => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [endpoint, page]);

  return <>
    {error && <Alert type="error" showIcon message={error} />}
    <Table<Entry> rowKey="id" dataSource={result.items} loading={loading} scroll={{ x: 640 }}
      locale={{ emptyText: '暂无操作记录' }}
      pagination={{ current: page, total: result.total, pageSize: 15, showSizeChanger: false,
        onChange: next => { setLoading(true); setPage(next); } }}
      columns={[
        { title: '时间', dataIndex: 'createdAt', render: value => new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) },
        { title: '操作', dataIndex: 'action', render: value => titles[value] ?? value },
        { title: '操作人', dataIndex: 'actorName', render: value => value ?? '—' },
        { title: '内容', render: (_, entry) => <Space wrap>
          {entry.revision !== null && <span>修订 {entry.revision}</span>}
          {entry.progress !== null && <span>任务进度 {entry.progress}%</span>}
          {entry.note && <span>{entry.note}</span>}
          {entry.revision === null && entry.progress === null && !entry.note && '—'}
        </Space> },
      ]} />
  </>;
}

export function ProjectHistoryDrawer({ project, base, onClose }: {
  project: { id: string; name: string; code: string } | null;
  base: '/plm/projects' | '/procurement/projects';
  onClose: () => void;
}) {
  return <Drawer open={!!project} onClose={onClose} width="min(100vw,760px)" destroyOnHidden
    title={project ? '项目历史记录 · ' + project.name : '项目历史记录'}>
    <LocationNavigation />
    {project && <><p>项目编号 {project.code}</p>
      <HistoryTable key={project.id} endpoint={base + '/' + project.id + '/history'} />
    </>}
  </Drawer>;
}
