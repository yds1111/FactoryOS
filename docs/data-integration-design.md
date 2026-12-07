# FactoryOS 数据集成与增量迁移设计

日期：2026-10-26。以下新实体、事件和接口均是设计建议，本次不更改Schema、不执行迁移。既有结构证据见[差距分析](erp-gap-analysis.md)。

已确认中国大陆、CNY、Asia/Shanghai。公司配置、单位与日期兼容规则以[本地化设计](CN-LOCALIZATION.md)为准；库存约束见[R1规格](R1-INVENTORY-SPEC.md)，部署边界见[异地访问架构](REMOTE-ACCESS-ARCHITECTURE.md)。旧文档中的地区/币种待确认项由本次决策替代，历史业务记录不重写。

后续实施（2026-10-28）：[库存单据验收](R1-B-VALIDATION.md)记录已落地的不可变数量流水、占用事件、同事务审计与Outbox及反向单约束；尚未启动会计消费或把旧报工转库存。本文其余内容仍区分目标设计和现阶段实现。

## 1. 数据所有权与真实来源

R1-C实施补充（2026-10-28）：[R1整体验收](R1-VALIDATION.md)。InventoryCount/Line/Submission保存范围、时点及实盘快照；批准生成独立COUNT_ADJUST单，原子追加StockMovement、更新投影、写审计/Outbox并完成任务。差异不回写旧流水或直接设置余额。冻结范围的收发/占用变动被数据库拦截；任务发起人及实盘录入人不能审核。

库存基础站内通知采用同库同事务InventoryNotice写入，收件人+稳定事件键去重；读取和已读操作复查当前对象范围。它不依赖外部消息成功，不消费成会计凭证。未来Outbox通知消费者必须沿用同一去重键，不能把源事务通知再次发送为新事实。当前待办从真实SUBMITTED单据及当前授权动态查询，没有另建IAM或通用流程引擎。

库存核验从不可变数量流水及预留事实重算投影并比较，只读返回差异；发现差异应停止相关操作、保留证据并受控修复，不能清空余额或通过盘点掩盖账实异常。安全库存按库位/产品版本/所有者定义基本数量，不聚合不同单位或客户权属。

| 领域 | 唯一数据来源 | 可复用的当前模型 | 禁止做法 |
| --- | --- | --- | --- |
| 身份组织 | IAM身份，HR任职有效期（新增） | User/Employee/Department/Role/Permission | 另建员工账号，修改当前部门后重写历史单据归属 |
| 客商物料 | master档案及不可变产品版本 | Customer/Supplier/Product/ProductVersion | 按名称关联、复制采购SKU或覆盖历史规格 |
| 商务与工单 | business单据、来源明细 | BusinessDocument/DocumentLine/ContractVersion | 用销售主键当工单主键，继续往通用单据塞入全部HR/财务字段 |
| 研发 | PLM批准版本 | RdProject/BomRevision/BomLine/BomSubstitute | 自动选“最新版本”替换旧工单 |
| 员工工作 | 已批准工作记录及提交快照 | WorkReport/ReportSubmission/EmployeeTask | 同时汇总报工明细和工单累计缓存，重复计算 |
| 库存 | 已过账不可变数量流水（新增） | 产品版本、工单、客商ID | 把Product增加quantity字段当库存账 |
| 薪资 | 已批准工资批次和计算快照（新增） | Employee、经确认的考勤/计件来源 | 按日报工时直接发工资、财务再次计算HR工资 |
| 正式会计 | 已过账凭证分录（新增） | 来源业务单据ID | 以订单金额、收付款列表或AuditLog冒充总账 |
| 经营分析 | 成本来源与分摊账（新增） | 上述事实的可追溯引用 | 将经营预计利润当正式财务报表利润 |

同一PostgreSQL内，领域服务是写入口；跨域服务通过明确命令/查询接口协作，不到处直接更新对方表。packages/shared只放共享契约、枚举及无状态计算，不成为所有领域规则的大杂烩。当前不引入多数据库分布式事务。

## 2. 目标核心关系

```mermaid
flowchart LR
  SO[销售订单明细] --> WO[生产工单]
  SP[自主备货计划] --> WO
  PV[产品版本与批准BOM] --> WO
  WO --> OP[固定路线与工序]
  OP --> WR[审核报工]
  WO --> MI[领料及退料]
  PO[采购订单] --> RC[收货与检验]
  RC --> ST[库存流水]
  MI --> ST
  WR --> QC[完工检验与放行]
  QC --> ST
  ST --> DL[交付与验收]
  DL --> AR[应收]
  RC --> AP[应付匹配]
  AR --> CASH[公司收付款及核销]
  AP --> CASH
  PAY[批准工资批次] --> CASH
  AP --> JV[会计事件与凭证]
  AR --> JV
  CASH --> JV
  ST --> VAL[存货计价]
  VAL --> JV
  PAY --> JV
  JV --> GL[正式总账与报表]
  VAL --> COST[经营成本利润台账]
  WR --> COST
  PRJ[工程项目与WBS] --> COST
  GL --> BR[经营与财务差异桥接]
  COST --> BR
```

