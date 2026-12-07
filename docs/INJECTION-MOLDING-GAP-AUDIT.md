# FactoryOS 注塑工厂专项差距审计

最近复核为 **2026-12-07（Australia/Sydney）**。本轮重新检查当前代码、223 个 Prisma 模型、70 份迁移、接口声明、页面、测试代码及保存的真实数据库证据。下文 12 项判定未发生变化。当前开发库、演示库和本机预览均未连接成功，当前运行环境的端到端验收仍待进行。运行中数据库和权限用例的历史通过结果在文中单独标注。

首轮审计日期为 2026-11-16。按用户给出的 12 条要求逐项核对，基线为本地 HEAD `c089d2b` 及现有工作树。工作树包含后续 R1–R8 实现与既有改动，提交 ID 只用于定位基线。以 Prisma、已写 SQL、NestJS 路由与服务、Next.js 页面、测试及实际 PostgreSQL 证据判定；规划文字和相似能力不计为注塑功能。复用边界依据 [开发规定](../AGENTS.md)、[ERP 模块地图](erp-full-module-map.md)、[数据集成设计](data-integration-design.md)。

## 结论与计分

12 项等权。**完整覆盖率为 1 ÷ 12 = 8.3%**。其中已实现 1 项、部分实现 3 项、未实现 6 项、存在风险 2 项。若只衡量可复用基础，部分实现按 0.5 分、已实现按 1 分，其余为 0 分，即 `(1 + 3 × 0.5) ÷ 12 = 20.8%`。20.8% 用于估算已有基础，专项验收采用 8.3%。两项端到端核心需求均未通过。

「已实现」要求现有能力覆盖本项且有测试或数据库证据。「部分实现」表示已交付本项中的一部分。「未实现」表示缺少本项要求的业务模型和办理链路。「存在风险」表示已有通用入口可被误用，但本项的专项完整性或现场选版控制缺失，也按未通过计。

## 逐项核查

