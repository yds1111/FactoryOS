# R4b 配置与模拟试算验收

日期：2026-10-30（Australia/Sydney）。结论范围：**仅配置模型和虚构数据模拟版本；不具备正式计薪、法定扣缴或发薪准入。**已向业务收集城市、社保/公积金属地、用工制度、计薪规则与税务计算样例，当前未收到确认，不能以测试中的虚构参数替代。

## 已实现

复用Employee、User、Department、Role、EmploymentAssignment、统一会话和敏感授权。新增9张专用表：PayrollPeriod、PayrollRuleVersion、PayrollStatutoryConfig、PayrollRun、PayrollLine、PayrollComponent、PayrollSource、PayrollApprovalHistory、PayrollMutation。预留原WorkReport/QualityRecord真实外键，当前不允许导入正式来源。

中文手机友好`/payroll`提供期间/规则版本配置、批次分页查询、员工行和显式计薪项目、试算、复核、模拟批准、封存、本人模拟工资条和独立授权JSON导出。月薪、计时、计件、加班、津贴、奖金、扣款均按明确数量及单价计算；不猜月薪分母或加班倍率。新批次调整必须关联本人已封存项目。

Decimal逐项HALF_UP到2位；单位缴费独立于个人扣款。配置或基数缺失明确“未计入”；个税只是有说明的人工模拟金额，不声称实现累计预扣。缺少历史任职证据标记未知，模拟不回填任职。不同部门的明细、本人查询、审批动作和导出均由后端验证。

编制、独立复核、独立模拟批准分离，封存后不可修改。规则版本、来源和审批历史只追加；来源唯一、revision、请求HMAC及同事务审计防止重复/并发。数据库CHECK只允许SIMULATION、UNCONFIRMED和SIM:来源键；模拟批准不建立财务候选，不扣库存，不消耗真实生产计薪事实，不调用银行或正式凭证。

## 迁移与保护

新增迁移：`202610300001_payroll_simulation`、`202610300002_payroll_simulation_guards`、`202610300003_payroll_snapshot_integrity`、`202610300004_payroll_trigger_record_scope`。最后一项通过追加迁移修正跨表触发器的NEW字段访问，没有修改任何已应用迁移。

执行前核对R0加密备份及原6迁移摘要，仅在新建本机 `_test` 集群恢复：42迁移/124表R4a基线加入虚构私密侧表和劳动合同，导出备份，在另一个临时数据库恢复，逐行核对后应用新增迁移；旧记录、附件长度/SHA-256及目录增量核对通过。另执行39迁移/117表带库存事实的恢复升级和6迁移/33表旧基线保护。原开发库、演示库和真实数据未访问或改写。

46迁移空库安装及checksum通过，PG18.4，`sourceDatabaseAccessed:false`。当前专项/预览证据：`work/inventory-test-1793282939078/result.json`；人事/薪酬/升级/空库/附件均PASS，其他领域在该focused执行中为NOT_RUN，不将其称全量结果。该目录`payroll-upgrade-proof.json`记录独立备份SHA-256和124表恢复证明。

## 实际命令与结果

| 命令 | 本轮结果/日志 |
| --- | --- |
| `pnpm db:validate` | Prisma有效，work/payroll-schema-final.log；不连接或迁移原库 |
| `pnpm lint` | 通过，work/payroll-lint-final.log |
| `pnpm typecheck` | 通过，work/payroll-typecheck-final.log |
| `pnpm build`，FACTORYOS_VALIDATION_BUILD=1，FACTORYOS_API_INTERNAL_ORIGIN=http://127.0.0.1:3313 | API/Web构建通过，work/payroll-build-final.log；最后补充API警告的构建见work/payroll-api-build-final.log |
| `pnpm test:payroll-focused` | 人事13项、薪资14项通过，0失败/跳过，work/payroll-final-security.log |
| `pnpm test:payroll` | R1–R3及R4a/b联合166项通过，0失败/跳过且正常退出，work/payroll-full-verified.log |
| `pnpm test:security` | 16项通过，work/payroll-security-final.log |
| `pnpm test:master` | 16项通过，work/payroll-master-final.log |
| `pnpm test:workflow` | 23项通过，work/payroll-workflow-final.log |
| `pnpm test:recovery` | 12项通过，work/payroll-recovery-final.log |
| `pnpm test:plm` | 14项通过，work/payroll-plm-final.log |
| `pnpm test:r0` | 7项通过，work/payroll-r0-final.log |
| `node scripts/payroll-preview-smoke.mjs` | 4页面、就绪及薪资未登录拦截通过，work/payroll-http-final.log |
| `node scripts/payroll-session-smoke.mjs`，PAYROLL_PREVIEW_DIR指向上述目录 | 管理员拒绝、主管编制范围、员工本人范围、财务范围、首次改密/退出通过，work/payroll-session-final.log |