箭头表示有依据的关联，不表示“上一步批准就无条件自动触发后一步”。例如收货是否确认应付、交付何时确认收入，需要按经确认的会计政策和验收条件执行。

## 3. 建议新增实体与引用方式

### 3.1 公共基础

- `Company/AccountingBook`：初期单主体、单本位币；法律主体和部门独立。未来多主体需独立设计隔离和公司间交易，不能只补companyId就宣称支持。
- `Unit/UnitConversion`：标准单位与版本化换算；历史ProductVersion.unit原文保留，新增映射，不批量改写旧版本。数量按基本单位记账，单据同时保留交易单位、换算快照、舍入规则。
- `DocumentReference`查询视图/索引：用于跨单据追踪。核心来源优先使用具体外键/关联表；`sourceType+sourceId`只可作检索封装，必须服务端校验来源存在、类型、归属和权限，不能假装有数据库外键保护。
- `IdempotencyRecord/OutboxEvent`：新增请求去重、事件发布记录；不是AuditLog的替代或复用字段。
- `ApprovalDefinitionVersion/ApprovalInstance/ApprovalAction`：流程配置快照、节点、操作者及决定；业务对象保存实例引用。旧审批保留原状态与审计，不伪造历史实例。

### 3.2 库存、采购、质量、交付

- `Warehouse/Location/Lot`：仓库、库位和批次；库存维度至少包括产品版本、批次、地点、所有者、质量状态。公司与客户所有权用受约束的字段/关系表示，不允许任意字符串冒充所有者。
- `InventoryDocument/InventoryLine/StockMovement`：收货、领退料、调拨、盘点调整、发退货等单据与不可变过账流水。一次调拨产生配对出入，不改变总权属数量；库存状态转换需留痕。
- `StockBalance/StockReservation`：余额缓存和占用；余额由流水重建。建议默认禁止负库存，容差与授权例外须单独确认；不能靠前端按钮判断可用量。
- `PurchaseRequest/RequestLine/PurchaseOrder/PurchaseOrderLine`：来源关联支持多对多合并拆分，分配数量有上限；采购行固定价格、税务和产品版本快照。
- `Receipt/ReceiptLine/Inspection/InspectionResult/QualityDisposition`：到货、检验和放行。未检、合格、不合格、隔离是库存可用状态，不通过修改物料档案表达。
- `Delivery/DeliveryLine/Acceptance/SalesReturn`：来源销售行、批次及签收/验收；可分批交付和退回。出库不一定等于收入确认。
- `OutsourceOrder/OutsourceIssue/OutsourceReceipt`：关联供应商、工单、投入料批次和委外地点；客户直交也要有交付、质检、签收和结算来源。

客户来料场景：数量纳入保管账，owner=客户，地点可以是本厂或外协厂；不混入公司自有材料价值。客户料损耗、余料退回、责任赔偿各有单据；加工服务应收及本厂耗材成本独立归集。

### 3.3 生产、工程与HR

- `RoutingVersion/RoutingStep/WorkOrderOperation`：批准路线冻结；工单下达时固定路线及工序快照。现有WorkReport增加可选operationId或专用扩展关系，旧报工仍保留工单级口径。
- 工序过站与最终完工分开；明确最终完工工序或受控完工单。工序A完成10件、工序B完成10件，工单只能形成10件成品，不得变20件。返工记录必须引用原缺陷与返工单，不再次作为首次完工量。
- `MpsVersion/MrpRun/MrpDemand/Pegging/PlannedOrder`：需求、固定BOM/路线、库存/在途快照及参数版本。重跑生成新结果版本，不修改已下达工单；计划订单转采购/生产必须审核和防重复。
- `Project/Wbs/BudgetVersion/Milestone`：工程项目及预算；与RdProject可有显式关系但不合并。订单、采购、工时、库存耗用、费用可引用项目/WBS和成本对象。
- `EmploymentAssignment/EmploymentEvent/EmployeePrivateProfile/LaborContract`：有效期人员历史及私密资料；普通Employee只保留协作必需字段。调动后单据历史部门快照不动，未完事项通过移交流程处理。
- `Shift/Schedule/AttendancePunch/AttendanceResult/LeaveRequest/OvertimeRequest`：考勤原始事件不可覆盖，异常更正留痕；考勤结果不和WorkReport简单相加。
- `PayrollPeriod/PayrollRuleVersion/PayrollRun/PayrollLine/PayrollSource`：计算输入快照、规则与批准结果；计件来源为合格或其他经确认口径的已批准报工，防同一来源重复计发。工资支付由财务引用该批次。

