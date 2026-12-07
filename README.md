# FactoryOS

R3-C 统一质量入口：`/quality`。复用原来料规范版本，支持来料/过程/成品/外协统一检验、抽检全检、缺陷分类、不合格处置、返工复验、独立让步审批、CAPA、私有附件和实际批次正反追溯。见 [质量设计](docs/R3-QUALITY-DESIGN.md) 与 [R3验收](docs/R3-VALIDATION.md)。未配置统一标准的旧来源仍保持原协议，不自动重写历史。

Windows PowerShell：`pnpm test:quality` 运行R1–R3全部业务与质量端到端；`pnpm test:quality-focused` 仅运行质量集成及32迁移旧基线恢复升级，不把未运行的其他套件标通过。两者只创建本机隔离 `_test` PostgreSQL，须具备原R0备份证据和恢复工具，缺失会停止。

质量预览：设置 `$env:FACTORYOS_VALIDATION_BUILD='1'`、`$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'`，执行 `pnpm build` 后运行 `pnpm preview:quality`，打开 `http://127.0.0.1:3311/quality`。随机虚构账号写入该次输出的 `work/.../preview-credentials.json`，首次登录需改密；不要复用旧预览密码。`pnpm test:quality-http` 检查页面、就绪和未登录拦截。以上为Windows原生实测流程，不代表WSL2/Docker或异地手机上线通过。

R3-B 外协加工与组装入口：`/outsource`。支持已批准工单的同版本在制件/半成品外协交接、分批检验回厂、客户直交追溯和费用候选；多组件转新SKU组装仍待后续，见 [外协设计](docs/R3-OUTSOURCE-DESIGN.md) 与 [本轮验收](docs/R3-B-VALIDATION.md)。

Windows PowerShell 本地虚构验收：在仓库根目录执行 `pnpm test:outsource`，或 `pnpm test:outsource-focused` 仅运行生产/外协及相应恢复升级验证。两者均创建独立回环PostgreSQL，不使用调用者的数据库连接，不迁移原开发/演示库。实际运行需要现有R0备份证明与本机PostgreSQL工具链；缺失时停止，不能绕过保护。

预览前设置 `$env:FACTORYOS_VALIDATION_BUILD='1'`、`$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'` 后运行 `pnpm build`，再执行 `pnpm preview:outsource`。网页为 `http://127.0.0.1:3311/outsource`，首次登录需改密，随机虚构账号凭据写入命令输出指定的 `work/.../preview-credentials.json`。`pnpm test:outsource-http` 验证本机页面、数据库就绪及未登录拦截。Ctrl+C停止本次预览，不删除数据。不要将这些命令改为真实数据库连接，也不要将本机回环地址当作已完成手机远程部署。

## R3 工艺路线、工序报工与生产领退料

