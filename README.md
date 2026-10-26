# FactoryOS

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