### 3.4 正式财务与经营成本

- `Account/AccountingPeriod/Journal/JournalLine`：科目、期间、凭证与分录。借方/贷方金额均为Decimal；单行方向、总借贷相等、科目有效、期间开放由服务端及适用数据库约束校验。审核后过账，只允许冲销/调整，禁止删除已过账凭证。
- `Receivable/Payable/OpenItem/SettlementAllocation`：应收应付及核销；保留原始确认单据、币种、金额、到期日、未核销余额。付款可分摊多张应付，多笔收款可核销一张应收；并发不得超额核销。
- `TreasuryAccount/Payment/ReceiptPaymentLine/BankStatement/BankStatementLine/Reconciliation`：统一账户、收付款、对账导入及匹配。银行流水只代表银行事实；未经核实不直接生成业务付款，匹配去重需导入文件指纹及业务键。
- `ValuationLayer/InventoryValueEntry/ValuationRun`：库存价值独立于数量流水。暂估与后续价差形成调整，不改写历史数量；FIFO或移动平均在确认后版本化生效，不任意混用。
- `FixedAsset/DepreciationPolicyVersion/DepreciationRun`：资产卡片、规则快照、期间折旧、处置；每资产每期防重复计提。
- `AccountingEvent/PostingRuleVersion/SourceVoucherLink`：批准业务事实产生会计候选事件，经映射生成凭证草稿；正式过账要通过会计校验。唯一键使用稳定的businessFactId、effectType与账套，不将消息格式版本、规则版本或重试请求ID作为新的记账事实。规则升级不能重记原业务；冲销有独立事实ID并引用原事件及原凭证。
- `CostObject/CostEntry/CostAllocation/CostRun`：订单、工单、产品、工程/研发项目成本对象；材料、人工、制造费用、外协、项目费用按来源登记。成本分摊守恒，差额和舍入尾差明确，避免跨维度重复计入公司成本。

## 4. 总账与经营台账分离规则

| 维度 | 正式会计总账 | 经营分析台账 |
| --- | --- | --- |
| 来源 | 已过账且借贷平衡的凭证 | 实际耗用、批准工时、费用及明确标注的估计 |
| 时间 | 会计期间与过账日期 | 发生日期、订单生命周期或项目阶段 |
| 金额 | 本位币及原币、科目与辅助核算 | 成本对象、分配方法、估计/实际标识 |
| 更正 | 锁期规则下冲销/调整 | 新分析版本和调整条目，保留旧结果 |
| 报表 | 试算、总账/明细账、三大报表 | 毛利、预计利润、订单贡献、项目预算差异 |
| 对账 | 科目余额和来源子账一致 | 与总账通过差异桥接解释时点、在制、估计、资本化及分摊差异 |

例：批准工时可以按计划费率产生“预计人工成本”；实际工资批准后分配实际人工成本，以调整替换估计口径，不能把两者都累加。采购付款不是立即发生材料耗用成本；客户预收不是自动形成收入；客户来料的材料价值不计入本厂自有存货。具体确认政策由财务负责人签定，不在本次硬编码。

正式凭证行和分析条目分别保存ID。经营看板可引用科目汇总，但不得回写总账。公司级成本合计按唯一CostEntry求和，订单/产品/项目视图是同一事实的切片，不将三个报表合计再次相加。

## 5. 事务、幂等与事件可靠性

### 同库同步事务

库存单据过账必须在一次事务中：复查身份/范围→锁定业务单据与对应库存维度→检查revision、数量、质量、权属、期间→写流水→更新余额/占用→写审计与Outbox。唯一业务键保证重试不重复扣料。并发冲突返回可重试错误，前端不能静默覆盖。

继续保留现有安全锁语义，先测量再拆分。未来可按库存维度和单据粒度加锁，但必须固定锁顺序，并在提交前复核授权状态；不能以性能优化为由移除禁用账号、撤权或并发分配保护。

### 异步派生

事件与源业务事务一起写Outbox；提交后worker处理通知、会计候选事件、分析投影。事件至少包含eventId、聚合ID、事件类型/版本、sourceRevision、occurredAt、businessDate、关联追踪ID；不放密码、工资明细或完整文件。

