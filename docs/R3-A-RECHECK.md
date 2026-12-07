# R3-A 工艺路线与工序生产复核

日期：2026-10-29。本次请求与已交付 R3-A 范围相同，先检查既有代码与证据，再对当前包含 R3-B 的代码进行重跑。不重复创建模型、工单、BOM、员工或权限体系；本轮没有新增应用功能、Schema 或迁移，也没有修改已应用 SQL。

## 九项要求核对

| 要求 | 当前实现与证据 |
| --- | --- |
| 复用工单、报工、BOM及产品版本 | `apps/api/src/production/` 复用 BusinessDocument(WORK_ORDER)、WorkReport/ReportSubmission、BomRevision 和 ProductVersion |
| 路线、步骤、工序与快照 | Prisma 中 RoutingVersion、RoutingStep、ProductionExecution、WorkOrderOperation；下达快照保存产品、数量、单位、批准 BOM 和路线步骤 |
| 固定有效批准版本 | `domain.ts` 的 bindRouting/effectiveBom 校验产品、部门、批准和业务日期；显式选择路线，不将最新版本覆盖历史执行 |
| 领退料与工序状态、返工和报废 | ProductionMaterial/Line、工序 start/pause/resume/finish、FIRST_PASS/REWORK 与独立 scrapQuantity；返工消耗原不良池 |
| 旧报工兼容 | 原 NULL operationId 记录保持旧协议；新报工明确 operationId 和 measurementSource，禁止从旧入口审批工序报工 |
| 不重复计算成品 | 工单 approvedGood 仅末道审核良品；报工、完工入库、检验复核、质量放行分别执行 |
| 库存领退料 | 专用领退料审批过账复用 R1 StockMovement/余额/Outbox；报工审核不隐式扣料或入库 |
| 实际中文界面 | `/production` 的路线、工序看板、手机报工、物料、完工入库和检验；复用首页与当前位置导航 |
| 真实测试 | `apps/api/test/production.integration.test.cjs` 验证10件三道仍10件、并发审核、返工、权限、历史、事务失败回滚等 |

状态、角色、对象范围、会话有效性、CSRF、revision、请求幂等和审计均在后端执行；数量使用 Decimal/十进制字符串，库存基本单位和换算快照沿用 R1，不猜测历史换算。

## 本轮实际执行

| 命令 | 本轮结果 | 日志 |
| --- | --- | --- |
| `pnpm lint` | 通过 | `work/r3-recheck-lint.log` |
| `pnpm typecheck` | 通过 | `work/r3-recheck-typecheck.log` |
| `pnpm build`（验收目录和3313代理配置） | 通过，包含 `/production` | `work/r3-recheck-build.log` |
| `pnpm test:production` | 库存14+15+13、采购13、来料18、交付17、生产13，共103个结果；0失败、0跳过 | `work/r3-recheck-full.log` |
| `pnpm test:security` | 16通过 | `work/r3-recheck-security.log` |
| `pnpm test:master` | 16通过 | `work/r3-recheck-master.log` |
| `pnpm test:workflow` | 23通过 | `work/r3-recheck-workflow.log` |
| `pnpm test:recovery` | 12通过 | `work/r3-recheck-recovery.log` |
| `pnpm test:plm` | 14通过 | `work/r3-recheck-plm.log` |
| `pnpm test:r0` | 7通过 | `work/r3-recheck-r0.log` |

合计 **191个真实数据库测试结果（含13个父测试、178个子测试）**，无失败/跳过；不把定向预览的重复运行再次计数。本轮没有将以前的构建或测试结果算成本轮结果。

第一次构建调用因自动审批服务使用额度不足而未执行，并非构建失败或安全判定；用户继续后重新通过审批，实际构建退出码0。未绕过审批。

## 数据保护及恢复证据

只使用已确认 R0 离线备份和脚本拥有的新建回环 PostgreSQL 18.4 `_test` 集群。原 `.env` 开发库和 `.env.demo` 演示库未写入或迁移；未使用 reset、db push、删表或清空现有数据。

本轮完整结果：`work/inventory-test-1793224930955/result.json`。已应用的 **32个现有迁移** checksum、空库安装、旧库升级、原附件字节与摘要均 PASS，`sourceDatabaseAccessed=false`。外协测试在这条 `test:production` 命令中标为 NOT_RUN，不能算作本轮外协验收。

专项旧基线含21个迁移、89张表及7件已过账库存，经备份→独立库恢复→升级→逐行比对通过，旧 Outbox 未伪造。证据同目录 `r1f-upgrade-result.json`，升级前备份 SHA256：`08d7a683d76b96aa72e015f1bfd9759a50a5f5ace8c6356f93d7b85d5d7dbf14`。另核对 R0 六迁移摘要及33张旧表记录，保留历史未知 BOM 等空值。

## 人工验收

本机 PowerShell，在仓库根目录：

```powershell
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:production
```

预览命令先进行隔离恢复/升级及生产测试，再启动 `http://127.0.0.1:3311/production`。它不会切换旧3000环境，也不是已部署的异地手机服务。随机虚构账号密码在该次输出指定的 `work/.../preview-credentials.json`，首次登录需改密，不使用旧预览密码。

建议步骤：主管编制路线→独立审核→业务页创建含有效 BOM 的工单草稿→生产页显式选路线下达→派工给员工→员工逐道报工→主管审核。每道10件，核对末道总良品为10、库存尚未增加；再单独审核完工入库和检验放行，核对只增加10件库存。领退料另行审批过账，不应随报工审核重复扣减。

本轮新预览已启动：`http://127.0.0.1:3311/production`，日志 `work/r3-recheck-preview.log`；私有随机账号文件为 `work/inventory-test-1793242678326/preview-credentials.json`。管理员、主管、员工、仓库和质检可分角色验收，首次登录需要改密，不抄录密码到文档或 Git。

已执行 `pnpm test:production-http`，首页、生产、业务、员工工作台、库存及登录入口六个页面 HTTP200；数据库就绪、同源代理及四个生产接口未登录401通过，见 `work/r3-recheck-http.log`。设置 `WEB_TEST_URL=http://127.0.0.1:3311` 后执行 Web 测试，1通过、0跳过，见 `work/r3-recheck-web.log`。这些检查不等于全部表单交互验收。

真实手机、平板、WSL2/Docker和登录后的完整浏览器表单操作仍未实测。对当前保留的预览使用本次新凭据路径；历史验收文件中的旧预览不应继续当作运行状态。

## 保留边界

当前为串行整批转序、每执行单一次完整末道入库。并行工序、部分完工入库、运行中换人、批准报工更正、设备主数据、完整抽样检验及成品复验仍未实现。旧入口无路线时保留工单级报工，不代表全部工单强制转换；报废为生产损失事实，不自动二次扣库存，不自动计薪或记成本。

历史 R3-A 原始验收见 [R3-A-VALIDATION](R3-A-VALIDATION.md)，实现口径见 [生产设计](R3-PRODUCTION-DESIGN.md)。本次复核不扩大该功能范围，不宣称整个 R3 或正式部署完成。