薪资14项结果包含1个父测试和13个子场景，涵盖未登录/默认管理员拒绝、显式双人授权、部门范围、Decimal金额、复算摘要一致、幂等、来源重复及并发、独立审批与封存、本人仅见封存条目、导出额外权限、新批次调整、SQL不可变保护、计算故障整体回滚、缺少税费不猜测、并发复核、权限撤销及禁用账号。测试采用真实隔离PostgreSQL，不是内存替身。

全量结果为`work/inventory-test-1793282341352/result.json`：payroll、personnel、quality、outsource、counts、procurement、production、delivery、incoming、upgrade、emptyInstall、integration、checksums、attachments全部PASS；46迁移，PG18.4，`sourceDatabaseAccessed:false`。联合166项加旧模块88项，合计254个Node测试结果（17个父测试、237个子测试），0失败/跳过；focused/预览重复执行不重复计数。此后对Decimal运算精度及工资调整来源读取授权补充加固，受影响的人事/薪酬专项单独重跑，见work/payroll-final-security.log；不把先前全量运行冒称为这些补充的全量重跑。

当前待跟踪文件扫描278个路径，未发现凭据模式、私钥或不应进入Git的环境/备份/构建目录；Git忽略work私有凭据，未提交或推送。模式扫描不能证明不存在所有个人信息，本轮只用标明虚构的数据。`git diff --check`通过，5份相关文档68个本地链接有效。

最终加固的专项work/payroll-final-security.log：人事13项、薪资14项均通过并正常停机；金额边界使用BigInt精确参考核对Decimal乘法，调整来源增加独立读取范围拒绝断言。更新后预览work/inventory-test-1793282939078/result.json仍为46迁移、payroll/personnel/checksums/upgrade/attachments PASS；最新HTTP及会话日志也已重新执行通过。

保留初次失败日志：模块import位置造成运行错误、跨表触发器字段作用域错误、Prisma嵌套disconnect造成多次更新与revision保护冲突、故障探针的SQL美元引号错误。分别修正import位置、追加修正迁移、直接单次外键更新及测试夹具后重跑；没有为使测试通过放宽不可变/职责分离约束。

首轮联合功能测试全部通过，但清理阶段超过脚本15秒等待，导致命令返回1；确认该独立集群随后已正常停止。将受控fast停机等待增至60秒后重跑，work/payroll-full-verified.log以“server stopped”结束，命令退出0。没有强杀其他服务、删除数据或以关闭安全检查解决。

## 人工验收

1. 仓库根目录PowerShell执行README所列构建和`pnpm preview:payroll`。访问`http://127.0.0.1:3311/payroll`，在`/organization`登录。
2. 当次凭据仅保存在启动日志指定的work私有文件。当前为`work/inventory-test-1793282939078/preview-credentials.json`；不要复制到Git。demo.admin无薪资权限；demo.supervisor为显式授权模拟编制，demo.quality为独立复核，demo.finance为模拟批准/封存/导出，demo.employee仅看本人封存模拟工资条。
3. 新建未确认规则和期间，未知缴费配置留空；创建批次，加入授权部门员工和明确项目。试算后核对项目、费用和缺项警告，退回后重算摘要一致。
4. 编制人提交但不能自审；换复核账号，再由第三人模拟批准、封存。员工登录只见本人；管理员不能直接访问明细或导出。
5. 新批次选择同员工原封存项目进行调整；重复SIM来源拒绝，原工资不改变。任何“正式批准/付款”均不可执行。