按至少一次投递设计：消费端Inbox/唯一键防重；同聚合按序或检查版本；失败退避、可观测错误队列、人工重试，重放不得重复过账。不得在数据库事务中调用银行/邮件/外协HTTP并期待回滚外部系统。重要数量/资金不变量不能依赖“稍后一定成功”的通知处理。

### 审批与历史

审批实例引用提交时的对象revision与内容快照。修改后重新提交生成新轮次，旧决定不挪到新内容。审批通过只调用该域合法状态迁移；费用审批不能直接标为已付款。已批准报工更正要反向调整进度并处理已发生的入库/工资/成本依赖，不能简单把status改回草稿。

## 6. 数据类型、编号、日期和状态

- 复用既有UUID主键和业务编号；新单据编号由服务端生成并数据库唯一约束，保留号码规则版本。跨公司编号范围待多主体阶段明确。
- 金额API为十进制字符串，数据库Decimal。沿用现有销售行逐行舍入规则，税额、汇率、成本分摊另定义精度和舍入顺序；不要用JavaScript Number做正式账计算。
- 新业务日期使用DATE并按Asia/Shanghai解释；技术时刻存UTC。既有TIMESTAMP(3)不带时区，必须先验证应用写入约定，不能批量加8小时或直接转换类型。保留现有PLM/日报历史日期及版本引用，不随浏览器时区重算。工资/会计期间明确封账日及跨日班处理。
- 不把一个DocumentStatus扩展为所有领域通用状态。库存过账、质量放行、审批结果、支付执行、会计过账分列并有合法组合约束。
- 增加来源行FK、revision、幂等键、创建/批准/过账责任人及时间。常用列表建立“范围+状态+日期”的索引；跨域详情逐一验证读取权限。

## 7. 增量迁移策略和风险清单

### 每个迁移包的流程

1. 只读盘点目标环境、迁移记录、行数、约束、触发器、大小与连接身份；确认不是演示库误作正式库。
2. 备份数据库及附件、配置引用，实际在独立库恢复；确定停机窗口、失败恢复责任和检查清单。
3. **扩展**：先新增表/可空字段/兼容索引；新逻辑通过明确开关渐进启用，不修改六个已应用迁移文件。
4. **映射与回填**：小批次、可重入、有来源证据；记录无法映射的行。未知BOM、历史工资或成本保持未知，不填伪造默认值。
5. **校验**：FK孤儿、唯一性、重复单据、数量/金额守恒、权限回归、旧页面兼容、迁移前后统计与恢复验证。
6. **切换**：新业务启用新模型；期初按盘点/财务批准导入并标来源。只读对比后再收紧NOT NULL、CHECK等约束。
7. **回退**：优先关新入口、保留数据并前向修复；代码回退必须兼容新增结构。不以DROP表、删卷或reset作为常规回滚。恢复备份会丢失备份后写入，必须停写、确认差异并制定补录/重放方案。

| 风险 | 迁移措施 |
| --- | --- |
| 1张旧工单无BOM，历史来源不可靠 | 新字段继续允许遗留空；清晰标legacy/unknown；新单据由服务端强制完整引用 |
| 单主体/部门混淆 | 新Company映射先确认真实主体，旧单据保留部门；不得按部门批量建账套 |
| Employee增加敏感字段泄露 | 用侧表与显式select；先授权策略再Schema接入，检查列表、导出、缓存、审计 |
| 历史单位为自由文字 | 建人工核对映射；未映射物料禁止新库存过账，不能自动把“箱”视为“件” |
| SQL触发器不在Prisma模型中 | 新迁移必须包含并测试相关函数/约束；生成diff不能丢弃不可变保护 |
| 附件归属CHECK被扩展 | 每次仍保证且仅一个合法所有者；先扩展兼容再用新所有者，不禁用约束导入 |
| 大表加约束/索引锁表 | 先估量、演练和分批验证；需并发建索引时单独非事务迁移方案，失败可重试 |
| 已过账流水或新财务期初不可信 | 在明确切换日盘点/对账并审批，不根据演示记录、旧订单完成状态推算余额 |
| PG18测试与PG17目标不同 | 确定正式版本并跑恢复及迁移兼容测试；禁止直接复用不同大版本数据目录 |
| 权限迁移默认给ADMIN全部 | 新敏感权限只登记目录，不自动批量赋予现有角色；记录审批与授权范围 |
| 双写期间金额/余额漂移 | 明确唯一写入口、幂等关联和一致性核对；不能无限期维护两套可编辑余额 |

