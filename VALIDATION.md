# 初始化验证记录

日期：2026-10-20。实际执行环境：Windows PowerShell，Node.js v24.19.0、pnpm 11.25.0。没有在WSL2中执行；本机WSL未安装，未发现Docker Desktop或docker命令。

## 实测结果

| 项目 | 结果 |
|---|---|
| pnpm install --store-dir .pnpm-store | 成功，生成pnpm-lock.yaml；364个依赖包 |
| pnpm env:init | 成功，生成随机本地密码，未输出密码，.env被Git忽略 |
| pnpm db:generate | 成功，Prisma Client 6.19.0 |
| pnpm db:validate | 成功，PostgreSQL schema有效；不代表数据库连接通过 |
| pnpm lint | 通过 |
| pnpm typecheck | shared、api、web全部通过 |
| pnpm build | shared、NestJS、Next.js全部通过；Next.js 16.4.2 |
| 普通pnpm test | 2个通过、1个网页HTTP用例按设计跳过 |
| 网页运行时指定WEB_TEST_URL后pnpm test | 3个通过、0个失败、0个跳过 |
| 构建后API启动 | 成功，127.0.0.1:3001 |
| 构建后网页启动 | 成功，127.0.0.1:3000 |
| GET / | 200，中文标题、lang=zh-CN及待开发标识断言通过 |
| GET /health | 200，返回status=ok、service=factoryos-api |
| GET /health/ready | 503，database=disconnected；正确反映数据库不可用 |
| pnpm db:up | 未成功，docker命令不存在 |
| 浏览器检查 | 桌面首页正常显示六个规划模块；没有执行真实手机设备验收 |
| Git | 已初始化本地仓库；未提交、未配置远程、未推送 |

API测试启动真实NestJS HTTP服务器，验证存活200、受控数据库成功时就绪200、失败时503且不泄露错误详情、未知路由404。数据库提供者在测试中被替换，不能作为真实PostgreSQL连接证据。

## 已修复问题

- pnpm在受限环境创建工作区链接失败：在允许的执行环境中使用项目内store完成安装。
- pnpm 11依赖构建许可使用allowBuilds格式：仅明确允许Prisma及相关已列出依赖，未全局放开构建脚本。
- CommonJS测试文件被TypeScript导入规则误报：仅对.cjs关闭该条规则，其余lint规则保留。

## 尚未验证 / 环境阻塞

Docker Compose实际解析、镜像启动、PostgreSQL健康检查、真实SELECT 1及WSL2执行仍待具备WSL2和Docker的环境验证。不能将这些项目视为通过。未进行业务表迁移，未访问真实数据，未开放数据库到局域网。

依赖安装提示ESLint 9已结束支持；当前固定在兼容配置并通过检查，后续工具链维护需要安排升级验证。本次不将它声称为最新版本。

README提供Windows首次准备、WSL复制工程、依赖安装、数据库和前后端启动及检查命令。复制到WSL时排除Windows依赖目录和本地凭据，在Linux内重新安装并生成密码。
