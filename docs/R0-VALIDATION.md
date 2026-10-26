# FactoryOS R0 基础验收

报告日期：2026-10-27（用户所在Australia/Sydney）；本轮验证跨2026-10-26—27。业务时区仍为Asia/Shanghai。结论：**本机虚构演示/隔离测试基线通过；R1可进入隔离环境实施准备，尚不允许把库存审阅稿直接部署至现有库或正式使用。**

## 1. 范围及既有成果复核

已读取AGENTS.md、升级路线、数据集成设计、CN本地化、远程访问及R1库存规格。保留已合格设计，仅补状态说明。沿用现有monorepo、IAM、客商、ProductVersion、订单/工单、工作台与PLM，没有创建库存业务接口、页面或正式迁移。

本轮未改Prisma Schema或六个已应用迁移，未改演示库的业务行、授权、日期、产品版本、工单或BOM。测试数据只写新建临时集群；无reset、db push、清库、公开服务或远端推送。

## 2. Git与秘密检查

- 起始分支master；原基线提交`6f770486c79115c04bc3a24e7fe83b76ae49ee8c`，一个历史提交，无远端。
- 起始存在上一轮敏感权限代码及CN设计未提交成果，本轮在其上增量完成，未覆盖其他工作。
- `.env`、`.env.demo`、work、backups、私钥、数据库文件、构建产物均忽略；新增`.next-validation/`用于与本地演示分离的构建验证。
- `node scripts/audit-repository.mjs`扫描拟提交文本及全部历史文本，检查私钥、令牌、常见个人号码、含凭据连接串，并在内存中比对实际本机数据库密码。输出只有文件/规则，秘密不打印。人工复核种子使用虚构名称及随机凭据，未提交凭据JSON或备份。规则扫描不构成“绝无任何隐私”的数学保证。
- 本轮代码及报告以本地验收提交保存，准确ID见最终交付及`git log -1`；报告不写自身提交哈希，避免修改报告导致哈希失效。恢复代码应检出基线到独立目录，不在已有未提交工作上执行hard reset。

## 3. 环境身份与操作边界

| 环境 | 脱敏连接/标识 | 实际证据及处理 |
| --- | --- | --- |
| 默认开发 | `.env`，127.0.0.1:5432/factoryos_dev；旧文件缺APP_ENV | 只读连接探测不可达，不启动、不迁移、不备份该未知状态实例；新生成环境默认APP_ENV=development |
| 当前演示 | `.env.demo`，127.0.0.1:55432/factoryos_demo_test；APP_ENV=test、NODE_ENV=development | PostgreSQL18.4、实际库名/端口/listen_addresses核对成功；9个demo账号及test.fixtures审计标识，与虚构种子一致 |
| 集成测试 | 每次新work目录、随机端口和随机密码，factoryos_*_test | APP_ENV=test、NODE_ENV=test；脚本不用调用者DATABASE_URL，绑定127.0.0.1；完成后正常停库，文件保留 |
| 恢复演练 | 独立集群，127.0.0.1:62610，factoryos_r0_restore_test与factoryos_r0_schema_test | 仅新目标执行restore及六迁移安装；完成后停止，不与演示共用库/数据目录 |

备份脚本固定校验演示源地址、库名、APP_ENV、NODE_ENV、服务器实际身份与虚构种子标识；任何不符立即停止。不要通过修改条件让它指向真实环境。演示的APP_ENV=test仅代表允许虚构种子，不代表可随意重置：已有库仍不得重新seed。

## 4. 迁移及实际结构证据

6个迁移全部finished，未回滚，磁盘SHA-256与_prisma_migrations.checksum逐一相同：

| 迁移 | SHA-256 |
| --- | --- |
| 202610200001_iam | 14888d9118437f8f8c8c93c67f46dcb248a76b45ce5489ea7b1a9e407e1f7d51 |
| 202610210001_master | 317b80b481675f271b94c328c83c5348773e6bc8976b9a269f42d1ec489ae8cf |
| 202610210002_business | 8da31e88ad6ce377bede33c340de1980029ddc7488de168e425bf92ba3a9f51f |
| 202610220001_workplace | 35d2e3b942941702a42d0dd071778808f1b1c557556d9c55a06cc3a9bd07abde |
| 202610220002_account_recovery | 08ebbab92bc6aba57522b795e277ba684915b0b36c3a75e53f0c58072b7c321b |
| 202610230001_plm | 7fb487a2491cf3dc6d59cc3b7bef574965171d97e582deab4565dd72932b500f |

不仅检查迁移表：独立空库执行原六迁移后，对比列/类型/默认值/空值性/精度、约束、索引、触发器、函数及枚举，结果与源库一致。结构摘要`d8fc9d333ca759641809aece491806d1c291395d726a2a8eac3d11870819fc78`。