本次仅设计，不执行上述流程中的迁移、回填、备份恢复或权限变更。

## 8. 多设备演进与敏感数据保护

目前保持Windows本机回环访问。后续以同一受控HTTPS站点供电脑和手机使用，API置于同源反向代理后，数据库继续仅本机/私网可信连接；不直接向手机暴露PostgreSQL端口。

部署前验证TLS、Secure HttpOnly Cookie、精确Origin/CSRF、可信代理IP、跨设备退出、并发审核、上传限制、防火墙和备份。不能将Origin放宽为任意值以解决手机登录问题。WSL2/Docker路径需要独立实测，不能引用Windows原生结果代替。

敏感HR/薪资字段最小化采集，独立访问/导出权限、遮罩、审批和审计；备份加密，密钥不进代码与同一备份包，轮换/恢复流程可验证。按业务需要设计字段加密，不能声称普通RBAC能防数据库管理员读取。工资明细、身份证明、银行卡不进入通用错误日志、Outbox、共享附件列表或浏览器持久存储。按大陆适用规则由业务责任人确认分类留存/删除政策。MFA、云部署、灾备和多设备验收仍是待实施能力。

## 9. 实物、质量、价值与资金的去重边界

R3-C：InspectionSpec仍为唯一质量规范版本身份，QualityStandardProfile扩展适用阶段与批准抽样参数；QualityRecord通过真实FK引用原Inspection、ProductionInspection、OutsourceReceipt、WorkOrderOperation或已过账返工处置。原生库存放行不得被统一复核、报工审批或工单完成代替。旧记录不伪造标准映射，新版本不覆盖已批准快照。

QualityDispositionAction引用原不合格量与实际批次余额，返工只REJECTED→PENDING，复验另建记录并全量分类；让步须单独权限、授权依据和私有附件；报废须合法库存来源，客户料另保留同意凭据。库存流水、审计、事件与幂等回执同事务。CAPA独立效果验证不增加首次产量、计件工时或库存。跨阶段检验批量和复验次数不能累计成新产出，缺陷次数不当作不良件数。

正反追溯沿采购实收、原料Lot、已过账领料、固定工单/工序、实际产出Lot、外协Issue/Receipt、Delivery/物流/Acceptance查询；没有独立半成品批次时展示真实工序和完工批次并标缺口，不造链路。详见[统一质量设计](R3-QUALITY-DESIGN.md)。

R3-B：OutsourceOrder复用WorkOrder、可选WorkOrderOperation、Supplier、ProductVersion及外协Location。OutsourceIssue在同事务中MOVE并转PENDING，Lot与StockOwner保持不变；OutsourceReceipt独立检验复核后才转换质量、按需MOVE回厂或保留外协直交。返工留在PENDING；报废/损耗以审核后的SCRAP流水减少，不能直接覆盖余额。

OutsourceDeliveryLink将已检验直交数量绑定现有DeliveryLine，复用原销售行授权、预留、唯一出库、LogisticsEvent与Acceptance；不能再虚构一笔回厂或出库。OutsourceReport仅更新外协进度，不与WorkReport相加为成品或员工工时。OutsourceFeeSource按原批准单价和检验良品生成应付候选，不是付款或正式凭证。详细数量、返工、分批舍入和同版本边界见[R3外协设计](R3-OUTSOURCE-DESIGN.md)。

R3-A：ProductionExecution固定WorkOrder、批准BomRevision/RoutingVersion和完整快照，WorkOrderOperation为实际工序身份；WorkReport.operationId及FIRST_PASS/REWORK明确计量来源，旧NULL记录保持旧协议。首过=工序良品+待返工+报废，返工不增加投入；工单最终良品只取末道，不能累加多道产量。

ProductionMaterialLine引用固定BOM和真实库存/原领料行；领退料单独审批过账。ProductionReceipt只取末道审核良品入待检一次，ProductionInspection批准后通过单独质量流水放行，报工审核不隐式领料/入库。客户材料投入与成品权属不得无依据改变。详见[R3生产设计](R3-PRODUCTION-DESIGN.md)。

R2-C交付接入：DeliveryLine引用DocumentLine与已放行StockBalance，拣货采用原StockReservation；Delivery专属库存单一次扣量，LogisticsEvent、Acceptance/Line分别保存发货与客户事实。SalesReturnLine引用原交付行并把原Lot/权属退入PENDING，不恢复原销售发货授权余额。工程节点使用现有EngineeringProject的ProjectMilestone，不另建项目身份。

