# R5会计核心验收记录

日期：2026-10-31（Australia/Sydney）。本包为**独立虚构模拟会计核心**，不是正式账套启用或整个R5财务成本闭环完成。CNY、Asia/Shanghai沿用确认；企业适用准则、纳税身份、法律主体、启账年月、正式科目和期初试算表仍待财务确认。已向用户提出确认请求，未收到确认不启用正式过账。

## 已实现及对象

- 新增AccountingBook、Account、AccountingPeriod、Journal、JournalLine、AccountingEvent、PostingRuleVersion、SourceVoucherLink、JournalApprovalHistory、AccountingMutation。复用IAM/User/Department，不新建财务登录体系。
- 中文手机友好`/accounting`：账套选择、科目表/停用、期间/锁定、凭证分页列表/详情、期初及手工草稿录入编辑、独立审核/模拟过账、冲销草稿、来源事件与版本映射、总账/明细/试算查询及授权JSON导出。保留返回首页与位置导航。
- 每行借或贷仅一方为正，整张Decimal精确平衡；明确零期初是唯一允许无分录的声明，须写依据并经审核/过账。未知期初不能默认为零；普通凭证过账前必须已有已过账期初。
- 制单、审核、模拟过账不同人员；来源生成只产生草稿，不代替会计审批。版本/幂等/事务和审计一致；SQL再次保护账套归属、期间、平衡、历史与来源。
- 已过账事实不可改删；冲销建立同账套、未锁期、不早于原凭证的新反向凭证，并独立审核/过账，原来源不释放重记资格。期初冲销和锁期解锁暂不开放。
- 账簿只读POSTED，期初单列不重复算发生额；经营成本估算、订单完成、库存、工资模拟和银行流水不自动进入账簿。金额接口为十进制字符串，无浮点算钱。
- 财务权限采用原敏感授权白名单及双人CLI，不给内置管理员/老板/财务角色自动授权；列表、选择器、ID关联、报表、导出均验证账套对象范围。finance.journal.post亦不能绕过SIMULATION/UNCONFIRMED限制。

## 迁移保护

新增`202610300005_accounting_core`、`202610300006_accounting_guards`、`202610310001_accounting_history_hardening`，不编辑既有46迁移。当前49迁移。

隔离脚本先核实R0备份密文/明文摘要和历史六迁移，再新建回环访问 `_test` 集群。从46迁移/133表R4b基线备份，在不同临时数据库恢复、逐表比较后安装会计增量；同步验证附件content/size/SHA-256。继承R4a、R3、R0等恢复兼容证明，不访问原开发库、演示库，不伪造旧系统期初或迁移真实数据。

AccountingBook数据库CHECK固定SIMULATION、UNCONFIRMED、CNY和Asia/Shanghai；选择候选准则/纳税身份不等于业务确认。未添加正式账套激活接口。会计事件仅允许SIM:，没有将真实采购、交付或工资凭证批量回填。

## 测试与证据记录口径

本轮命令：`pnpm test:accounting-focused`、`pnpm test:accounting`、`pnpm test:security`、`pnpm test:master`、`pnpm test:workflow`、`pnpm test:recovery`、`pnpm test:plm`、`pnpm test:r0`、`pnpm lint`、`pnpm typecheck`、`pnpm build`及`pnpm db:validate`。结果以本文件末尾最终记录及work/accounting-*.log为准，不把运行中、失败或NOT_RUN计为通过。

首轮13个会计Node测试结果通过，但运行期间增加了测试文件，脚本依据文件摘要变化拒绝最终验收；保留work/accounting-focused.log。稳定重跑增加SQL绕过、审计故障回滚和并发过账，不为通过测试放宽保护。

专项包含借贷不平衡、每行双向、未知期初/明确零期初、期初与发生额分离、编辑和重审、制单不可自审、模拟过账职责分离、幂等/不同请求并发、来源事实/别名防重、版本映射与追溯、未完成来源/草稿锁期拒绝、锁期后次期冲销守恒、不可变历史、独立导出、跨部门/跨账套及禁用/撤权。

## 人工验收

仓库根目录PowerShell：

```powershell
pnpm test:accounting-focused
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:accounting
```

打开http://127.0.0.1:3311/accounting，在`/organization`登录；凭据仅保存在启动日志指定的work私有文件，不提交Git。虚构demo.supervisor制单与账套配置、demo.quality独立审核、demo.finance模拟过账和导出；这些是测试中显式授权，技术管理员demo.admin不能访问财务账簿。首次登录改密，Ctrl+C停止预览，保留测试数据。

1. 建立虚构账套（候选准则/纳税身份可保留未确认），新增两项模拟末级科目和不重叠期间。
2. 录入启账日期期初，明确依据，借贷平衡；零期初须明确勾选且无分录。换独立账号审核，再换第三人模拟过账。
3. 录入业务凭证，不平衡拒绝；草稿可编辑，提交后冻结，退回再审。账簿不包含未过账单。
4. 建立SIM:事件和同类型版本映射，生成候选并追溯；再次请求不增加凭证。来源单据审核不等于已过账。
5. 处理期间未完成凭证与来源后锁定；原期间新写入拒绝。对普通已过账凭证在次期建立冲销，核对相反借贷和原单保留。
6. 查询整套试算和指定科目明细；导出须独立授权；管理员、无对象范围或禁用账号被拒绝。

