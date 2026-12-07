# R1 库存实施规格与迁移审阅说明

日期：2026-10-26。状态：设计，未开发、未迁移、未运行数据库验收。依赖[本地化](CN-LOCALIZATION.md)、[集成设计](data-integration-design.md)、[升级路线](erp-upgrade-roadmap.md)。SQL仅供[审阅](drafts/R1-INVENTORY.sql.review)，不在Prisma迁移目录，不可直接部署。

后续实施状态（2026-10-27）：R1-A核心数据层及仓库/库位管理已在隔离库通过验收，实际字段、迁移、权限和阶段限制见[R1-A验收](R1-A-VALIDATION.md)。本文仍为完整R1目标规格，不代表单据审批、盘点、预留耗用等已全部交付；历史审阅SQL仍不可执行。

2026-10-28：单据、占用、冻结和反向过账闭环已补齐，实际权限与阶段限制见[R1-B验收](R1-B-VALIDATION.md)。历史审阅SQL继续保留不可执行标识，不代替正式增量迁移。

2026-10-28 R1-C：盘点/差额流水、台账导出、安全库存、基础审批通知及只读重建核验已完成，数量和安全门槛见[R1整体验收](R1-VALIDATION.md)。当前采用冻结式盘点及基本单位录入；包装换算目录、滚动盘点和后续跨域自动集成不包含在该结论内。

## 1. 现有模型复用及前置门槛

继续使用Product、不可变ProductVersion、Customer、Supplier、Department、User、BusinessDocument、DocumentLine、BomRevision。现有6个迁移不改。新工单仍固定产品与BOM版本；库存批次引用实际产品版本，实际耗用另建追溯，不覆盖BOM。遗留无BOM工单保持未知，不补造历史。现有报工审核只更新原进度，不因本设计自动入库。

R0独立恢复演练、敏感权限验收和环境身份确认通过后才实施R1。库存第一包需先实现公司业务日期配置、单位映射、库存期间、权限和过账服务。数量默认不允许负库存；此安全起点作为首包验收约束，若业务要求例外，另行设计审批与估值，不静默放宽。

## 2. 增量实体和Prisma映射

主键沿用String/UUID值与数据库TEXT风格；新时刻用DateTime @db.Timestamptz(3)，业务日期用DateTime @db.Date，数量用Decimal @db.Decimal(20,6)。接口只传十进制字符串。SQL CHECK、部分唯一索引和不可变触发器必须随未来迁移保留，不能仅靠Prisma类型。

| 实体 | 必备字段与关联 | 唯一性及生命周期 |
| --- | --- | --- |
| StockOwner（辅助） | id、kind COMPANY/CUSTOMER、customerId→Customer | COMPANY唯一；客户ID唯一；类型和客户FK一致；创建后不换所有者 |
| Warehouse | id、code、name、kind、departmentId→Department、supplierId→Supplier、active、revision | code唯一；外协仓必须供应商；停用不删除历史 |
| Location | id、warehouseId→Warehouse、code、active | 仓库+code唯一；有库存或预留时不能停用/换仓 |
| Lot | id、code、productVersionId→ProductVersion、ownerId→StockOwner、baseUnitCode、externalLotCode | code唯一；版本、权属及基本单位不可修改；不追踪物理批次也生成逻辑批次 |
| InventoryDocument | id、code、kind、status、departmentId、businessDate、timeZoneSnapshot、sourceFactKey、revision、approvedRevision、createdById、approvedById、postedById、postedAt、reversalOfId、reason | code及稳定来源事实唯一；一次完整冲销；不复用旧通用单据状态 |
| InventoryLine | id、documentId、lineNo、fromBalanceId、toBalanceId、quantity、transactionQuantity、unitCode、conversionVersion、factorNumerator、factorDenominator、workOrderId、sourceLineId | 单据+行号唯一；至少有一端；同一余额不能两端相同；固定单位快照 |
| StockMovement | id、lineId、balanceId、direction IN/OUT、quantity、postedAt | 行+方向唯一；仅追加；禁止改删；单据通过行关联 |
| StockBalance | id、lotId、locationId、quality、onHand、reserved、revision | lot+location+quality唯一，均非空；onHand≥reserved≥0；待检/冻结/不良不能预留 |
| StockReservation | id、businessKey、balanceId、sourceLineId或workOrderId、quantity、consumedQuantity、releasedQuantity、revision | businessKey唯一；来源恰好一个；剩余=原量−已耗−已释≥0；所有变动有事件 |

Product不增加可编辑库存字段。库存维度是批次所确定的产品版本、所有者、基本单位，再加库位及质量状态；不用可空ownerCustomerId参与余额唯一键，避免NULL造成重复余额。单公司起步；多主体需另设计companyId全链隔离。