ReceivableSource的ACCEPTANCE、RETURN_REVIEW仅为财务匹配候选；稳定业务事实ID防重，出库/签收/订单完成不会自动形成应收、收款或收入。旧销售价格的含税口径未知，保留未明确标识，由R5确认，不猜税率、不自动冲应收。见[R2交付设计](R2-DELIVERY-DESIGN.md)。

2026-10-28采购实现补充：PurchaseReceiptLine仍是累计到货事实；ReceiptLine以唯一FK认领它并形成实收批次。Receipt过账才增加PENDING库存，QualityDisposition仅将该批次数量转入RELEASED/REJECTED，PurchaseReturn引用原实收行和实际质量桶扣减。客户来料绑定Customer及StockOwner(CUSTOMER)，不生成采购应付来源。既有历史到货不自动回填库存。

已批准采购行不修改：ReceiptTolerance单独审批累计收货上限，退货不自动恢复到货额度。PayableSource的ACCEPTED和RETURN_REVIEW是待匹配来源，后者须区分验收前拒收与已验收退货，不能作为自动冲减应付或会计过账依据。采购原需求分配仍按批准数量保留，超收不扩大原需求。详细约束、复验限制及取消草稿边界见[R2收货设计](R2-RECEIVING-DESIGN.md)。

| 业务事实 | 唯一实物写入 | 后续关联及禁止重复 |
| --- | --- | --- |
| 采购或客户来料到货 | 实收批次进入待检库存一次 | 检验放行是质量桶间转移，不再次收货；客户料不计本厂材料资产 |
| 生产领料 | 工单领料单扣仓库库存 | 报工不能再次扣已领材料；启用倒冲时同一耗用来源只能选一种模式 |
| 完工入库 | 完工入库事实进入待检桶一次 | 工序产量、工单累计和检验放行不能各生成一次入库 |
| 发往外协 | 本厂→在途→外协地点，保持所有者 | 外协耗用另有领料事实；外协费用不自动改变材料数量或权属 |
| 外协直交客户 | 外协地点按交付单出库 | 不虚构回厂再交付；保留检验、承运及客户签收证据 |
| 付款、开票、银行匹配 | 不生成数量流水 | 收付款、核销和银行对账引用同一资金事实，不能各产生一次付款 |
| 价差及成本调整 | 不改历史数量流水 | 价值调整与经营分摊分开，订单/产品/项目只是同一成本事实的不同视图 |

每个部分收货/交付有独立且稳定的业务事实ID与来源行分配数量；同一源行并发累计不得超授权量。StockMovement是实物事实唯一来源，StockBalance只是事务维护的投影。投入批次→耗用流水→产出流水→产出批次建立显式追溯边，不用“最新BOM”猜测实际耗用。

库存关闭期间前需阻止该期间新过账并核对余额/流水/预留；会计关账前需确认应入账的来源事件全部完成或有经审批的例外处理，不能只看Outbox消息发送成功。对账标识涵盖来源数量、价值、凭证状态和差异原因，失败事件不得静默丢弃。上线前验证消息重复、乱序、崩溃重试、规则升级及冲销均不重复记账。
# R4a人事基础增量关联（2026-10-29）

EmploymentEvent关联既有Employee、原部门、目标Department/Position及制单/审核User；独立审核后按Asia/Shanghai业务日期生成EmploymentAssignment快照，并更新员工当前任职投影。原订单、日报、报工、工序、库存及财务历史部门不回填或替换；不从任职记录推算历史工时或工资。

离职在统一安全事务锁内禁用User、撤销Session/重置令牌、生成EmploymentHandover及脱敏审计。交接保留未完任务/工序/业务单据/CAPA真实FK和原业务部门；接收、提交证据、独立验证分别记录，源业务转派仍需原模块权限。再入职不自动恢复账号或敏感授权。

EmployeePrivateProfile与Employee一对一独立存储，证件家庭信息与银行信息采用分别select及分别读写/导出权限；不进入组织目录、会话或通知事件。LaborContract使用独立期限与续签关联，复用Attachment私有存储和内容验证；下载同时验证人事合同专用权限与员工对象范围。无工资计提、付款或会计凭证自动联动。详见[R4a人事设计](R4A-PERSONNEL-DESIGN.md)。
# R4b薪酬模拟关联（2026-10-30）

PayrollPeriod、PayrollRuleVersion、PayrollRun、PayrollLine、PayrollComponent、PayrollSource、PayrollApprovalHistory复用既有Employee/IAM/EmploymentAssignment。批次锁定期间和未确认规则版本，员工行保存期间任职部门快照；不改写人事、报工、工序、订单和库存。没有历史任职证据时明确标记未知，只允许模拟。