## 阻塞与下一阶段

- **业务确认未取得**：城市/属地、工时与月薪折算、计件资格、加班、扣款、分险种和累计个税样例仍待HR/财务确认。配置文本不是确认凭据。
- 正式考勤来源、合格生产计薪事实和返工/跨期更正尚未接入；当前计件只为SIM:虚构项目，不支持真实生产计件导入。
- 社保只提供显式合计模拟参数，未实现各险种法定规则；个税没有自动累计计算。不得用于正式申报/发薪。
- 正式一次性PayrollFinancialSource、凭证、资金支付及银行核销未实现。当前全部模拟，不将批准等同于已付款。
- 草稿项目暂不编辑/删除，错误输入取消模拟批次后新建并保留来源审计；正式期间重叠、封账与受控更正制度待确认。
- 延续R4a敏感账号保护：已授薪资敏感权限的人员办理调动/离职前，须经原双人流程撤销敏感授权；不能由普通HR操作隐式覆盖。当前包括显式payroll.self授权，这一交接边界需正式启用前复核。
- 薪资数据库原文存储，字段加密/密钥轮换和运维隔离未完成；正式个人数据使用前需确认备份访问、留存及恢复制度。本轮只用虚构资料。
- 本轮Windows原生环境实测；WSL2、HTTPS、多设备公网部署未实测、不自动部署。
- 页面验证为HTTP页面与同源真实会话检查，尚未执行浏览器逐项点击和手机真机验收；人工步骤不能冒称已自动执行。

下一步先填写[R4b业务确认清单](R4B-PAYROLL-DESIGN.md)，用虚构样例由HR与财务核验，再实施依赖已确认规则的计算与正式财务来源。不能直接删除数据库模拟限制绕过准入。

## 2026-10-30 重复任务复核及业务补充

复用上述已实现的9张薪酬模型、API、中文界面和安全机制，没有重复建模或新增迁移。用户补充“深圳、中山”，其他规则后续加入；两市与计薪/社保/公积金及员工分组的对应关系尚未明确，不推定费率或把任一城市批量赋给员工。已记录到设计、路线及集成文档，正式模式继续关闭。

本轮实际重跑：

- `pnpm lint`、`pnpm typecheck`、`pnpm build`通过，日志分别为work/payroll-recheck-lint.log、payroll-recheck-typecheck.log、payroll-recheck-build.log。构建使用原本机验证配置，不部署公网。
- `pnpm preview:payroll`完成本机独立恢复、46迁移安装/checksum/附件核对，人事13项及薪酬14项通过，0失败/跳过；日志work/payroll-recheck-preview.log。结果为work/inventory-test-1793328032996/result.json，sourceDatabaseAccessed=false，其他领域NOT_RUN。
- `node scripts/payroll-preview-smoke.mjs`通过4页面、数据库就绪、同源代理与未登录拦截；日志work/payroll-recheck-http.log。
- `node scripts/payroll-session-smoke.mjs`使用本次PAYROLL_PREVIEW_DIR，管理员拒绝、主管/财务范围、员工仅本人、首次改密和退出撤权均通过；日志work/payroll-recheck-session.log。

未改动业务代码，不重复全量254项历史回归；上节全量结果仍为历史验证，本轮27项不能重复加入总数。旧数据库未修改，本轮只向新建虚构隔离库安装既有迁移。更新后的预览仍为http://127.0.0.1:3311/payroll；当前私有验收账号文件为work/inventory-test-1793328032996/preview-credentials.json，替代前文已停止的预览。

完整业务确认仍是正式启用前提：城市对应关系、用工/工时、月薪与计时计件规则、加班补扣、各险种/公积金和累计个税核验样例。其余按用户要求后续补充，本轮不以模拟批准生成财务来源或银行付款。
