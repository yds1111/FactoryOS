# R5应收应付与统一资金验收

日期2026-11-01（Australia/Sydney）。范围为**公司虚构模拟资金与往来**，不是正式财务、税务或真实银行支付准入。用户当前倾向“按开票”，已作为台账入口建议及新建政策表单候选默认；并不等于正式收入/费用、暂估和发票匹配规则已经由财务确认。

## 已实现

- 新增Receivable、Payable、OpenItem、SettlementAllocation、TreasuryAccount、Payment、BankStatement、BankStatementLine、Reconciliation及政策、候选、发票引用、分析分摊、差异、审批和幂等模型，共16张专用表。复用AccountingBook、统一IAM、Customer/Supplier、ProductVersion、BusinessDocument/ProjectMilestone及现有来源，不重建身份或主数据。
- 现有ReceivableSource（验收/退货）及PayableSource（检验放行/退货）以真实FK关联候选；TradeInvoice仅虚构发票引用，明确金额输入，独立模拟确认AR/AP后建立一次会计事件和未清项。
- 预收预付、部分核销、退货贷项、贷项退款、当前未清余额和到期账龄。两端同账套、同客商、同AR/AP，事务+安全锁+OpenItem行锁及合计约束防并发超额。更正追加反向核销，不覆写历史；已确认退款核销不可释放后再退钱。
- 公司资金账户独立，订单/工程里程碑/产品只作分析分摊；分摊金额合计等于Payment金额，不产生第二次资金。银行确认Reconciliation唯一计入模拟余额；审批、执行登记、核销和分析均不再增减余额。
- 收付款申请、独立审批、模拟执行登记、独立银行确认四阶段，不能自审自付；只登记SIM:虚构凭据，没有真实银行调用或finance.payment.execute执行路径。
- 虚构流水表单批量录入，账户+文件编号和账户+银行事实编号去重；跨文件重复同事实跳过，编号内容冲突整批回滚。金额/方向/账户精确匹配，一次Payment与一条银行事实唯一关联；未达/差异清单及独立处理，不强制凑平。
- 同事务AccountingEvent→既有版本映射/SourceVoucherLink→候选凭证追溯；不自动过账、不重复记录资金、不修改库存。经营预测与正式总账分离。
- 中文手机友好`/treasury`：应收、应付、出纳收付款、银行对账、核销账龄、资金预测、来源/政策；列表/详情、查询分页、表单、错误处理及授权JSON导出。技术管理员无默认财务明细，所有API及选择器在服务端按账套范围验证，复用Origin/CSRF、会话启停复查和双人敏感授权。

## 业务建议及未确认项

详见[开票政策建议](R5-INVOICE-POLICY-RECOMMENDATION.md)：开票作为往来台账入口，履约/验收/收货作为核验事实，收入费用/暂估独立确认，银行实际收付款另行核销。保留已验收未开票、已开票未履约、收货未收票、预收预付、部分票款、蓝红票和工程里程碑等例外。

企业适用准则、纳税身份、正式期初、票据真实性/含税价/抵扣、发票与多收货/验收行分配、暂估和跨期处理仍需财务核验。政策UNCONFIRMED、账套SIMULATION不变；没有把建议变成正式会计政策或回填原数据。

## 迁移与恢复

新增迁移：202610310002_treasury_core、202610310003_treasury_guards、202610310004_treasury_scope_hardening、202610310005_treasury_atomic_links、202610310006_treasury_scope_dispatch、202611010001_treasury_scope_aliases。当前55迁移。

只在明确APP_ENV=test、本机回环、库名_test的新建集群执行。核验R0加密备份/明文及原迁移摘要后，从49迁移/143表会计核心基线备份，在独立临时数据库恢复，逐行比对旧表和附件后再应用资金增量。原开发库和演示库未访问、未迁移，未清库或伪造期初。

补强演练在旧基线中建立借贷各100的虚构期初凭证，经过制单、独立审核和模拟过账三人记录，再备份/恢复升级，旧POSTED Journal/JournalLine/JournalApprovalHistory逐行保持；日志work/treasury-history-final.log。该次为专用资金测试，其他域NOT_RUN，不冒称全量回归。

