# R2-C 销售交付闭环验收

日期：2026-10-28。设计见[R2交付设计](R2-DELIVERY-DESIGN.md)。本轮在现有仓库增量实施，原开发/演示库不迁移、不导入数据，不部署公网、不推送远端。

## 已交付

1. Delivery/DeliveryLine引用原销售订单行、Customer、ProductVersion和批准合同版本，支持同订单多明细、多批次分批交付；项目节点复用EngineeringProject并新增ProjectMilestone关联。
2. 拣货提交创建专用StockReservation，审核与制单/提交分离；真实出库通过原InventoryService.postInside在同事务扣量、耗用占用、写审计/Outbox及交付事件。通用库存不能单独处理交付来源或挪用交付预留。
3. LogisticsEvent追加承运方、运单号、节点及日期；出库与发货分开。Acceptance/Line独立记录分批签收、验收、未签收拒签及签收后拒收，数量分别校验，历史不覆盖。
4. SalesReturn/Line引用原发货行、原批次和权属，独立审批后退入PENDING；重复请求不重复入库，退货不自动恢复销售发货额度。
5. ReceivableSource保存验收及退货待匹配候选，不生成正式应收、会计凭证、收款或收入。价格为原销售Decimal快照；含税口径未知时明确标识，不猜税率。
6. /delivery提供中文交付台账、草稿编辑、拣货/审批/出库、物流、客户签收验收、退货、订单交付进度、工程节点及私有附件。首页、原业务入口及关联库存单提供导航；历史订单交付进度可查询。
7. 统一IAM、部门/对象范围、启停/撤权复查、Origin/CSRF、revision、幂等键、职责分离及审计。选择器不返回销售金额；PDF/PNG/JPEG复用5MB和结构校验，私有授权下载。
8. 交付退回修改释放占用；已提交内容以完整不可变事件快照保存，重建草稿行不会丢失原提交数量、批次、预留、合同及订单版本。

## 数据保护与迁移证据

- 新迁移202610280008_sales_delivery、202610280009_delivery_guards、202610280010_delivery_reservation_guard为增量结构与约束；此前18个迁移未编辑。
- 先核验R0加密备份密文/明文摘要、六个原迁移及33张旧表，再在全新回环随机端口PostgreSQL 18.4集群独立恢复。不会读取调用者DATABASE_URL来决定写入目标。
- 另建立18迁移、78表的R2-B虚构基线，含7件已过账库存、旧客户来料收货草稿、批准规范及旧附件；备份 → 不同临时库恢复 → 增量升级 → 旧记录/附件逐行比对。旧到货、订单完成和报工不会被自动转成库存。
- 新Attachment两条可空归属FK不修改旧归属，仍保持且仅一个所有者；旧记录对比仅剔除本轮新增可空列，其他内容须一致。
- 原R1核心直接构造DELIVERY流水的内部测试改为验证新受控交付门禁；合法客户料领用仍保留，新增客户来料发给原客户的真实专用交付正向测试。没有删除数量/权属约束来使测试通过，也未改变既有已过账历史。

## 实际命令与结果

| 命令 | 结果与日志 |
| --- | --- |
| pnpm db:generate / pnpm db:validate | 通过；work/r2c-generate.log、r2c-schema.log |
| pnpm lint / pnpm typecheck | 通过；work/r2c-lint.log、r2c-typecheck.log |
| pnpm build（专用3313代理配置） | 通过，包含/delivery；work/r2c-build.log |
| pnpm test:delivery | 通过；R1-A 14、R1-B 15、R1-C 13、采购13、来料18、交付17，共90；work/r2c-final.log |
| pnpm test:security、test:master、test:workflow、test:recovery、test:plm、test:r0 | 16 / 16 / 23 / 12 / 14 / 7，共88通过；work/r2c-对应套件.log |
| pnpm test | shared 2、API health 1通过；API 12个数据库条件测试及Web条件HTTP跳过，不作为数据库验收 |
| pnpm test:delivery-http | 五个页面HTTP 200、正确登录入口、同源数据库就绪及交付接口未登录401通过；work/r2c-http.log |
| WEB_TEST_URL指定3311后 pnpm --filter @factoryos/web test | 真实首页HTTP测试1通过，无跳过；work/r2c-web-http.log |

真实PostgreSQL合计178个结果（含12个父测试、166个子测试），无失败/跳过；重复定向/预览不再次累计。完整结果为work/inventory-test-1793191131508/result.json，21个迁移checksum、空库安装、旧库升级、附件及恢复验证均PASS。对应r1e-upgrade-result.json记录78表基线备份与独立恢复、旧7件已过账库存及历史Outbox未伪造。

交付真实PostgreSQL场景：未登录/CSRF/越权；分批分配/超发；拣货占用/独立审核/重复出库；物流及日期；分批签收/验收/拒收；退货待检/不恢复额度；文件上传下载及凭据关联；冻结和跨客户隔离；退回修改/提交快照；事件故障回滚；并发分配；合法客户料交付；余额由流水重建；禁用及即时撤权。

开发过程中修正了虚构合同/客户夹具对旧字段的错误假设，保留旧CHECK和权限；新增类型化交付门禁后同步修正核心测试的内部调用协议，并增加实际正向流程证明。失败的中间日志保留在work，不算通过证据。

## 人工验收和未完成范围

启动命令及角色顺序见README。本机预览地址 http://127.0.0.1:3311/delivery，账号只写在本次work私有凭据文件，首次登录须改密。人工核对“仓库拣货→主管审核→出库→发货→签收/验收→拒收退货待检→流水/余额及订单进度”；同一请求重试不增加出库，未放行或异客户批次拒绝。

本轮已实际执行pnpm preview:delivery，重新验证备份恢复及交付17项后启动独立库与服务；日志work/r2c-preview.log。当前虚构账号文件work/inventory-test-1793191463712/preview-credentials.json，未在文档中抄录密码，且.env与凭据均被Git忽略。原3000页面及原数据库未切换为该隔离预览，之前预览的密码不自动适用于本次库。

未完成：真实手机/平板与WSL2/Docker验收、物流接口/客户门户、电子签名真伪验证、正式应收/收入/红字确认、退货复验/让步、批准后更正、未发货出库撤回、退货草稿编辑、跨订单拼箱和跨部门仓库履约。当前不能作为正式上线验收；不得通过伪造物流或修改已过账事实处理这些例外。