恢复初次比对发现EmployeeTask_values_check经pg_dump解析后将关联AND括号展开；逐项确认是同一布尔表达式，只对该精确前缀作规范化，未删除约束或普遍忽略括号。重新演练通过。最初身份校验也因inet文本附带网络掩码而安全中止，改用host(inet_server_addr())核对纯地址；没有放宽目标限制。

## 5. 备份恢复结果

执行`node scripts/validate-r0-backup.mjs`：源连接REPEATABLE READ READ ONLY，导出一致快照；pg_dump读取同一snapshot，避免备份与核对数据时点漂移。备份AES-256-GCM加密，密钥和加密文件分别保存在不同目录，Windows ACL限当前用户；解密后对完整dump SHA-256核验，再通过pg_restore单事务、遇错停止恢复到全新库。不使用--clean或覆盖源库。

源及恢复目标共33张表（含迁移表），逐表所有行的规范JSON摘要和数量一致。关键数量：User9、Employee9、Customer1、Supplier1、Product3、ProductVersion3、BusinessDocument2、DocumentLine1、WorkReport1、RdProject2、BomRevision2、BomLine2、BomSubstitute1、AuditLog47。普通Attachment为0，不能宣称验证了非空普通附件恢复；PlmFile有2份，逐份验证字节长度及SHA-256，均通过。其他接口测试另覆盖普通附件上传下载与权限。

本次成功演练产物（均被Git忽略）：

- 加密备份：`backups/r0-1793014724650/demo.dump.aesgcm`。
- 加密文件SHA-256：`f676c68dff81bf7d875b90e84839dfdb6c64f410b38b85029c14841e410440f8`。
- 原dump SHA-256：`f9c56e3019c2f8f263a98feceeaf4496717209c2618b11cca85cfef9e488ecd9`。
- 密钥及本次证据位于私有`work/r0-restore-1793014724650/`，不在文档展示密钥。成功演练的明文临时dump已删除。
- 逐表计数及摘要：`work/r0-backup-latest.json`与上述目录的result.json。临时集群已关闭。

