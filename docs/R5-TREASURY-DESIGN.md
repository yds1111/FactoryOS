# R5应收应付与统一资金设计

2026-10-31，沿用CNY、Asia/Shanghai、现有AccountingBook/IAM/客商/产品/订单/里程碑，不建重复身份。企业准则、纳税身份、期初及AR/AP确认政策尚未确认，本包仅虚构模拟；不连接银行、不付款、不自动正式记账。

2026-11-01业务补充：用户表示“目前按开票”，并要求周全建议。已把开票作为当前台账入口倾向和新建模拟政策表单默认候选，未据此激活正式会计。未开票履约、未收票暂估、预收预付、部分票款和红字退货等建议见[开票政策建议](R5-INVOICE-POLICY-RECOMMENDATION.md)，企业财务仍须核验适用准则和会计样例。

## 待财务确认

应收究竟在发货、签收、验收还是开票确认；应付在收货、质检放行还是发票匹配确认；含税/未税、差异容差、预收预付、退货贷项、退款及会计科目映射均待核验。当前版本仅显式配置“验收候选/发票候选”“放行收货候选/发票候选”，UNCONFIRMED不可变，未实现的发货/签收/三单匹配不冒称支持。

现有ReceivableSource和PayableSource复用真实FK，不复制交付、采购和质量单。来料保管不产生自有材料应付来源。TradeInvoice只是虚构发票引用，不是税务验真或可抵扣证明。来源候选金额需明确输入，当前采购来源上限只取数量×原价，不猜测税额；实际税务口径确认后另行实施。

## 单据和未清项

新增TreasuryPolicyVersion、TradeInvoice、TradeCandidate、Receivable、Payable、OpenItem、SettlementAllocation、TreasuryAccount、Payment、PaymentDimension、BankStatement、BankStatementLine、Reconciliation、BankDifference、TreasuryApprovalHistory、TreasuryMutation。

TradeCandidate引用现有销售验收/退货、采购放行/退货或虚构发票之一，绑定模拟政策版本和客商。来源规范键防止发货/验收换标签重复确认；发票、收货和验收口径不能在已有候选后直接混切。一个来源对应一个AR/AP候选和一个待审单，不自动把来源审批当财务确认。当前保守限制同一交付/收货行一次确认，不支持分批来源的多次财务确认/发票三单匹配，需明确归集规则后扩展。

AR/AP草稿→提交→独立模拟确认；确认时同事务生成不可变OpenItem及专用SIM:AccountingEvent。CHARGE为DEBIT，贷项CREDIT为CREDIT；方向是核销方向，不等于正式总账科目借贷。贷项须引用同客商同账套已确认原债项，累计贷项不超过原额。退货不直接改写原债项或银行余额。

OpenItem保持原额不改，可用/未清金额由不可变核销分配求差。每笔SettlementAllocation匹配同账套、同方向、同客商的一笔DEBIT和一笔CREDIT；两端同时不超剩余。事务复用统一安全锁，数据库再以固定顺序锁定未清项并校验总额，重复请求/并发都不可超额。更正用相同金额反向分配，不删旧核销；已经确认退款的自动核销不能释放后重复退款。

## 公司账户与收付款

TreasuryAccount只属于公司AccountingBook，BANK/CASH、CNY、虚构脱敏引用和期初依据；未确认期初为NULL，不填0。期初和账户本包不可覆盖。订单、项目里程碑、产品只是PaymentDimension真实FK，每项只能选一种维度，分摊总额必须等于唯一资金金额；不同维度不能重复累计公司资金。

Payment支持标准收款（AR/IN）、付款（AP/OUT）和退款（AR/OUT或AP/IN）。可先收付再核销，剩余形成预收/预付未清项。退款须明确关联剩余贷项/预收预付，银行确认时自动与原来源核销，防止同来源多退。

DRAFT→SUBMITTED→APPROVED→EXECUTED→CONFIRMED；申请人、审批人、执行人、银行确认人分离。EXECUTED仅“登记虚构执行凭据”，不调用银行，也不改变公司余额。CONFIRMED须精确匹配银行流水，在同事务建立Reconciliation、公司资金会计事件、Payment状态和OpenItem。所有金额Decimal，API十进制字符串。正式finance.payment.execute不能激活真实支付，本模块只用显式finance.payment.simulate登记虚构执行。

公司模拟余额=明确期初+唯一Reconciliation对应的收付净额；未知期初只展示已确认净变动，不声称余额。导入未匹配流水不改变公司账面模拟余额，核销、分摊、审批也不再次改变余额。一笔银行流水对应一笔公司Payment，该Payment可核销多张债项并分摊多订单/项目。当前不支持一条银行汇总流水拆成多Payment、费用净额或汇兑差额，不强行平差。

## 银行导入、差异和账龄

初期手工表单批量输入虚构流水（≤500行），不上传真实银行文件，不接银行API。账户+statementKey识别批次，账户+externalId跨文件唯一；重复同事实跳过，不同金额/方向/日期/摘要同编号冲突整批回滚。缺少可靠银行事实ID不能自动导入，不能靠模糊金额去重。

Reconciliation要求金额、方向、公司账户一致，付款已模拟执行且银行确认人独立；同Payment/BankStatementLine各最多一次匹配。未匹配流水单列未达，不偷偷入账。BankDifference记录原因与独立处理证据，不修改银行事实，不允许以“已处理差异”强制凑金额。

账龄使用输入参考日与到期日计算，分未到期、1–30、31–60、61–90、90天以上；余额为当前未清额，参考日不是历史时点余额。资金预测仅基于当前未清债项到期计划，未承诺回款概率、余额足额或银行现金流；出纳未确认申请另行核对，不能重复把付款计划与同笔应付加总。

## 会计与权限

AR/AP确认和银行确认生成一次SIM:AccountingEvent，仅含明确模拟金额与专用来源身份；事件通过既有PostingRuleVersion/SourceVoucherLink生成会计候选，不自动过账。业务详情能追溯事件及候选凭证；正式总账仍只读POSTED。资金收付、应收应付、银行匹配和正式会计不是同一状态，核销本阶段不生成第二笔资金或凭证。

统一finance敏感权限：treasury.read/configure/export、trade.write/approve、payment.request/approve/simulate、bank.import/reconcile、settlement.write。全部显式双人授权，不授内置管理员/老板/财务角色默认明细。API、候选来源、关联选择器、导出及对象ID均按账套部门/ALL范围检查；共用会计核心会话复查、CSRF/Origin和审计。日志只存ID、动作和版本，不存完整银行/工资数据。

## 限制与后续

模拟确认不可直接撤销，批准或执行后暂不开放取消；差错须停下核验，不能清库重来。核销可反向更正，但原确认/银行匹配的纠错、退款拒付和正式对账关账制度需下一包设计。科目/银行期初、字段加密、运维访问、留存、真实税务/票据/银行接口、正式AR/AP/会计政策须企业财务确认及独立验收，不能删除SIMULATION限制启用。

页面选择器和报表当前有有界数量，超量须提示或缩小范围；不能冒称无限数据量支持。具体测试、恢复证据、当前入口和未完成项见[R5资金验收](R5-TREASURY-VALIDATION.md)。