工作台：[本机生产入口](http://127.0.0.1:3311/production)。设计见[R3生产口径](docs/R3-PRODUCTION-DESIGN.md)，实际结果见[R3-A验收](docs/R3-A-VALIDATION.md)。旧工单和工单级报工保持兼容，不自动补造历史路线或扣料。

Windows PowerShell，在本仓库根目录运行：

    pnpm test:production
    pnpm test:production-focused
    $env:FACTORYOS_VALIDATION_BUILD='1'
    $env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
    pnpm build
    pnpm preview:production

完整命令包含库存、采购、来料、交付及工序真实PostgreSQL回归；定向命令只跑工序，但仍执行旧库备份独立恢复、checksum和空库检查。均新建本机随机端口_test集群，不使用原开发/演示库。预览账号在控制台提示的work私有文件，包含管理员、主管、仓库、质检、普通员工；首次登录须改密。本次新预览不会继承旧验收密码。Ctrl+C停止，不删除数据文件。

人工验收：主管编制产品路线 → 质检/其他有权人员批准 → 主管选择工单草稿、固定BOM与批准路线下达 → 逐道派给员工 → 员工开工/暂停/报工 → 主管审核或退回 → 当前道完成后开下一道 → 查询末道良品与各道返工/报废 → 仓库领退料独立审核过账 → 全部工序完成后登记末道良品待检入库 → 质检记录结果 → 另一名有权人员复核 → 执行库存质量放行。

必须核对10件经过三道仍只形成10件末道良品及10件成品库存；前三道报工批准不能分别入库或重复扣料。旧无路线工单继续从员工工作台办理，新工序工单从生产工作台办理。

## R2 销售交付、物流、签收验收与退货

工作台：[本机交付入口](http://127.0.0.1:3311/delivery)。实现边界见[交付设计](docs/R2-DELIVERY-DESIGN.md)，执行证据见[R2-C验收](docs/R2-C-VALIDATION.md)。订单进度、库存出库及客户验收分别记录，不自动形成正式应收或收入。

Windows PowerShell，在当前仓库根目录运行：

    pnpm test:delivery
    pnpm test:delivery-focused
    $env:FACTORYOS_VALIDATION_BUILD='1'
    $env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
    pnpm build
    pnpm preview:delivery

完整测试包含R1库存、采购、来料检验和销售交付；定向命令只执行交付测试，但仍验证备份恢复、旧库升级、空库及checksum。所有数据库均为新建本机随机端口_test集群，不操作原.env/.env.demo数据库。

预览启动后用控制台提示的work私有文件登录demo.admin、demo.supervisor、demo.warehouse等虚构账号，首次登录须改密。每次预览创建独立虚构库，原预览数据文件保留；此前验收密码不自动适用于新的预览。Ctrl+C停止服务，不删除数据库文件。

人工验收：管理员确认销售订单及合同 → 仓库按销售行选择已放行批次、分批交付 → 拣货提交占用库存 → 主管审核 → 仓库出库 → 登记发货单号 → 主管按客户凭据分别登记签收、验收或拒收 → 仓库登记原交付退货 → 主管审核 → 仓库退回待检库 → 查询销售行进度和批次流水。可先查看测试生成的交付记录；需要新一轮完整流程时，先准备新订单和经批准的虚构可用库存。

## R2 收货、来料检验与退货（本机隔离验收）

新增工作台：/incoming。设计与边界见 [R2收货设计](docs/R2-RECEIVING-DESIGN.md)，实际证据见 [R2-B验收](docs/R2-B-VALIDATION.md)。不自动将历史到货、生产报工或销售完成补成库存。

Windows PowerShell，在本仓库根目录执行：

    pnpm test:incoming
    pnpm test:incoming-focused
    $env:FACTORYOS_VALIDATION_BUILD='1'
    $env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
    pnpm build
    pnpm preview:incoming

首条运行完整R1/采购/收货回归及恢复演练；第二条只定向采购/收货，但仍验证旧库恢复与升级。它们仅新建独立回环PostgreSQL集群，读取已验证的离线R0备份，不连接.env里的开发或演示库。没有有效离线备份时停止，不跳过数据库保护。

预览启动成功后访问 [收货质检退货](http://127.0.0.1:3311/incoming)，API通过同源/api代理访问；数据库不开放公网。预览凭据只写入控制台提示的work私有文件，含demo.admin、demo.supervisor、demo.warehouse、demo.quality、demo.purchase，首次登录必须改密，禁止将文件提交Git。Ctrl+C停止本次服务，保留隔离数据文件；重新运行会创建新的虚构集群，不覆盖原库。

人工流程：质检创建规范版本 → 主管批准 → 采购申请/审批/下单 → 仓库登记分批到货 → 收货工作台关联到货行、批号、库位及规范 → 提交 → 主管审核 → 仓库过账到待检 → 质检填写项目结果与合格/不良量 → 另一名有权复核人员（虚构预览可用管理员）审核处置 → 查放行/拒收桶 → 仓库申请拒收退货 → 主管审核 → 仓库过账 → 核验流水、余额及批次来源。

超收须采购另申请累计上限，由主管批准；退货不自动恢复采购额度。客户来料必须选择材料所有客户，不产生采购应付来源。该预览不是正式多设备部署；WSL2/Docker及真实手机需单独验收。

制造业ERP工程：pnpm monorepo、Next.js + Ant Design、NestJS、PostgreSQL + Prisma。现已实现组织账号权限，以及客户、供应商、产品档案与安全附件。使用说明见[组织权限模块](docs/组织权限模块.md)和[基础档案模块](docs/基础档案模块.md)，实际验证见[IAM记录](IAM-VALIDATION.md)和[基础档案记录](MASTER-VALIDATION.md)。其他ERP业务按分期计划开发。

新增[订单、合同与生产计划](docs/订单合同与生产计划.md)及[员工工作平台](docs/员工工作平台.md)：/business管理销售、合同、备货和工单，/workplace完成派工、日报、报工、照片、审核与进度跟踪。最新实测见[业务与员工平台验收](WORKFLOW-VALIDATION.md)。

## 目录

新增 [产品研发 PLM 基础模块](docs/产品研发PLM.md)：`/plm` 管理研发项目、任务、设计图纸、BOM与替代料、版本审批及生效区间。新工单固定有效的已批准BOM；历史未关联工单保留原记录。验证见 [PLM-VALIDATION.md](PLM-VALIDATION.md)。

- `apps/web`：中文响应式首页，端口3000。
- `apps/api`：NestJS API及Prisma schema，端口3001。
- `packages/shared`：前后端公共类型与常量。
- `infra/compose.yaml`：仅本地开发使用的PostgreSQL。
- `sources`：项目同步参考材料，只读，不参与构建。

## Windows + WSL2首次准备

管理员PowerShell运行（需要Windows支持虚拟化，安装后按提示重启）：

```powershell
wsl --install -d Ubuntu
```

重启后在PowerShell验证并进入Ubuntu：

```powershell
wsl --list --verbose
wsl -d Ubuntu
```

安装Docker Desktop，启用“Use the WSL 2 based engine”，并在“Resources → WSL Integration”启用Ubuntu。在Ubuntu中安装Node.js 24和pnpm 11.25.0，验证：

```bash
node --version
npm install --global pnpm@11.25.0
pnpm --version
docker version
docker compose version
```

Node的安装方式可沿用团队认可的版本管理器；不要把Windows的node_modules复制到Linux。下列命令将本工程复制到WSL的Linux文件系统，首次使用应选择空目录：

```bash
mkdir -p ~/projects/factoryos
cd /mnt/c/Users/Administrator/.codex/.chatgpt-projects/g-p-6ad643928de08191bca0138cf15d80b9
tar --exclude=node_modules --exclude='*/node_modules' --exclude=.pnpm-store --exclude=.env --exclude=.env.demo --exclude=.git --exclude=sources --exclude=work --exclude='*/dist' --exclude='*/.next' -cf - . | tar -xf - -C ~/projects/factoryos
cd ~/projects/factoryos
pnpm install --frozen-lockfile
pnpm env:init
pnpm db:up
pnpm db:generate
pnpm db:validate
pnpm db:migrate
pnpm dev
```

Windows浏览器访问：

- 首页：http://localhost:3000
- API存活：http://localhost:3001/health
- 数据库就绪：http://localhost:3001/health/ready

切换到WSL运行前，先停止本轮在Windows启动的前后端服务，避免3000/3001端口冲突。初始化环境后日常启动只需在`~/projects/factoryos`运行`pnpm db:up`和`pnpm dev`。

前后端绑定127.0.0.1；依赖WSL默认localhost转发。此版本未开放局域网手机访问。若localhost不可达，先检查WSL转发和Docker Desktop集成，不将数据库绑定改成0.0.0.0。

## 配置与数据库

`pnpm env:init`用密码学随机数生成根目录`.env`，文件已忽略，重复执行不覆盖。`.env.example`仅含空密码模板；禁止提交真实凭据。API从根目录加载`.env`，不会向网页注入DATABASE_URL。

Compose映射`127.0.0.1:5432`，不向局域网发布数据库；缺少密码时启动失败。数据保存在命名卷，`pnpm db:down`只停止服务，不删除卷。修改密码不自动修改已有卷中的数据库用户密码。此Compose仅用于隔离开发数据库，不连接真实业务数据。

`GET /health`只代表API进程正常，返回`{"status":"ok","service":"factoryos-api"}`。`GET /health/ready`真实执行`SELECT 1`，连接成功200，失败503，响应不泄露连接细节。当前包含组织权限表，使用`pnpm db:migrate`应用已提交迁移；随后按组织权限文档执行一次性管理员初始化，访问`http://localhost:3000/organization`。

## 检查与构建

```bash
pnpm lint
pnpm typecheck
pnpm build
pnpm test
pnpm test:security
pnpm test:master
pnpm test:workflow
pnpm test:recovery
pnpm test:plm
# 另一个终端中，在网页启动后运行真实HTTP冒烟：
WEB_TEST_URL=http://127.0.0.1:3000 pnpm --filter @factoryos/web test
curl --fail http://127.0.0.1:3001/health
curl --fail http://127.0.0.1:3001/health/ready
```

普通`pnpm test`的网页HTTP检查在未指定WEB_TEST_URL时跳过，API测试通过真实HTTP服务器验证路由，数据库依赖在该测试中替换为受控对象，因此它不代表PostgreSQL集成测试通过。必须额外验证真实就绪接口。

构建后的服务使用两个终端启动：

```bash
pnpm --filter @factoryos/api start
pnpm --filter @factoryos/web start
```

按Ctrl+C停止前后端。数据库停止使用`pnpm db:down`。不要执行带`-v`的清理命令，除非明确决定删除本地数据库。

## 账号开通、管理与密码找回

最新全模块复查结果见 [REGRESSION-VALIDATION.md](REGRESSION-VALIDATION.md)，其中区分了已验证范围与尚未开发内容。

内部员工账号由管理员创建。访问 `/account-help` 查看开通说明；管理员在 `/account-management` 创建账号、调整角色、启停账号和处理找回申请。员工在 `/account` 修改密码，在 `/forgot-password` 申请找回。登录页和顶部导航均有对应入口。

找回由管理员核实身份后提供 15 分钟一次性链接，目前不自动发送邮件或短信。唯一管理员遗失密码可由服务器负责人使用 `pnpm admin:recover` 恢复已有启用管理员。详细步骤见 [账号开通与密码找回](docs/账号开通与密码找回.md)，本轮验证见 [ACCOUNT-RECOVERY-VALIDATION.md](ACCOUNT-RECOVERY-VALIDATION.md)。

依赖的准确版本记录在`pnpm-lock.yaml`，不同系统执行`pnpm install --frozen-lockfile`。`VALIDATION.md`保留首次工程初始化时的历史结果；本模块最新结果见`IAM-VALIDATION.md`。没有Docker时，可按组织权限文档使用隔离的虚构账号演示流程。

## R1-A 库存基础档案与隔离验收

本阶段交付库存核心模型、数据库约束及仓库/库位查询、详情、创建、编辑、筛选、分页和停用。入口为`/inventory`。收发单据审批、预留耗用、冲销和盘点业务页面尚未开放；历史报工和销售状态不会自动形成库存。

先阅读[本轮验收说明](docs/R1-A-VALIDATION.md)。`pnpm test:inventory`只建立新临时集群，校验并恢复已验收的R0加密备份，再测试旧库升级、空库安装和库存权限。它依赖本机被忽略的R0备份/密钥及PG18客户端；文件缺失时停止，不回退读取其他DATABASE_URL。不要对原有演示库执行迁移来启动预览。

Windows PowerShell，在仓库根目录运行：

```powershell
pnpm install --frozen-lockfile
pnpm db:generate
pnpm test:inventory
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
Remove-Item Env:FACTORYOS_VALIDATION_BUILD
Remove-Item Env:FACTORYOS_API_INTERNAL_ORIGIN
pnpm preview:inventory
```

浏览器访问 **http://127.0.0.1:3311/inventory**，API在127.0.0.1:3313，数据库为每次新建的随机本机端口。预览启动时先执行隔离验收，然后生成虚构管理员的随机临时密码；终端仅显示私有`work/inventory-test-*/preview-credentials.json`路径，请在本机打开该文件，在`/organization`登录并完成首次改密。不得把凭据提交Git或发到群聊。预览和旧的localhost:3000使用不同入口；不要混用localhost与127.0.0.1，以免Origin校验失败。

Ctrl+C停止本次预览，文件保留；再次运行创建新的虚构环境，不恢复上次页面操作。它不是正式部署，也不替代持久开发库的备份/迁移准入。WSL2尚未完成本轮实测，不能把上述Windows原生结果当作WSL2验收证据。正式云端代理配置仍需按远程访问设计实施。

## 库存单据、过账、预留与冻结

`/stock`提供手工受控入库、出库、调拨、冻结/放行、单据草稿/提交/审批/过账/取消、整单反向调整、库存查询与预留释放。入库先进入待检，放行须相应权限；制单人不能审批本人单据。已过账记录只追加反向事实，不直接编辑。不会自动生成财务凭证或把历史报工转为出库。

验收记录及权限边界见[库存业务验收](docs/R1-B-VALIDATION.md)。在前述专用构建完成后：

```powershell
pnpm test:stock
pnpm preview:stock
```

预览就绪后，可在另一个PowerShell终端验证同源HTTP会话（先把路径改为当次日志显示的私有文件；该测试只适用于尚未手工改密的新预览）：

```powershell
$env:INVENTORY_PREVIEW_CREDENTIALS='当次work目录下preview-credentials.json的完整路径'
pnpm test:stock-http
Remove-Item Env:INVENTORY_PREVIEW_CREDENTIALS
```

预览地址为 **http://127.0.0.1:3311/stock**。该命令只创建新虚构数据库，执行R0备份升级、R1-A核心测试、单据业务测试，以及R1-A含库存数据的备份恢复升级核对。预览文件`work/inventory-test-*/preview-credentials.json`含管理员、仓库、主管、质检四个随机临时账号，首次登录分别改密。用不同浏览器配置文件或退出后换账号完成制单/审批；只开两个标签页不会隔离会话。

新业务先由管理员开通业务日期所在的库存月份；仓库负责部门应与经办人权限一致。创建批次沿用产品版本基本单位，本阶段录入基本数量，不猜测箱/件等换算；原始换算快照保留。冻结针对所选库位/批次的指定数量，并保守释放该源库存桶全部剩余预留；反向调整不自动恢复原预留，需要时重新登记。

已有正式或长期开发数据不由预览脚本迁移；原localhost:3000演示不等于已升级。Windows原生引擎文件若因运行中应用出现重命名错误，应先核实并停止相应本地API再执行`pnpm db:generate`，不要批量终止所有Node进程。Outbox已持久化，本轮未运行外部消息发送或会计消费程序。

## R1 库存盘点、调整与整体验收

入口`/stock-control`提供盘点任务、冻结范围快照、实盘录入、退回/重提、独立审核和差额过账，以及批次流水与余额、独立授权导出、安全库存标准、审批待办、站内通知和只读数量重建核验。任务发起人及实盘录入人不可自审，禁止直接改余额；客户料保持原权属。

完整证据及人工验收见[R1-VALIDATION](docs/R1-VALIDATION.md)。先按上文设置`FACTORYOS_VALIDATION_BUILD=1`、内部API3313并完成构建，再执行：

```powershell
pnpm test:inventory-full
pnpm preview:inventory-full
```

访问 **http://127.0.0.1:3311/stock-control**；在`/organization`使用当次日志私有凭据文件登录。此预览只使用新建虚构测试库，包含R0、R1-A、R1-B备份恢复升级校验；原有数据库不受影响。HTTP冒烟仍用`pnpm test:stock-http`，需显式设置当次`INVENTORY_PREVIEW_CREDENTIALS`，并在手工改密前执行。

本阶段为冻结式盘点：选定范围在任务创建后暂停收发和占用变动；现存量少于预留时先取消、处理占用再重盘。新建盘点最多2000行，CSV最多5000行。未知批次先经授权登记，不凭空推算历史期初。最低库存标准由有权人员填写，不自动猜测阈值。完整采购/交付/生产/外协自动联动、存货计价和会计凭证尚未接入。
# R4a 人事基础验收

入口`/personnel`，复用原账号。技术管理员默认只能使用员工自助；HR制单、审核、合同、私密信息和银行资料须按原双人敏感授权流程分别授予。不得为方便验收给内置管理员批量开放权限。

在仓库根目录的PowerShell执行：

```powershell
pnpm test:personnel
pnpm preview:personnel
node scripts/personnel-preview-smoke.mjs
```

预览地址为`http://127.0.0.1:3311/personnel`，只使用新建虚构隔离测试库；登录凭据路径由启动日志给出，首次登录按提示改密。Ctrl+C停止预览，保留测试数据。原开发/演示数据库没有自动迁移，不能把该预览测试结果视为原数据库上线批准。

范围、限制、迁移与测试证据见[人事设计](docs/R4A-PERSONNEL-DESIGN.md)和[R4a验收](docs/R4A-VALIDATION.md)。
# R4b 薪酬配置与模拟试算

`/payroll`提供期间、未确认规则版本、员工模拟项目、Decimal试算、独立复核/模拟批准、封存、本人模拟工资条及独立授权导出。城市、属地、用工规则和税务样例尚未确认，服务端及数据库仅允许模拟；不得用于正式发薪，不生成付款或会计来源。

```powershell
pnpm test:payroll-focused
pnpm test:payroll
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:payroll
```

访问`http://127.0.0.1:3311/payroll`；启动日志给出当次work私有凭据文件，首次登录改密。仅使用新建虚构隔离库，Ctrl+C停止，不迁移原开发/演示库。Windows原生命令已列入验收；WSL2环境需另行实测，不把Windows结果替代WSL验证。

详见[R4b设计及业务确认清单](docs/R4B-PAYROLL-DESIGN.md)与[验收记录](docs/R4B-VALIDATION.md)。
# R5 会计核心（仅虚构模拟）

访问`/accounting`。账套准则、纳税身份和期初尚未确认；正式过账被API和数据库阻止。提供科目、期间、期初声明、平衡凭证、独立审核/模拟过账、反向冲销、锁期、来源版本映射和已过账账簿查询。不得将虚构模拟报表用于正式申报，不自动触发银行付款。

仓库根目录PowerShell：

```powershell
pnpm test:accounting-focused
pnpm test:accounting
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:accounting
```

预览`http://127.0.0.1:3311/accounting`，在`/organization`登录。启动日志给出当次work私有凭据文件；只运行新建隔离虚构库，不迁移原开发/演示库。管理员无默认财务权限，测试主管制单、质检账号独立审核、财务账号模拟过账/导出均是测试中显式授权，不是角色默认权限。Ctrl+C停止，保留隔离数据。

验证与未完成项见[R5验收](docs/R5-VALIDATION.md)，业务规则见[R5设计](docs/R5-ACCOUNTING-DESIGN.md)。Windows原生结果不代表WSL2或正式多设备部署通过。
# R5 应收应付与公司统一资金（虚构模拟）

`/treasury`提供应收/应付、出纳、预收预付、部分核销、贷项退款、银行虚构流水导入/去重/对账、差异和资金预测。公司资金只计一次，订单/项目/产品分摊不重复增减余额。用户目前倾向按开票作为台账入口；正式会计政策尚待财务确认，不连接真实银行。

仓库根目录PowerShell：

```powershell
pnpm test:treasury-focused
pnpm test:treasury
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:treasury
```

访问`http://127.0.0.1:3311/treasury`，在`/organization`登录。启动日志给出当次work私有虚构凭据文件；制单主管、独立审核质检、模拟执行财务、银行确认仓库账号仅是测试显式授权，内置角色不自动获得财务权限，管理员无默认明细权限。Ctrl+C停止，保留数据，原开发/演示库不升级。

详见[资金设计](docs/R5-TREASURY-DESIGN.md)、[开票政策建议](docs/R5-INVOICE-POLICY-RECOMMENDATION.md)、[验收记录](docs/R5-TREASURY-VALIDATION.md)。

### 存货价值、成本与经营报表模拟

入口`/costing`，复用会计虚构账套。财务规则以企业现有K3参数及核验样例为后续基准，当前只实现显式FIFO模拟，不能用于正式报税或法定报表。详见[设计](docs/R5-COSTING-DESIGN.md)、[验收及命令](docs/R5-COSTING-VALIDATION.md)。`pnpm test:costing-focused`验证本包，`pnpm test:costing`执行扩展数据库回归。所有脚本只创建回环隔离虚构测试集群，不迁移原开发/演示数据库。

### R6主生产计划与物料需求计划

入口`/planning`，支持MPS版本、MRP运行/复算、缺口追溯、采购和生产建议，经独立审核转原业务草稿。详情见[设计](docs/R6-PLANNING-DESIGN.md)、[验收](docs/R6-VALIDATION.md)。`pnpm test:planning`执行扩展数据库回归，`pnpm test:planning-focused`验证本包，`pnpm test:planning-engine`验证计算，`pnpm preview:planning`建立全新本机虚构预览。新构建须配套62个迁移，不能直接连接未升级的原开发/演示数据库；本轮未对原库迁移或部署公网。

### R7 管理模块

中文入口为 `/recruitment`、`/performance`、`/training`、`/equipment`、`/assets` 和 `/oa`。岗位权限分开配置，HR 和资产金额沿用双人敏感授权；设备和 OA 用原组织与权限管理分配。子包验收及操作步骤见 [R7 管理模块计划](docs/R7-MANAGEMENT-PLAN.md)。

在已具备 R0 加密虚构备份的 Windows 本机仓库内，`pnpm test:recruitment`、`pnpm test:performance`、`pnpm test:training`、`pnpm test:equipment`、`pnpm test:assets`、`pnpm test:oa` 可分别验收。下面的命令运行 R1–R7 的真实数据库集成验证。该脚本建立本机隔离测试库，原开发和演示库须另行确认环境、备份和恢复后再评估升级。

```powershell
node scripts/test-inventory.mjs --planning --recruitment --performance --training --equipment --assets --oa
```
