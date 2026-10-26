'use client';
import { ConfigProvider, Card, Tag, Typography, Row, Col } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { PRODUCT_NAME } from '@factoryos/shared';
const domains = [
  ['订单与客户', '客户档案、销售订单及合同可用；分批交付流程待开发。', '部分可用'],
  ['生产与外协', '生产计划、独立工单和生产报工可用；工序与外协流程待开发。', '部分可用'],
  ['采购与库存', '供应商档案可用；采购业务、材料归属与批次库存待开发。', '部分可用'],
  ['质量与交付', '检验、放行、产品追溯与客户签收流程待开发。', '待开发'],
  ['员工协同', '任务、普通日报、生产报工、附件与主管审核已实现，审核后更新正式进度。', '已实现'],
  ['资金与成本', '统一收付款、订单与项目成本利润核算待开发。', '待开发']
];
export default function Home() {
  return <ConfigProvider locale={zhCN} theme={{ token: { colorPrimary: '#136b61', borderRadius: 12 } }}>
    <main>
      <header><strong>{PRODUCT_NAME}</strong><span>制造协同工作台</span></header>
      <section className="hero">
        <Tag color="cyan">组织、业务与员工协同工作台</Tag>
        <Typography.Title>让订单、生产与经营连接起来</Typography.Title>
        <Typography.Paragraph>为定制加工、来料加工、自研产品与工程业务建立统一的工作入口。</Typography.Paragraph>
        <p className="notice">从客户档案、订单计划到派工报工，按权限协同，审核后更新正式进度。</p>
        <a href="/organization">进入组织与权限工作台 →</a>
        <p><a href="/master">进入客户、供应商与产品档案 →</a></p>
        <p><a href="/plm">进入产品研发、设计图纸与BOM →</a></p>
        <p><a href="/business">进入销售订单、合同与生产计划 →</a></p>
        <p><a href="/workplace">进入员工工作台（手机优先） →</a></p>
      </section>
      <Row gutter={[20, 20]}>{domains.map(([title, description, status]) =>
        <Col xs={24} md={12} lg={8} key={title}><Card title={title} extra={<Tag color={status === '已实现' ? 'green' : status === '部分可用' ? 'blue' : undefined}>{status}</Tag>}><p>{description}</p></Card></Col>
      )}</Row>
      <footer>FactoryOS · 按单生产 MTO / 备货生产 MTS · 中文响应式工作台</footer>
    </main>
  </ConfigProvider>;
}