当前PayrollSource只允许SIM:模拟事实键，生产报工/质量记录FK预留但强制为空，不把任何正式合格事实占用为已计薪。普通日报、考勤、生产工时、工序产量的正式归集尚未确认，不自动混算。来源全局唯一、写入事务/安全锁、revision和幂等回执防止模拟重复计入；封存后通过关联原项目的新批次调整。

模拟复核/批准/封存不产生财务来源、银行付款、正式凭证或工资计提。未来正式PayrollFinancialSource须绑定已核验封存批次和批准版本，唯一键防重，Outbox仅含来源标识；正式总账、付款和银行核销独立，不能消费模拟批次。业务确认清单、敏感授权及暂未实现范围见[R4b设计](R4B-PAYROLL-DESIGN.md)。

用户补充深圳、中山两市，尚未明确各自用于计薪、参保、缴存还是员工分组。当前仅记录需求输入，不能自动改写公司设置或给历史/全部员工批量赋予属地；其余规则后续补充，模拟限制不变。

## R5会计核心模拟关联（2026-10-31）

AccountingBook独立于经营分析，保留CNY及Asia/Shanghai，未确认准则/纳税身份/期初时只允许虚构模拟。Journal→JournalLine为唯一账簿事实；总账/明细/试算只读取POSTED，不能把来源候选、库存数量、生产工时、批准工资或银行流水直接加进总账。期初用OPENING声明并独立审核/过账，未知不等于零；明确零期初也有审批记录，期初不再计入当期发生额。

AccountingEvent为不可变的SIM:虚构事实，账套+来源类型+来源ID+版本及来源键双重唯一。PostingRuleVersion固定有效期和显式借贷科目，SourceVoucherLink对事件和凭证一对一，重复事件/重复生成/冲销不释放原来源资格。生成的EVENT仅为草稿，业务审批不代替制单/审核/过账。未来真实业务适配必须保留域内真实来源FK和经确认的确认政策，不能仅传任意JSON或单据完成状态入账。

反向冲销保留原POSTED，新REVERSAL在未锁期间重新审核/过账，同科目相反借贷守恒；锁期后不能补写原期间。已过账历史不可改删，来源、映射及审批只追加。敏感finance权限通过统一双人授权显式授予，技术管理员无默认账簿/导出权限。审计只含必要ID/动作，不带完整分录金额、工资或银行资料。正式账套启用及复杂辅助核算尚未批准，见[R5设计](R5-ACCOUNTING-DESIGN.md)。

## R5往来与公司统一资金（2026-11-01）

TradeCandidate通过真实FK复用ReceivableSource（销售验收/退货）、PayableSource（采购放行/退货）或专用TradeInvoice模拟发票引用，绑定TreasuryPolicyVersion。用户倾向按开票作为管理入口，正式收入/费用、暂估、税务和票据匹配政策仍待财务核验；三者不能合并成一个“已完成”状态，参见[开票政策建议](R5-INVOICE-POLICY-RECOMMENDATION.md)。

Receivable/Payable经独立确认生成唯一OpenItem及一次SIM:AccountingEvent。SettlementAllocation只分配同账套同客商的借/贷未清项，事务和行锁防两端超额；反向核销保留原事实，不能释放已确认退款再次退钱。AR/AP、贷项和预收预付原额不覆盖，余额从分配流水求差，不编辑已核销历史。

TreasuryAccount只属于公司AccountingBook；Payment的订单、ProjectMilestone、ProductVersion分摊不产生第二笔资金。申请、审批、虚构执行登记与独立银行确认分开；Reconciliation将一个Payment与一条BankStatementLine一对一连接，事务同时建立确认、未清项、会计事件及审计。公司模拟余额只计唯一Reconciliation收付，分摊、核销、导入未匹配流水不改变该余额。

BankStatement按账户/文件编号去重，BankStatementLine按账户/可靠银行事实编号跨文件去重，内容冲突整批回滚。差异只记录原因和独立核验，不改金额、方向或强制凑平。初期只录入虚构流水，无真实银行连接。

业务详情可追溯AccountingEvent及SourceVoucherLink；事件仍经版本映射产生候选草稿、独立审核和过账。核销、银行匹配不直接回写总账，正式账只读POSTED；当前全部虚构SIMULATION，不生成真实支付/税务申报。边界与证据见[资金设计](R5-TREASURY-DESIGN.md)、[资金验收](R5-TREASURY-VALIDATION.md)。

## R5价值、成本与报表（2026-11-03）