## 未完成及正式准入

- 正式准则、科目体系、期初及辅助核算未确认；本包不实现正式激活、税务申报、会计差错/期初更正、跨年损益结转、外币或正式三大报表。
- 当前业务事件是专用SIM:虚构事实；真实业务域来源FK适配、AR/AP、存货计价、薪资正式来源、资金付款/核销和经营成本桥接分包实施。不能把模拟凭证当正式总账，不能直接删除CHECK启用。
- 科目创建后核心字段不改，停用后本包不直接恢复；冲销须使用当前可用同科目，停用相关科目前须处理纠错需求。正式科目版本/更名/辅助维度需独立设计。
- 期间锁定不可直接解锁，需处理当前未完成来源/凭证；尚未做银行/子账对账或结账检查，不声称锁期等于全部法定结账。
- 报表最多10000分录行，超过要求缩小范围；科目按直接分录汇总，暂不做上级科目滚算。单科目过滤不能作为整套试算平衡结论。
- 原生Windows/PG18.4隔离验证不代表WSL2、目标生产PG版本、HTTPS和多设备验收。字段加密及备份运维访问仍须正式部署核验；不上传真实财务、工资或银行信息。
- 页面HTTP/同源真实会话检查与浏览器逐项点击、手机真机验收分别记录，未执行的不冒称通过。

法规核对、官方来源和业务确认清单见[R5设计](R5-ACCOUNTING-DESIGN.md)。

## 本轮已完成的验证证据

| 命令 | 实际结果与日志 |
| --- | --- |
| `pnpm db:validate` | Prisma有效，work/accounting-schema-final.log |
| `pnpm lint` | 通过，work/accounting-lint-final.log |
| `pnpm typecheck` | 通过，work/accounting-typecheck-final.log |
| `pnpm build`（FACTORYOS_VALIDATION_BUILD=1；代理指向3313） | API/Web通过，work/accounting-build-final.log |
| `pnpm test:accounting-focused` | 人事13、薪资14、会计16项通过，0失败/跳过，work/accounting-focused2.log；正常停机 |
| `pnpm test:accounting` | R1–R5联合182项通过，0失败/跳过，work/accounting-full.log；正常停机、退出0 |
| `pnpm test:security` | 16项通过，work/accounting-security-final.log |
| `pnpm test:master` | 16项通过，work/accounting-master-final.log |
| `pnpm test:workflow` | 23项通过，work/accounting-workflow-final.log |
| `pnpm test:recovery` | 12项通过，work/accounting-recovery-final.log |
| `pnpm test:plm` | 14项通过，work/accounting-plm-final.log |
| `pnpm test:r0` | 7项通过，work/accounting-r0-final.log |
| `node scripts/accounting-preview-smoke.mjs` | 4页面、数据库就绪/同源代理/未登录拦截通过，work/accounting-http.log |
| `node scripts/accounting-session-smoke.mjs`（ACCOUNTING_PREVIEW_DIR指向本次私有目录） | 默认管理员拒绝、3个显式授权账号账套/凭证/报告、首次改密和退出撤权通过，work/accounting-session.log |

稳定专项包含1个父测试和15个会计子场景，不将16项称为16个独立端到端流程。人事/薪资重复专项和预览不重复计入全量结果。浏览器逐项点击和手机真机未执行，HTTP页面检查不冒称手机体验验收。

当前预览证据：`work/inventory-test-1793445881833/result.json`，49迁移、PG18.4，accounting/payroll/personnel/checksums/upgrade/emptyInstall/attachments PASS，sourceDatabaseAccessed=false；其他域在focused预览中为NOT_RUN。该目录accounting-upgrade-proof.json核对46迁移/133表，备份SHA-256为`6ed1b64d61133b934b09271f065ac1b8f343a2b43782499c1f320f272e6999d3`，独立恢复/旧记录/附件PASS。

预览地址http://127.0.0.1:3311/accounting，当前虚构验收账号文件`work/inventory-test-1793445881833/preview-credentials.json`；首次改密已由会话测试同步更新私有文件。work由Git忽略，凭据不进入报告或版本库。未推送、未部署公网、未修改原开发/演示库。

凭据模式扫描291个待跟踪文件，未发现疑似凭据/私钥/环境或备份产物；模式检查不替代所有个人信息审查。`git diff --check`通过，5份相关文档73个本地链接有效。

最终全量证据为`work/inventory-test-1793445814370/result.json`：accounting、payroll、personnel、quality、outsource、counts、procurement、production、delivery、incoming、upgrade、emptyInstall、integration、checksums、attachments全部PASS；49迁移、PG18.4、sourceDatabaseAccessed=false。182项联合+88项旧模块=270个Node测试结果（18个父测试、252个子测试），0失败/跳过。focused和预览重复执行不再累计。命令以server stopped结束且实际退出0。

本轮没有取得企业准则、纳税身份和期初的正式业务确认，因此结论仍是模拟会计核心通过，不能进行正式过账、申报或银行支付。后续需由企业财务核验正式科目、辅助维度、期初证据、确认政策和来源样例后，单独实施正式账套准入及迁移。
