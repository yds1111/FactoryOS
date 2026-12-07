# R3-A 工艺路线与工序生产验收

日期：2026-10-29。沿用FactoryOS现有架构；设计与限制见[R3生产设计](R3-PRODUCTION-DESIGN.md)。本轮不开发外协，也不宣布整个R3完成。

后续复核：在当前32迁移基线上已重新检查同一功能，见[R3-A当前代码复核](R3-A-RECHECK.md)。以下为首次交付时的历史结果和预览路径，不能当作当前服务状态或密码来源。

## 实现与证据

新增RoutingVersion、RoutingStep、ProductionExecution、WorkOrderOperation、ProductionMaterial/Line、ProductionReceipt、ProductionInspection及生产幂等/事件模型。复用WORK_ORDER、BOM、ProductVersion、WorkReport/ReportSubmission、原IAM、附件访问规则及R1库存过账。

- 路线编制/批准分离，版本不可覆盖。工单下达固定有效批准BOM及路线FK、步骤/物料/数量/单位快照；多路线不自动取最新，已有执行不重复绑定。
- 原工单入口在有唯一有效路线时固定执行，无路线时保持旧工单级协议；旧已下达记录不补造路线。工序工单禁止旧派工、旧报工提交/审批重复累计。
- 工序支持派工、顺序开工、暂停/恢复、完工；员工只操作获派工序。FIRST_PASS与REWORK明确区分首过投入及返工池。审核前不改正式产量，退回修改与再次提交保留快照。
- 工单良品仅末道值，报废为各道损失合计；审核工时从不重叠WorkReport计算，不将普通日报/工序重复计时，不自动计薪。
- 领退料独立审批和库存流水；退料引用原领料行并进入待检，不直接覆盖余额。报工审核不自动扣材料或成品入库。
- 完工入库取全部工序结束后的末道良品一次进入PENDING；完工检验、独立复核与质量放行分开保存，放行只转质量桶，不增加总量。
- 客户来料成品权属匹配原MTO客户；专用生产库存单禁止通用状态操作和冲销绕过。数据库约束保护版本、数量、质量、来源、审批与事务。
- 中文/响应式/手机报工界面/production、工单用料及进度、路线详情、草稿/退回修改、报工审核、完工检验及错误提示已接入；首页、业务、员工工作台及库存关联单提供导航。

## 环境、备份和迁移

只使用脚本拥有的新建回环PostgreSQL 18.4随机端口_test集群，原.env及.env.demo数据库未接入或迁移。

R0加密离线备份核对密文/明文SHA256、六迁移checksum及33旧表逐行摘要；附件核对字节、大小与SHA256。另建立21迁移、89表的R2-C基线，含旧收货/规范/交付草稿与来源销售行、旧附件和7件已过账库存：备份→不同临时库恢复→增量升级→逐行核对。原工单、旧报工、BOM、交付、文件及Outbox保持历史，不伪造期初/耗料/产出。

新增迁移202610280011_production_routing、202610280012_production_guards、202610290001_production_safety、202610290002_production_exact_links、202610290003_production_report_origin、202610290004_production_business_dates。新WorkReport三字段为可空，旧记录维持NULL；旧规则扩展保留原分支。旧21个已应用迁移未编辑，未执行reset、db push、清库、删表或公开数据库。最初SQL草稿在新建隔离库语法校验失败后修正，成功应用后的迁移未覆盖。另发现数据库主机时区使当天路线批准被误判，通过新增迁移按Asia/Shanghai日界和原UTC存储口径修复，不重写历史；修复后的完整流程已重跑。中间失败日志保留在work，不计为通过。

## 本轮执行

| 命令 | 结果 / 日志 |
| --- | --- |
| pnpm db:generate / pnpm db:validate | 通过；work/r3-generate.log、r3-schema.log |
| pnpm lint / pnpm typecheck | 通过；work/r3-lint.log、r3-typecheck.log |
| pnpm build（专用3313代理配置） | 通过，包含/production；work/r3-build.log |
| pnpm test:production | 通过：库存14+15+13、采购13、来料18、交付17、生产13，共103；work/r3-accepted-full.log |
| pnpm test:production-focused | 13个结果通过；work/r3-final-focused.log，包含自动固定唯一版本及多版本拒绝、普通日报与工序时间互斥 |
| pnpm test:security、test:master、test:workflow、test:recovery、test:plm、test:r0 | 16 / 16 / 23 / 12 / 14 / 7通过，共88；work/r3-对应套件.log |
| pnpm test | shared 2及API health 1通过；API 13个数据库条件测试及Web条件HTTP跳过，不算数据库验收 |
| pnpm test:production-http | 首页、生产、原业务、员工工作台、库存及登录入口HTTP 200；生产正确登录链接、数据库就绪、同源代理及四个生产接口未登录401通过；work/r3-http.log |
| WEB_TEST_URL指定3311后 pnpm --filter @factoryos/web test | 1个真实首页HTTP通过，无跳过；work/r3-web-http.log |

合计191个真实PostgreSQL结果（含13个父测试、178个子测试），无失败/跳过；定向与预览重复运行不累加。完整结果指针work/r3-full-result-path.txt，27个迁移checksum、空库、旧库升级、附件和备份恢复均PASS。

生产真实PostgreSQL覆盖：未登录/CSRF/越权；路线独立审核与固定快照；派工/顺序/暂停；首道审核不生成成品；10件三道仍末道10件；返工8良2不良→返工2良不增加投入；领10退2及禁止超退；一次10件待检成品与重复入库拒绝；独立质检放行守恒；新版本不覆盖旧工单；报废不算良品；并发审核；退回修改/重新提交；注入生产事件失败时报工、工序计量、工单进度及幂等结果整体回滚；旧普通日报与工序时间互斥；禁用/撤权与库存流水重建。

## 人工验收与边界

人工流程及启动命令见README。当前Windows原生验证不代替WSL2/Docker/真实手机与正式环境验证；预览为独立虚构数据，原3000页面不自动切换。

本轮已执行pnpm preview:production，先验证恢复/升级及13项生产测试，再实际启动 http://127.0.0.1:3311/production。日志work/r3-preview.log；账号文件work/inventory-test-1793194361425/preview-credentials.json（仅虚构、私有、Git忽略，首次登录须改密）。此处不抄录密码；与上一轮交付预览不是同一数据库。完整认证浏览器表单和真实手机交互尚未实测，API完整业务链及页面HTTP已实测。

本阶段串行整批转序；工作中心仅版本化说明；每执行单一份完整末道入库。未实现外协、并行工序、部分完工入库、计件工资/成本、设备主数据、运行中换人、批准后更正/取消、成品复验和完整检验规范。报废保存生产损失，不自动二次扣库存；旧模式切换截止日需业务确认，不能将兼容入口误称全部工单强制工序化。