## 实际验证记录口径

本轮实际命令：`pnpm test:treasury-focused`及专用`node scripts/test-inventory.mjs --treasury --focused-personnel --treasury-only`、`pnpm test:treasury`、旧安全/档案/工作台/恢复/PLM/R0回归、`pnpm lint`、`pnpm typecheck`、`pnpm db:validate`和`pnpm build`。最终结果与路径见本文件末尾，不把中间失败或NOT_RUN计为通过。

专项含12个子场景及1个父测试：默认管理员/未登录拒绝、显式双人授权、跨部门访问、公司未知期初、开票候选AR/AP/一次来源、审批与执行不改余额、一笔付款分两张应付、两订单分析不重复银行余额、部分收款和预收剩余、重复/冲突流水导入、贷项/并发/反向核销、退款和明确原来源、会计候选追溯防重、银行确认审计故障回滚、SQL历史保护、独立导出及禁用账号。

保留中间失败：新增迁移初次SQL CASE表达式语法错误（在未成功应用的新迁移内修正）；政策/账户无对应CASE分支，以及SQL变量与表别名冲突通过追加迁移修正；反向核销失败连带退款不足后重跑。历史备份测试夹具的JavaScript引号错误已修正。没有修改既有49迁移或移除核销、历史与职责保护。首轮构建审批因用量限制未执行，通过正常审批重试后构建，不绕过审批。

## 人工验收

仓库根目录PowerShell：

```powershell
pnpm test:treasury-focused
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:treasury
```

访问http://127.0.0.1:3311/treasury，在`/organization`登录，启动日志给出当次work私有虚构凭据。demo.admin无默认资金权限；demo.supervisor编制/核销、demo.quality独立审批、demo.finance登记模拟执行、demo.warehouse独立银行确认及导出。这是测试显式授权，不是内置角色默认权限。首次改密，Ctrl+C停止预览，保留数据，不公开凭据。

1. 选择模拟公司账套，新增未确认政策、公司账户；期初未知留空。按发票候选主入口建立同客商AR/AP，独立确认。
2. 对两张60、40应付申请一笔100付款，可分析分摊两个订单，但金额总和只100；提交、独立审批、第三人执行登记。此时余额不变。
3. 导入对应100支出虚构流水，由第四人精确匹配确认，余额只减少100。再次导入同事实不增行、再次匹配不重复记资金。
4. 用同一Payment形成的预付未清项分别核销两张应付；尝试多核销1，拒绝。部分收款保留应收与预收各自剩余。
5. 贷项关联原债项；退货核销、更正及退款分别记录。退款银行确认自动消耗明确原贷项，不能反向释放再退。
6. 检查账龄/预测、未达和差异；导出用独立权限。会计来源事件仍需在会计工作台映射及审核/过账，不因核销再产生一笔公司资金。

## 边界与风险

- 当前发票只是SIM:引用，非税务票面校验；无真实银行连接、真实支付、正式账套启用或税务申报。
- 未完成多收货/验收行与部分发票的三单匹配、发货/签收触发、未开票/未收票暂估、自动税额、手续费/汇差、合并汇总银行流水拆多Payment。主来源采用保守一次性规范键，不能以该版本处理需要多阶段确认的复杂来源。
- 批准/执行后的单据和银行匹配暂不提供撤销；遇错应停止核对，不清库/改状态。贷项、退款和核销更正受控，正式会计差错与拒付还需下一包。
- 流水批次最多500行；未清项报表最多2000，超量拒绝；银行选择/核销历史和来源列表有有界数量。出纳对账的Payment支持服务端编号搜索，候选分页查询；尚未实现大规模批量结算和历史时点报表。
- 账龄参考日不是资金/未清余额历史截点。预测是当前未清债项的到期计划，不是保证回款或账户余额；未确认出纳申请另行核对，不将其与相同应付重复相加。
- 公司期初明确余额+确认净流量才展示模拟余额；未知期初保持NULL。未实现授信、现金日结和透支规则，不能把资金预测当银行可支付余额。
- 原文数据库权限、密钥/备份留存、生产PG版本、HTTPS、多设备和Windows WSL2须正式上线另验；本轮Windows原生PG18.4隔离结果不替代它们。浏览器逐项点击和手机真机未执行，HTTP与真实会话检查单独记录。