InventoryValueEntry通过真实FK引用StockMovement，ValuationLayer/Consumption记录唯一入库层和耗用；调拨/质量转桶传递原价值及优先时间，客户来料只保管不计公司资产。计价不改物理数量，不自动回写凭证。CostEntry唯一来源及经济事项关联预计替代、实际调整；CostAllocation守恒分配到复用订单/工单/产品版本/工程里程碑的CostObject。公司合计不再次累加维度视图。

财务三表仅从POSTED JournalLine读取，经显式版本科目/现金流映射，缺失及勾稽不平标记未就绪。经营台账、当前价值余额和统一资金余额各自保留口径；不能以经营差额替代法定利润或以分摊增加银行余额。全部仍为模拟，K3企业账套规则未签核；边界和未完成范围见[R5成本设计](R5-COSTING-DESIGN.md)。

## R6 MPS/MRP及人工转单（2026-11-04）

MpsVersion固定PlanningRuleVersion和MpsLine，ORDER真实关联DocumentLine及客户；MrpRun保存算法和完整输入/输出快照，MrpDemand保留父子树、预测冲抵及净需求，Pegging通过真实FK追溯库存、预留、采购行、工单或计划批量余量。单位、附加损耗、批量和日历提前期是明确配置，不由金额或报工审批推断。

可用库存扣除占用；同客户且明确授权的来料单独净算。采购只计当前已下单版本扣已到货，工单只计已下达/进行中剩余供应；MTO中间在制保留根销售来源。待检、不合格、外协/在途仓不冒称本部门放行库存。退货不自动恢复销售补发或采购补货需求。

PlannedOrder经独立审核后，由原领域服务原子创建PurchaseRequest草稿或BusinessDocument工单草稿，单一建议、单一MPS执行运行、真实目标唯一关联、幂等与审计防重复。工单planningOrderId为可空增量FK，旧工单保持NULL。固定的BOM/路线/工序快照在后续下达时复用；不把每次计划复算再创建一组工序。MRP不直接写StockMovement、银行事实、会计事件或凭证。

```mermaid
flowchart LR
  S[销售订单/独立备货/预测] --> M[MPS批准版本]
  I[放行库存/预留/采购与工单在途] --> R[MRP输入快照]
  B[批准BOM/替代/固定路线] --> R
  M --> R
  R --> D[需求树与供需追溯]
  D --> P[计划采购/生产建议]
  P --> A[独立人工审核]
  A --> PR[原采购申请草稿]
  A --> WO[原工单草稿与固定版本]
```

口径、权限和限制见[R6设计](R6-PLANNING-DESIGN.md)，实际测试及隔离环境见[R6验收](R6-VALIDATION.md)。

## R7-A 招聘与人事入职

招聘编制和需求按原部门、岗位关联。候选和面试由招聘领域存储，联系信息与 Offer 薪酬单独授权。唯一录用事实关联已接受的 Offer、原 Employee 目录和已生效 EmploymentEvent。入职使用原人事生效器，写同一份 EmploymentAssignment。账号创建仍属于原 IAM，招聘不产生薪资或银行资料。

## R7-B 绩效与来源证据

绩效周期引用固定 KPI，员工考核固定所属周期和指定主管。可引用本员工同部门周期内已审核的生产报工、该员工负责工序的已复核过程检验。引用只表示事实供评价参考，评分由员工和主管分别提交，申诉追加结论。绩效不写薪资来源、工时、产量或库存。

## R7-C 培训与生产资质

证书唯一引用参训考核事实，引用可信员工与资质。路线版本草稿通过专用关系声明工序资质，审批后冻结。生产在派工、开工、恢复时按 Asia/Shanghai 日期校验证书，校验记录引用工序修订与证书，只返回所需资质及检查结果。撤销证书不重写已完成的校验。

## R7-D 设备、停机及产能基数

设备按工作中心归属部门，一条未恢复故障形成一段停机，异常点检与故障原子关联。修复完成和独立验证恢复分开。设备维度统计停机区间，工作中心保留名义日能力用于后续排产。原路线工作中心文本、R6 计划输入和资产价值均不自动回填。

## R7-E 固定资产与模拟折旧

固定资产卡片关联模拟账套、规则版本及可选设备。保管、盘点和处置事实追加记录，变更保管不改写设备。折旧同资产同期间唯一，与 R5 会计期状态联动；模拟复核不创建真实会计来源或凭证。

## R7-F OA 文件和审批

统一文件入口调用原域权限并返回原始下载路由。跟进以真实外键关联销售订单、工单或员工任务，当前原域访问范围和 OA 授权共同约束访问。会签及代理只处理跟进事项，源单据状态仍由原业务模块推进。代理与提醒各用专用记录保留办理人、日期和幂等边界。