辅助实体在首包实现前一并定稿：UnitDefinition/UnitConversionVersion、InventoryPeriod、InventoryCountSnapshot、IdempotencyRecord、ReservationEvent、OutboxEvent以及LotTraceEdge。审阅SQL仅覆盖核心8表及StockOwner，不代表完整可部署迁移。LotTraceEdge至少有inputMovementId、outputMovementId、allocatedInputQuantity、工单/转换事实ID；分配不可超投入，禁止环路，不要求不同物料的投入与产出件数相等。

## 3. 地点、所有权及质量

仓库类型RAW原料、WIP半成品、FINISHED成品、QUARANTINE不良/隔离、LINE_SIDE线边、OUTSOURCE外协、TRANSIT在途。仓库类型表示用途；质量PENDING/RELEASED/BLOCKED/REJECTED是独立维度。放在成品仓不意味着合格，放在隔离仓也不改变所有权。

客户来料的StockOwner固定对应客户，订单领料同时校验该客户及合同允许范围。客户A、客户B、公司三者不混用；不同客户即使SKU相同也不自动合并或替代。外协是地点/保管方，不是默认买断材料。公司与客户混合投入形成产出时，须先确认合同约定的产出所有权、损耗、余料和赔偿；未确认禁止自动完工过账。权属变更需单独合法业务单据，不能编辑Lot.ownerId。

来料接收→待检→放行→领用→加工/外协→产出待检→放行→交付构成完整链路。跨场地发货先进入在途，实收到场再转入目标库位；不能尚未到货就增加目标可用库存。拒收、退回、损耗、报废都有独立事实及责任记录。

## 4. 单据及过账不变量

状态：DRAFT→SUBMITTED→APPROVED→POSTED；退回SUBMITTED→DRAFT留审批历史；非过账单可CANCELLED。提交后编辑需退回并增加revision，批准绑定approvedRevision。过账后内容不可编辑，冲销产生另一已过账单并引用原单；原单保留POSTED及冲销引用，不删除流水。

数量必须大于0、可精确表示到6位；整数单位拒绝小数。单据记录交易数量、单位、版本化正数换算比与基本数量，服务端重算校验，不接收前端自行计算结果。历史ProductVersion.unit自由文本先人工映射；未映射不允许过账。

收货/产出只有入端；领用/交付/报废只有出端；调拨及质量转换两端成对、数量相等且必须同Lot。物料转换或组装通过独立耗用和产出行及追溯边表达，不能伪装成普通调拨。客户来料不计入公司材料资产；自有耗材、工时、外协费分别归集到订单/产品/项目成本对象。

预留只针对RELEASED余额，可用=onHand−reserved。消耗已预留量时同时减少onHand、reserved和预留剩余；其他任务不得消耗该预留。普通发料不得侵占reserved。质量冻结已有预留时必须同事务释放/阻断相关预留并通知需求方，不能留下冻结库存可领用的窗口。部分耗用、部分释放分别追加ReservationEvent；取消需求释放剩余一次。

## 5. 事务、幂等、并发与冲销

过账单事务执行：复查会话和当前授权→按固定顺序锁定期间、单据、涉及余额及预留→复核批准版本/日期/来源/上下游量→写成对流水→更新余额与预留→写审计及Outbox→标POSTED→提交。余额首次创建先按唯一维度upsert再锁，所有路径相同锁顺序。用行锁和带revision/可用量条件的更新，死锁或序列化失败有限重试；不能在事务中调用外部服务。

HTTP幂等键按操作者、动作及请求键唯一，存规范化请求摘要及结果；同键异内容返回409。稳定sourceFactKey代表某一次实收/实发事实，即使换HTTP键也不能重复过账；同一采购行分批收货有不同事实ID，但累计受源行授权量锁保护。不能仅用消息ID、当前时间或随机新请求ID防重。

流水、余额、预留、审计、事件任何一步失败都回滚；Outbox消费者按稳定业务事实和效果去重，不因规则版本升级重复入账。数据库不可变约束与运行账号最小权限在正式迁移中实现并实测；本审阅稿尚未提供该完整保护。

盘点按库位/批次/质量桶保存账面快照与revision。首包建议受控冻结盘点范围的收发；不冻结的滚动盘点需额外时点流水重算设计，不可直接用过期快照覆盖余额。差异经审核，按差额产生调整流水，禁止SET余额。库存期间锁与过账共用并发协议；上海业务日期关期后不回填，通过开放期间调整并注明原发生日。