本机原未提供pg_dump；从[PostgreSQL官方Windows下载入口](https://www.postgresql.org/download/windows/)所指向EDB取得18.6工具压缩包，仅提取work目录内客户端，不安装系统服务。下载包SHA-256为`e2246ba91d22345bc3d017586c09ede52d9df180b1eeb480f050445f1cad84e2`（本地计算，不冒充厂商签名校验）。源/目标服务器均18.4，本轮没有验证PG17或WSL2。备份与密钥仍在同一电脑，**这不是异机灾备**；正式使用前需独立密钥托管、境内离机备份、轮换及恢复责任人。

## 6. 敏感权限与审批边界

实现文件：iam/sensitive-policy.ts、sensitive-grants.ts、policy.ts、org.service.ts、recovery.service.ts、admin-recovery.ts及cli/sensitive-access.ts。

- HR私密读写/员工银行信息读取、薪资读取/编制/复核/导出、资金支付、正式会计过账共9项显式白名单；hr/payroll/finance整个前缀保留，未知权限默认拒绝。
- ADMIN初始化仅明确旧组织权限，再复用各现有模块授权表，不取全部权限；内置角色即使数据库误挂敏感权限，也在scopeFor拒绝。普通自定义角色也不能绕过，只有绑定目标用户的专用SENSITIVE角色生效。
- 普通角色创建/修改、分配角色、员工调动/重新启用不能扩大敏感授权。账号仍可紧急停用，立即撤会话。
- 服务器CLI要求显式DATABASE_URL、确认参数、白名单权限、范围、唯一审批编号；实际验证启用且完成初次改密的ADMIN操作人和BOSS审批人密码。审批人必须在服务器SENSITIVE_APPROVER_IDS信任名单内，名单默认空，不能由网页配置；操作人/审批人不能同人，受益人不能审批本人。
- API与CLI必须使用相同受保护审批人配置；先部署保护API再开放CLI授权。技术管理员不能在网页中改审批人角色或重置其密码。服务器/数据库超级权限仍是独立运维信任边界，不能声称RBAC防御操作系统管理员。
- 全局安全锁、授权/撤销/会话及重置令牌失效/审计同事务；同审批编号重试不重复处理，改内容拒绝；薪资编制与复核不能同人。审计只有身份ID、权限、范围、审批引用，不含双方密码。
- 敏感账号密码重置必须先受控撤权，身份核实后重置，再重新审批。配置为审批人的账号走受控运维身份恢复，不允许普通管理员重置；历史重置令牌消费时也复查保护状态。本人凭当前密码改密仍可用。

这里只交付授权基础，没有HR/薪资/财务业务接口、敏感字段页面、在线审批中心或MFA。尚未给演示或正式用户授予敏感权限。CLI是过渡期服务器受控操作，不能让技术人员收集员工密码；双人凭据应由本人分别在受控会话安全注入，不写命令历史、文件或群聊，正式阶段应以独立审批会话/MFA替代。

## 7. 中国大陆新业务默认值及历史兼容

共享BUSINESS_DEFAULTS定义CNY、Asia/Shanghai、zh-CN；/auth/me返回非敏感businessConfig。前后端工作台使用同一上海业务日函数；启动时若环境显式设置不同币种/时区则拒绝，避免客户端与服务器分叉。新.env示例与env:init包含确认值。单公司配置为R0固定基线，不宣称已经实现CompanySettingsVersion数据库模块。

已测试UTC 15:59:59→16:00:00跨上海日期及冬季样例。未UPDATE任何历史日期或金额；旧TIMESTAMP、PLM生效日/批准事实、工单产品/BOM引用保持原语义。PLM旧UTC判定的版本化切换仍须单独设计和边界测试，不能用本次工作台默认日修复宣称全系统历史时间已迁移。

## 8. R1设计审阅结论

Warehouse、Location、Lot、InventoryDocument、InventoryLine、StockMovement、StockBalance、StockReservation在设计上复用ProductVersion/Customer/Supplier/Department/User及BusinessDocument/DocumentLine外键，未改变旧产品、工单、BOM模型。客户来料通过非空StockOwner维度隔离；工单继续固定产品/BOM版本，遗留无BOM工单保持未知；库存不是工单完成数量的直接复制。

`docs/drafts/R1-INVENTORY.sql.review`有主动异常及ROLLBACK保护，未执行。它明确缺少辅助实体、单位映射FK、不可变触发器、来源类型/累计量/跨行检查和完整索引，**不是可部署迁移**。R1需要补齐这些内容，并落实25个场景；先在隔离库演练，不能直接给现有库运行草稿。

## 9. 实际测试与命令

| 命令 | 实际结果 |
| --- | --- |
| pnpm lint | 退出0 |
| pnpm typecheck | 退出0，shared/api/web通过 |
| pnpm build（FACTORYOS_VALIDATION_BUILD=1） | 退出0，shared/api通过、Web13个静态输出完成 |
| pnpm test | 退出0；shared2、API健康1通过；6个DB套件和1个Web条件套件跳过，不计为通过 |
| node scripts/test-security.mjs | 16通过，0跳过 |
| node scripts/test-security.mjs --master | 16通过，0跳过 |
| node scripts/test-security.mjs --workflow | 23通过，0跳过 |
| node scripts/test-security.mjs --recovery | 12通过，0跳过 |
| node scripts/test-security.mjs --plm | 14通过，0跳过 |
| pnpm test:r0 | 7通过，0跳过（含父测试；覆盖并发防重、禁用、初始改密、撤权及密码恢复旁路） |
| node scripts/validate-r0-backup.mjs | 退出0，6迁移、33表、2研发文件核对通过 |
| node work/r0-web-smoke.mjs | 退出0；独立生产构建127.0.0.1:3311上9个页面HTTP200；首页实际断言1通过，0跳过；已停临时服务 |

真实PostgreSQL套件合计88个测试结果（含6个父测试），0失败、0跳过。原有81项回归与新增7项分开记录，不能把普通pnpm test的跳过重复计数。日志在work/r0-*.log。

构建曾因沙箱mkdir EPERM失败，独立输出目录也复现；经自动审批允许后，相同构建在本机成功，不以关闭安全检查或改业务绕过。隔离输出保留避免覆盖正在运行的演示；自动生成next-env.d.ts恢复默认路径，不将验收构建路径固定进项目。

## 10. 未完成项、人工复核及准入

1. 5432开发库不可达、旧APP_ENV缺失：该目标的结构/备份未验收，禁止据此迁移。现有演示及新隔离库结果不替代它。
2. 未验证WSL2/Docker PG17；未配置公网、MFA、真实审批责任人、异机备份或真实财务/库存期初。
3. 原来运行的演示进程未擅自重启；新构建和隔离测试已验证，运行服务更新须安排本机重启。网页HTTP200只证明页面可返回，不等于本轮重新完成手机人工操作验收。
4. 人工验收：在隔离库用虚构账号完成首次改密；普通管理员尝试添加payroll.read应拒绝；按服务器信任名单双人授权后重新登录验证本人/部门范围，撤权后旧会话失效；普通找回不得恢复敏感访问。不得在现有演示库用这些步骤添加未经批准的敏感授权。
5. R1准入：允许继续细化并在明确隔离开发库实施第一个小包；前置确认单位映射、仓库部门、来料产出权属和盘点策略，补齐迁移约束并测试。部署到任何保留数据的环境前，重新核实该环境与恢复点。**本轮未开始库存开发。**

下一条开发指令建议：基于R1-INVENTORY-SPEC，先定稿库存基础及辅助实体的增量迁移和数据库约束，在新建隔离库测试空库安装、旧库升级、权限和数量不变量；保留现有演示库，不自动接入报工入库或订单扣库存。
