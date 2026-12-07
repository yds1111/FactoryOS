# R4a 人事基础验收

日期：2026-10-29。仅对本轮授权的本机虚构隔离PostgreSQL验证，原开发库、演示库及真实数据没有迁移或改写。本报告的“通过”不代表生产上线批准。

## 交付范围

- 复用Employee/User/Department/Position/Role和现有会话、授权、附件；新增7个人事专用实体及私有合同附件关联。
- 入职、转正、调部门/岗位、晋升和离职事件：草稿、提交、独立审核、生效、受阻和取消；服务端校验revision、幂等及组织范围。
- 追加不可变EmploymentAssignment历史；生效更新当前员工投影，不改历史订单、报工和原部门事实。未知历史不补造。新事件不得倒填，同员工同日只允许一个任职事实。
- 证件/家庭联系、银行信息分别读写与导出；普通员工目录和自助响应不带这些资料。HR、合同下载、银行资料均显式授权；内置管理员和老板不自动获得新增权限。
- 合同签署、续签关联、独立审核和到期/逾期工作台；复用私有PDF/PNG/JPEG附件内容校验与5MB上限，提交后冻结附件。
- 离职同事务禁用账号、撤销会话和密码重置凭据，生成原业务部门交接记录；接收、提交证据、独立验证分离。
- 中文手机友好`/personnel`：员工自助、员工查询/详情、任职事件、私密资料、合同、提醒及交接。返回首页和当前位置沿用统一导航。

## 数据库安全证据

新增且仅新增：

1. `202610290017_personnel_core`
2. `202610290018_personnel_guards`
3. `202610290019_personnel_scope_integrity`

42个迁移的空库安装、已应用SQL checksum、独立恢复升级、旧记录和附件核对通过。人事升级专用演练先安装39迁移基线，准备117张表及既有库存/单据，再备份至独立临时数据库、恢复、应用新增迁移、逐行比较。历史附件归属CHECK扩展保留旧分支，不编辑已应用SQL。

沿用已验证R0备份SHA-256：`f676c68dff81bf7d875b90e84839dfdb6c64f410b38b85029c14841e410440f8`。隔离脚本验证环境标识及恢复证据后才执行；结果明确`sourceDatabaseAccessed:false`。不使用reset、db push或清空原数据。测试集群及证据留在被Git忽略的work目录。

本轮专项/预览结果：`work/inventory-test-1793262122906/result.json`，42迁移、PG18.4、personnel/upgrade/emptyInstall/checksums/attachments均PASS；该focused执行的其他领域为NOT_RUN，不把它计入全量回归。

## 实际执行和证据

| 命令 | 结果与日志 |
| --- | --- |
| `pnpm lint` | 通过，work/personnel-lint-final.log |
| `pnpm typecheck` | 通过，work/personnel-typecheck-final.log |
| `pnpm build`（FACTORYOS_VALIDATION_BUILD=1，同源后端3313） | API及Web构建通过，work/personnel-build-final.log |
| `pnpm db:validate` | Prisma有效，work/personnel-schema-final.log；不执行迁移 |
| `pnpm test:personnel-focused` | 13项通过，0失败/跳过，work/personnel-focused-final.log |
| `pnpm test:personnel` | R1核心14、单据15、盘点13、采购13、来料18、交付17、生产13、外协14、质量22、人事13，共152项通过，0失败/跳过，work/personnel-full-final.log |
| `pnpm test:security` | 16项通过，work/personnel-security-final.log |
| `pnpm test:master` | 16项通过，work/personnel-master-final.log |
| `pnpm test:workflow` | 23项通过，work/personnel-workflow-final.log |
| `pnpm test:recovery` | 12项通过，work/personnel-recovery-final.log |
| `pnpm test:plm` | 14项通过，work/personnel-plm-final.log |
| `pnpm test:r0` | 7项通过，work/personnel-r0-final.log |
| `node scripts/personnel-preview-smoke.mjs` | 4页面、就绪/同源代理、7个未登录接口拦截通过，work/personnel-http-final.log |
| `node scripts/personnel-session-smoke.mjs`（PERSONNEL_PREVIEW_DIR指向上述私有目录） | 管理员自助允许/HR拒绝、已授权虚构主管HR查询允许、首次改密、退出撤权通过，work/personnel-session-final.log |