| # | 核查项和判定 | 数据库、API 与页面 | 权限、状态机与验证结果 |
| --- | --- | --- | --- |
| 1 | **部分实现**　注塑机设备档案、参数和维护 | `WorkCenter`、`Equipment`、`EquipmentInspection`、`EquipmentFault`。设备有编号、名称、型号、工作中心、投用日和点检间隔。`GET /equipment/machines[/:id]`，`POST /equipment/machines/:id/inspect`、`/fault`，`POST /equipment/faults/:id/:action`；页面 `/equipment` 有设备台账、点检、维修及停机。无注塑机类型及锁模力、螺杆、模板等专有能力字段，也无版本化技术资料。见 [设备路由](../apps/api/src/equipment/equipment.module.ts)、[设备页面](../apps/web/app/equipment/page.tsx)。 | `equipment.read/manage/inspect/repair/verify` 与部门范围。设备在用、停用；故障由登记、维修、待验证到独立复机。数据库 FK、CHECK、点检保护和故障门禁已见。R7-D 有 4 项真实数据库测试通过，涵盖并发故障、独立复机、权限和停机；专项能力无测试。 |
| 2 | **未实现**　模具档案、产品关联及机台适配 | 未找到 `Mold` 或等效实体、产品版与模具多对多、模具与设备多对多适配。`ProductVersion` 与 `Equipment` 是独立档案，路线 `workCenter` 是文本。`/master`、`/equipment` 和 `/production` 无此联办表单或专用 API。见 [模型](../apps/api/prisma/schema.prisma)、[路线表单](../apps/web/app/production/page.tsx)。 | 原有产品和设备各自鉴权，无模具权限或审批、检修/禁用适配规则。归档结构无专表；无专项真实数据库用例。 |
| 3 | **未实现**　温度、压力、速度、时间、位置、干燥条件 | `RoutingStep.instructions` 与工序快照是说明文本。`GET /production/routes`、`POST /production/routes` 与 `/production` 办理通用工序，无参数定义、单位、阶段/区段、目标与范围字段。质量规范的检验项目服务于质检，可记录检查要求，缺少注塑配方设定值的业务语义。见 [生产路由](../apps/api/src/production/production.module.ts)、[质量路由](../apps/api/src/quality/quality.module.ts)。 | `production.read/routing.write` 保护路线，`quality.*` 保护检验。未见参数级权限、校验或数据库测试；R3 测过工序与质量门禁。 |
| 4 | **未实现**　产品×模具×注塑机工艺配方 | `RoutingVersion` 关联 `ProductVersion`；没有模具和实际设备 FK，也无三元组合的配方实体、唯一规则与作用域检索。`/production` 的路线选择器及 API 只处理批准有效路线。见 [生产服务](../apps/api/src/production/production.service.ts)、[模型](../apps/api/prisma/schema.prisma)。 | 已有路线权限与生效期校验。未见组合匹配、选错机台拒绝或替代审批；真实数据库只证明路线与产品匹配。 |
| 5 | **未实现**　工艺配方版本、审批、发布、作废与历史 | `BomRevision`、`RoutingVersion` 有版本、批准、生效及冻结保护。`POST /plm/designs/:id/status`、`POST /production/routes/:id/approve`、`/plm` 和 `/production` 办理原流程。无配方版本实体、发布/撤回记录、配方历史接口和页面。见 [PLM 路由](../apps/api/src/plm/plm.controller.ts)、[生产路由](../apps/api/src/production/production.module.ts)。 | PLM 及路线的独立审批、历史冻结和范围校验已测试。现有测试无配方本身或作废版本切换验证。 |
| 6 | **存在风险**　机器导出文件原样储存和下载 | `PlmFile`、`Attachment` 保存原名字、MIME、大小、`sha256`、原始字节。PLM 用 `POST /plm/designs/:id/files` 上传，`GET /plm/designs/:id/files/:fileId` 下载；基础档案对应 `/master/products/:id/attachments` 和 `/master/products/:id/attachments/:fileId`。统一校验上限 5 MiB，白名单为 PDF、PNG、JPEG；无控制器原生格式清单、机器/配方关联和隔离审批。见 [附件校验](../apps/api/src/master/file-validation.ts)。 | 范围、类型与下载已测，R7-E 归档两份 `PlmFile` 的原字节、长度及 SHA-256 复核均匹配。厂商原格式和来源链无专项测试；将参数抄到 PDF 或把原文件改扩展名会丢失原件证据或被校验拒绝。 |
| 7 | **已实现**　产品图纸、BOM 与技术附件 | 产品/产品版本、`BomRevision`/`BomLine`/`BomSubstitute`、`PlmFile` 和 `Attachment`。`GET /master/products/:id/versions` 与产品附件接口；`GET /plm/designs/:id`、`/history`、图纸上传下载；页面 `/master` 和 `/plm`。技术附件适用既有白名单，未知厂商原件见第 6 项。见 [基础档案路由](../apps/api/src/master/master.controller.ts)、[PLM 页面](../apps/web/app/plm/page.tsx)。 | PLM 部门与对象权限；草稿、提交、退回、批准和日期选择；批准后 SQL 冻结，工单固定引用。隔离 PostgreSQL PLM 16 项通过，含文件类型、下载权限、独立审批、并发生效与历史不覆盖。 |
| 8 | **部分实现**　SOP 分类、上传、预览、审批、版本、搜索 | 能通过 `/master` 或 `/plm` 上传受控附件，PLM 文件可标文档编号与版本。`GET /oa/files?kind=products&sourceId=SKU` 在 `/oa` 按来源精确定位；研发设计须输入版本 ID。返回原下载链接，PLM 与基础档案响应为 `attachment`。无独立 SOP 分类、产品/工序槽位、标题和适用范围检索、受控预览与 SOP 专项版本。见 [OA 文件服务](../apps/api/src/oa/files.service.ts)、[OA 页面](../apps/web/app/oa/page.tsx)。 | `oa.read` 还要求源模块权限，下载重验。PLM 审批绑定设计/BOM；OA 会签当前仅有销售/工单/任务来源。历史 OA 4 项、PLM 16 项验证已有附件和会签；无 SOP 发布或预览测试。 |
| 9 | **存在风险**　作废 SOP 不得作为现场默认 | 无 SOP 发布区间、作废记录及现场统一解析器。OA 文件入口按来源列附件，PLM 设计详情可列出该设计的历史图纸；都没有 SOP 默认值语义。`effectiveBom` 实际选择批准有效 BOM，仅在原域生效。见 [BOM 选版](../apps/api/src/plm/effective-bom.ts)、[OA 文件服务](../apps/api/src/oa/files.service.ts)。 | 原通用附件权限可以隔离人员，无法用其判断 SOP 当前有效性。没有“已作废文件旧链接/预览失效但历史仍可追溯”的专项测试。现场若把任意下载链接当最新指导书，可能使用旧文件。 |
| 10 | **未实现**　设备或产品二维码查看有效 SOP | 未找到二维码令牌实体、生成/打印入口、扫码落地页或当前 SOP 查询接口。`/equipment`、`/master`、`/workplace` 现有入口可用于新增导航。历史检查的 `/sop`、`/molds`、`/injection` 示例路径为 HTTP 404，本轮通过实际源码核对缺失入口。 | 无扫码上下文、机台多产品消歧和每次打开的权限/版本复核门禁；无扫码、真机或数据库专项用例。 |
| 11 | **部分实现**　工单、批次、实际配方与生产记录 | `ProductionExecution` 固定工单、产品、BOM、路线；`WorkOrderOperation` 固定路线步骤；`WorkReport.operationId` 连工序；`ProductionReceipt` 关联执行与 `Lot`。`GET /production/executions/:id`、`/production/reports`、`/production/receipts`，以及 `/production`、`/quality` 追溯。无实际机台、模具、配方、SOP 和分段换机记录。见 [生产服务](../apps/api/src/production/production.service.ts)、[追溯服务](../apps/api/src/quality/trace.service.ts)。 | 原 `production.read` 支持个人/部门范围，工序与报工独立状态；报工、完工、放行分别控制。历史 PostgreSQL 生产 13 项、综合质量与交付 22 项通过。当前缺单个实际设定与批次/报工查询的专项验证。 |
| 12 | **未实现**　设备联网自动采集 | 设备目前通过人工点检和故障录入。未见设备采集服务、连接器、时序/原始样本表、采集 API、设备心跳面板或相关依赖。R7-D 停机从故障时间计算。见 [设备验收](R7D-VALIDATION.md)、[设备服务](../apps/api/src/equipment/equipment.service.ts)。 | 未见设备身份、采集权限、序列去重/断线补传、实际值来源状态或实机测试；按独立后续能力排期。 |