首包只支持整单一次冲销：反向复制原流水，在开放期间重新检查可用量、预留、后续耗用/发货及质量；下游已耗用导致不足时拒绝，先处理依赖，绝不制造负库存。已产生财务影响必须关联反向会计候选，不能只改库存；部分退货用独立退货事实并限制累计退回量。未知历史余额只能通过批准期初单建立，不能从演示订单猜测。

## 6. 权限与附件

建议inventory.read/create/submit/approve/post/reserve/count/reverse分别授权，跨仓调拨同时检查两端仓库部门权限与来源单范围。技术管理员不自动获得财务金额、HR资料或银行账户权限。审批职责与过账职责可由岗位配置，但自审例外必须经企业明确批准且留痕。列表、汇总、关联选择、附件及导出均过滤对象范围，不能通过库存页面扩大客商文件权限。

复用现有私有附件校验与下载服务；增量扩展附件所有者CHECK，保持恰好一个归属。图纸仍关联当时产品/设计版本，不指向可覆盖路径。记录摘要、大小、媒体类型、存储键和上传人；附件不可直接通过公共URL绕开授权。

## 7. 必须执行的隔离数据库测试（本轮未运行）

| 编号 | 场景 | 验收断言 |
| --- | --- | --- |
| T01 | 自购料收10发3 | 流水与余额均7 |
| T02 | 客户A/B/公司同SKU | 三种权属隔离，A料不能给B订单 |
| T03 | 同产品不同版本 | 不合并余额，不改变旧工单版本 |
| T04 | 箱→件版本换算及旧单 | 旧快照不变，未知换算/整数小数拒绝 |
| T05 | 分批到货并发超采购量 | 累计不超授权，失败无残留流水 |
| T06 | 待检收货后放行 | 总数量不增加，仅质量桶转移 |
| T07 | 冻结已有预留库存 | 预留同步释放/阻断，不能继续领用 |
| T08 | 余额10并发各领7 | 最多一笔成功，不出现负库存 |
| T09 | 同幂等键重复及改正文 | 重试返回原结果，异内容409 |
| T10 | 新HTTP键重放同来源事实 | 仅一份流水/会计候选 |
| T11 | 本厂→在途→外协 | 各步守恒，在途不可供目标领用 |
| T12 | 客户料外协后直交 | 保留所有权及检验交付链，不虚构回厂 |
| T13 | 生产领料后报工 | 不重复扣料，多工序不重复入成品 |
| T14 | 部分预留耗用及取消 | 原量=耗用+释放+剩余，余额一致 |
| T15 | 盘点期间并发发料 | 冻结拒绝或版本冲突，无覆盖更新 |
| T16 | 整单冲销及下游已耗 | 一次冲销，依赖未解除时拒绝 |
| T17 | 重复/超量退货 | 引用原批次权属，累计受限 |
| T18 | 跨部门读写/下载/调拨 | 两端及来源均校验，未登录401，越权拒绝 |
| T19 | 撤权、禁用与过账并发 | 提交前授权有效，失效无库存变化 |
| T20 | UTC日界与上海关期 | 上海日期正确，关期不可回写，历史日期不变 |
| T21 | 任意步骤异常、进程中断 | 整体回滚或完整提交，无半套流水 |
| T22 | Outbox重复/乱序/规则升级 | 数量、会计和经营成本均不重复 |
| T23 | BOM更新及投入产出追溯 | 原工单BOM不变，查到实际批次及分配 |
| T24 | 非法数量/直接改删流水 | 零负数/溢出拒绝，不可变约束生效 |
| T25 | 空库安装及六迁移旧库升级 | 旧行数/外键/文件摘要一致，可独立恢复 |

## 8. 实施及迁移风险

SQL审阅稿有主动失败保护和ROLLBACK，不能改名放入迁移目录执行。实际迁移另行生成，补齐所有辅助实体、触发器、索引、类型与约束验证后，在独立临时库演练。旧表不做数据回填；已有库存不存在，不创建虚构正式期初。新增部门/用户外键不得级联删除历史。

主要风险：历史单位映射不明、原生PG18与Compose PG17差异、旧TIMESTAMP语义、来源累计锁遗漏、NULL唯一键、外协混合权属、期间与并发过账竞态、预留投影漂移及审计失败被吞掉。余额每日按流水重算比对，预留按事件/剩余量核对；不一致停止相关过账并调查，不直接修缓存掩盖原因。

下一轮可执行指令：先完成R0环境身份、独立恢复与敏感权限回归并记录实际证据；仅在R0通过及单位/权属/仓库必要规则确认后，另领R1第一包实施。该指令不授权本轮迁移、公开访问或真实数据导入。