设计见[资金设计](R5-TREASURY-DESIGN.md)，下一包先由财务核验开票/履约/收货及税额样例，再增量实施匹配、暂估和正式来源，不删除模拟限制绕过。

## 本轮已完成验证证据

| 实际命令 | 结果与日志 |
| --- | --- |
| `pnpm lint` | 通过，work/treasury-lint-final.log |
| `pnpm typecheck` | 通过，work/treasury-typecheck-final.log |
| `pnpm db:validate` | Prisma有效，work/treasury-schema-final.log |
| `pnpm build`（专用本机代理3313） | API/Web通过，work/treasury-build-final.log |
| `node scripts/test-inventory.mjs --treasury --focused-personnel --treasury-only` | 资金13项通过，0失败/跳过，work/treasury-history-final.log；正常停机 |
| `pnpm test:treasury` | R1–R5及资金联合195项通过，0失败/跳过，work/treasury-full-final.log；退出状态见下方最终说明 |
| `pnpm test:security` | 16项通过，work/treasury-security-final.log |
| `pnpm test:master` | 16项通过，work/treasury-master-final.log |
| `pnpm test:workflow` | 23项通过，work/treasury-workflow-final.log |
| `pnpm test:recovery` | 12项通过，work/treasury-recovery-final.log |
| `pnpm test:plm` | 14项通过，work/treasury-plm-final.log |
| `pnpm test:r0` | 7项通过，work/treasury-r0-final.log |
| `node scripts/treasury-preview-smoke.mjs` | 4页面、数据库就绪、同源代理和未登录拦截通过，work/treasury-http-final.log |
| `node scripts/treasury-session-smoke.mjs`（TREASURY_PREVIEW_DIR指向本次私有目录） | 管理员拒绝、显式授权编制/审核/执行/银行确认账号查询、首次改密和退出撤权通过，work/treasury-session-final.log |

资金13项包含1个父测试、12个子场景；专用/预览重复测试不再累计。本次附带已过账历史的恢复演练为work/treasury-history-final.log，对应work/inventory-test-1793489997037/result.json，其他领域NOT_RUN；不能把专用运行冒称全量。该目录treasury-upgrade-proof.json记录49迁移/143表，备份SHA-256为`99c46831259698342afe4ce134e014661392046e495af850a1cb8c5123f16e9c`，恢复/旧记录/附件PASS。

当前预览为work/inventory-test-1793489925698/result.json：55迁移、PG18.4，treasury/accounting/payroll/personnel/checksums/upgrade/emptyInstall/attachments PASS，sourceDatabaseAccessed=false，其他域NOT_RUN。虚构账号位于该目录preview-credentials.json，仅私有work存储，已由会话测试同步首次改密，不提交Git。入口http://127.0.0.1:3311/treasury。

扫描308个待跟踪文件未发现疑似凭据、私钥或不应进入Git的环境/备份产物；模式扫描不代替全部个人信息审查。6份相关文档84个本地链接有效。原开发库/演示库未改变，没有公网部署或远端推送。

最终全量结果为work/inventory-test-1793489884324/result.json：treasury、accounting、payroll、personnel、quality、outsource、counts、procurement、production、delivery、incoming、upgrade、emptyInstall、integration、checksums、attachments全部PASS，55迁移、PG18.4、sourceDatabaseAccessed=false。195个联合结果加88个旧模块结果共283（19个父测试、264个子测试），0失败/跳过。专用/预览重跑不重复累计。

已过账会计历史的加强恢复演练是之后的独立专用验证，见上方1793489997037路径；不将全量脚本较早载入的恢复夹具冒称这项加强演练，二者分别保留证据。政策建议与界面默认候选均未写入原库或正式规则版本。

全量命令最终以“server stopped”结束，实际退出0；测试集群正常停止、文件保留。预览集群单独保持运行供本机人工验收，不把运行中的预览当作清理失败。`git diff --check`和文档本地链接检查通过。