## 2026-12-07 本轮只读复核

| 检查 | 本轮结果及证据范围 |
| --- | --- |
| 源码和模型 | 当前 Schema 有 223 个模型、13 个枚举，正式迁移共 70 份，末份为 `202611160001_project_lifecycle`。扫描 `apps/api/src`、`apps/api/prisma`、`apps/api/test`、`apps/web/app`、`packages` 和 `infra`，未找到模具适配、注塑配方、SOP、实际装机或设备采集的专用实现。表中原有设备、图纸、生产和文件入口仍可由实际源码定位。 |
| 页面和当前服务 | 只读探测 `http://127.0.0.1:3315/api/health/ready` 与 3312 对应入口均返回 curl `000`，没有取得 HTTP 响应。页面表单、已登录 API、Cookie 和运行时权限没有在本轮复测。页面实现通过现有 `.tsx`，接口和服务权限通过现有控制器/服务交叉核对。 |
| 开发库与演示库 | 仅在内存解析环境标识。开发库为回环 `factoryos_dev`，演示为回环且 `APP_ENV=test` 的 `factoryos_demo_test`。以 `default_transaction_read_only=on`、短连接超时和 `BEGIN READ ONLY` 尝试连接，均未成功；没有取得现行库迁移记录和业务表结果。 |
| 真实 PostgreSQL 归档 | 对保存的 R7-E 虚构备份再次核对 SHA-256，与原恢复凭据一致。`pg_restore --schema-only --file -` 只向内存输出，发现 218 张表，其中无注塑、模具、配方、SOP 或采集专表。原恢复凭据记录 68 份基线迁移及 736 条旧记录。归档是当时快照，当前 223 模型和 70 迁移状态通过源码另行检查。 |
| 图纸完整性 | 只读提取上述备份的 `PlmFile`，两份附件重新计算的字节数和 SHA-256 全部匹配。该事实证明归档中的既有图纸原字节保管能力，厂商参数文件格式仍受第 6 项限制。 |
| 自动化和权限 | 实际读取 PLM、设备、OA、生产、质量测试代码及历史运行日志。历史通过数分别为 16、4、4、13、22，记录零失败、零跳过。当前没有注塑配方、SOP 发布、二维码、现场选版和采集的测试。这些历史套件本轮未重跑，数据库部署型测试未执行。 |

本轮审计准入结论为两项专项需求均待实施和验收。R9 的 23 项验收场景是拟实施后的验收条件，当前尚无对应通过记录。下面保留此前已执行的历史检查。

## 2026-11 历史实测与数据库证据