所有数据库业务测试均使用独立真实PostgreSQL，不用内存替身。专项覆盖敏感字段分离、默认管理员拒绝、跨部门拒绝、导出额外权限、审批职责分离、未来生效、历史不可变、离职撤权、交接、合同附件、并发审批与注入审计故障后的事务回滚/重试。通过的13项含1个父测试和12个子场景，不称13个独立完整流程。

最终全量证据为`work/inventory-test-1793261936061/result.json`：personnel、quality、outsource、counts、procurement、production、delivery、incoming、upgrade、emptyInstall、integration、checksums、attachments全部PASS，42迁移，PG18.4，`sourceDatabaseAccessed:false`。152项领域测试加88项旧模块回归合计240个Node测试结果，包含16个父测试与224个子测试；focused及预览的重复执行不再重复计数。

Git待跟踪文件扫描263个路径，未发现凭据模式、私钥或不应跟踪的环境/备份/构建目录；私有预览凭据经`git check-ignore`确认忽略，未提交或推送。`git diff --check`通过。模式扫描不能代替生产敏感数据审查，测试只使用明确虚构资料。

初次测试夹具存在任务类型/编号/字段错误，修正后重跑；初次预览真实会话冒烟受自动化遗留登录限流返回429。仅修改白名单虚构预览初始化脚本，启动时重置该新建测试库的限流窗口并留审计，运行时登录限流没有放宽。重新启动后的上述会话检查通过。保留中间日志，不把失败记录抹去。

## 人工验收

PowerShell在仓库根目录：`pnpm preview:personnel`。访问`http://127.0.0.1:3311/personnel`，在`/organization`登录；当次私有凭据路径由启动日志给出。当前虚构预览凭据为`work/inventory-test-1793262122906/preview-credentials.json`，不要复制到Git、工单或公开消息。demo.admin仅自助，demo.supervisor为测试中显式授予的HR制单角色，demo.quality为独立审核角色；demo.employee是已离职测试样本，不能登录是预期结果。

1. 管理员进入人事页只见自助；直接调用HR、私密和合同接口拒绝。
2. 授权主管查询员工，查看任职历史和合同提醒；合同审核使用另一授权账号，不能自审。
3. 对没有敏感权限的虚构员工建立未来调动，批准后日期前不改变归属；生效日首个API请求先处理到期事实并撤销旧会话，再重新登录核对。HTTP不能伪造当前日期。
4. 离职后验证旧Cookie及密码重置凭据失效；历史报工仍在。交接由原业务部门接收、提交证据，另一人核验。
5. 上传合法合同附件，提交后不能覆盖；没有专用下载授权或对象范围的账号被拒绝。

## 已知限制与后续

- 生效使用每次API请求前的受控执行，无独立常驻定时worker；无访问时不主动发送通知。日期一到的首次请求先执行撤权，不能先放行旧会话。
- 交接记录完成不等于原业务工序/任务已经转派或完工；原模块受控调整仍需人工处理。运行中工序自动换人、跨部门接收不在本包。
- 资料为独立表和严格应用权限，当前没有字段加密/密钥轮换；数据库管理员仍能访问原文。真实人事上线前须确认加密、运维权限、留存/删除、备份访问及恢复制度。
- 提醒为工作台列表，不发外部消息；合同每个原版本只关联一个续签，取消续签后需要受控更正方案，不能直接覆盖历史。
- 不包含考勤、排班、请假、加班、招聘、工资、社保、个税及外部电子签名。不能把人事基础通过称为整个HRM或R4全部完成。
- 正式/原开发库部署须另行确认环境、最新备份与恢复、迁移影响及授权；本轮不自动上线或开放公网。

设计边界见[R4a人事设计](R4A-PERSONNEL-DESIGN.md)。