| 类型 | 历史观测及限制 |
| --- | --- |
| 当前服务只读检查 | 从本机 `3315` 对 `/equipment`、`/master`、`/plm`、`/production`、`/oa`、`/workplace` 发 GET，全部 200。`3316` 的 `/equipment/machines`、`/master/products`、`/plm/projects`、`/production/executions`、`/oa/files` 未登录均 401；专项示例 `/sop`、`/molds`、`/injection/recipes` 为 404。`3316/health/ready` 与同源 `3315/api/health/ready` 均 200，返回 `database: connected`，服务器确实执行 `SELECT 1`。HTTP 结果覆盖入口、匿名拒绝和数据库连通性。见 [就绪检查实现](../apps/api/src/app.module.ts)。 |
| PostgreSQL 只读归档复核 | 仓库保留的 R7-E 隔离 PostgreSQL 18.4 备份 `work/inventory-test-1794808963286/before-oa.dump`。用 `pg_restore --list` 及 `--schema-only --file -` 读出 218 张表、相关 FK 与冻结触发器，未发现注塑/模具/配方/SOP/装机/采集表。`pg_restore --data-only --table=PlmFile --file -` 仅在内存汇总，两份 `PlmFile` 均通过重新计算的 SHA-256 和字节数检查，归档含两条 `BomRevision`；设备及生产执行表在这份样本归档中无业务行。该归档是 OA 前快照，OA 证据采用现有代码和后续历史实测。 |
| 直接连接的边界 | 已核验 `.env.demo` 指向回环 `_test` 演示库。通过 `psql` 尝试 `BEGIN READ ONLY`，端口拒绝连接。现有 3315/3316 预览的数据库通过服务就绪检查，直接表结构用上述真实数据库归档和历史验收结果交叉核对。未直接读取现行预览库业务行。 |
| 历史真实数据库测试 | [设备测试](../apps/api/test/equipment.integration.test.cjs) 4 项、[OA 测试](../apps/api/test/oa.integration.test.cjs) 4 项、[生产测试](../apps/api/test/production.integration.test.cjs) 13 项可在 `work/r8-regression-retry.log` 或对应 [设备](R7D-VALIDATION.md)、[OA](R7F-VALIDATION.md)、[R3](R3-VALIDATION.md) 验收中追溯。[PLM 测试](../apps/api/test/plm.integration.test.cjs) 16 项和 [质量全链路测试](../apps/api/test/quality.integration.test.cjs) 22 项见 `work/projects-plm.log` 与 `work/projects-erp-quality.log`，均零失败、零跳过。质量运行工件 `work/inventory-test-1794810567794/result.json` 记录 70 条迁移、校验和、旧库升级、附件及空库检查均通过。上述套件支持既有能力判定。 |

上述记录来自 2026-11 审计及复核。数据库套件通常会部署迁移，因此 2026-12-07 采用保存的实际运行结果，专项自动化、设备实机和 SOP 真机扫码留给 R9 验收。

## 缺失功能与实施入口

优先补齐模具和机台配对、结构化工艺配方及原生文件受控归档；接着建立独立 SOP 受控发布、检索、手机预览和扫码；最后在工序、报工和批次中固定实际版本。设备联网另立项目。发布先于现场使用，现场使用先于追溯验收。详见 [R9 路线](R9-INJECTION-MOLDING-ROADMAP.md)、[R9 验收条件](R9-ACCEPTANCE-CRITERIA.md)。

2026-11 的后续复核曾检查 3315 同源入口，六个原模块页面均返回 200、五个原业务 API 匿名返回 401，`/sop`、`/molds`、`/injection` 与 `/api/injection/recipes` 均返回 404，`/api/health/ready` 返回 200。归档 SHA-256 与历史恢复凭据一致，字节复核为两份图纸全部通过。2026-12-07 的连通性结果以上表为准。

R9 设计复核另确认三处接口边界。现有 `PROCESS` 检验要求工序已有审核报工，直接将它作为注塑开工前首件会形成循环依赖。SOP 需要专门处理撤回后的选版及操作员已打开的页面。`ProductionReceipt.executionId` 和 `lotId` 都唯一，同工单多次装机不等于能分别入库为多个实物批次。三处均已纳入后续设计和验收，尚属拟实施项。见 [过程质检来源校验](../apps/api/src/quality/source.ts#L9)、[完工入库模型](../apps/api/prisma/schema.prisma#L2161)。
