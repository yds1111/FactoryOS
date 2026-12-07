# FactoryOS R8 验收清单

验收日期 2026-11-15。正式部署准入结论 **待通过**。本轮服务和真实 PostgreSQL 只在 Windows 本机回环地址运行，以虚构数据演练。没有资源采购、互联网开放、真实数据迁移或正式数据库改动。经营、会计与薪资正式启用沿用各模块的单独签核。

## 可复核的环境、迁移与安全证据

| 检查 | 结果以及边界 |
| --- | --- |
| Git 与配置 | 相关工作树与 Git 历史中的环境文件、密钥和备份路径检查仅命中 `.env.example`。`.env`、`.env.production`、`work/` 已忽略。本轮不提交测试生成物、保留 R1–R7 原工作树与迁移，未新增业务迁移 |
| 服务隔离 | 新建临时 PostgreSQL 18.4、回环地址与随机凭据。API 和 Next 分别使用本机端口，预发布 API 以生产 Cookie 模式启动。新网关只在回环监听 |
| 旧库、附件与回退 | R0 加密虚构备份认证标签、密文和解密摘要通过，33 张旧表核对、6 条旧迁移 checksum 保留。R7-E 的 68 条迁移升级到 69 条，升级前 218 张旧表及 734 条记录（含迁移记录）核对通过，两份附件通过字节长度、SHA-256 验证，最终 224 张表含迁移表。再从升级前逻辑备份恢复到独立库，218 张表和 68 条迁移核对一致，耗时 4.467 秒（含核对）。此值仅代表该小样本本机恢复阶段 |
| HTTPS 与伪造头 | 受信入口通过。绕开代理直连返回 403，就绪探针在测试 HTTPS 入口返回 404，未登录返回 401，跨域、无有效 CSRF 返回 403。注入转发 IP 的请求中，审计记录为真实的代理来路。Cookie 检查了 `__Host-`、`Secure`、`HttpOnly`、`SameSite=Strict`、`Path=/` 和无 `Domain` |
| 日报及数据权限 | 员工上传虚构照片，授权下载字节一致，跨部门查询与下载被拒绝。员工不能审核自己的日报，主管批准后状态持久化。退出旧 Cookie 返回 401，第二个会话改密后也返回 401 |
| 弱网 | 测试入口在服务器成功提交后丢弃响应。用同一个 `requestKey` 重发，得到重复命中，数据库只有一条提交。照片重试采用 revision。员工先刷新核对附件，不依赖照片上传自动去重 |
| 台式／手机／平板 | 本机 Chrome 无头浏览器运行真实前端。390×844 触摸手机视口和 1440×900 桌面均通过登录、工作台照片文件上传、提交及退出。820×1180 触摸平板通过登录、团队日报审核及退出。服务端核对提交及审核已持久化。物理终端相机、iOS Safari、异地实际线路和真实弱网须现场复验 |
| Windows 到 Linux 的边界 | 当前 Windows 未安装 WSL，Docker 与 Nginx 命令不可用。实测覆盖 Windows 原生 PostgreSQL 18.4 的逻辑备份、还原、升级与另库回退。Windows 到 Linux 迁移、真实 Nginx、托管实例证书负例及应用二进制回退待企业隔离预发布实测 |

## 容量模型与判定口径

Windows 内核 10.0.26200，AMD Ryzen 7 5800H、16 逻辑处理器、15.9 GiB 内存，Node v24.22.1、pnpm 11.25.0。本机经 HTTPS 使用真实身份、Cookie、CSRF 和 PostgreSQL，依次启动 30、60、100 个已登录用户并发操作，每人执行四次任务／日报查询，每约四人有一人保存并提交日报。登录阶段每批八人。合并验收压测结果如下，延迟单位毫秒。使用回环网络、同机负载发生器和小样本数据。附件洪峰、外协／财务复合业务和长时间稳定性待测。

| 同时在线执行用户 | 请求 | 失败 | 读 p95 / p99 | 保存 p95 | 提交 p95 | 请求/秒 | PG 连接峰值／advisory 等待峰值 |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 30 | 136 | 0 | 449 / 520 | 349 | 279 | 72.7 | 18 / 16 |
| 60 | 270 | 0 | 638 / 683 | 578 | 476 | 81.3 | 18 / 16 |
| 100 | 450 | 0 | 1,183 / 1,195 | 865 | 416 | 88.8 | 18 / 16 |

多次本机试跑的 100 人读取 p95 为 847–1,535 毫秒，所有运行均观测到最多 16 个连接等待 advisory lock。现有安全状态变更和访问复查共享数据库事务锁。扩大连接池可能增加等锁连接，须先在目标环境拆分记录连接池排队、锁耗时、密码校验、I/O 和网络耗时。任何缩小该安全锁的改动都须证明停用、调权及数量相关写入在并发情况下保持原约束。正式准入拟要求实规模数据、30/60/100 分阶、100 人持续至少 30 分钟，包含班前登录、照片上传、审批、库存与查询。p95、5xx、出错重试及无重复写入指标须经企业确认后量测。

## 复现命令

- `pnpm lint`、`pnpm typecheck`。构建使用隔离输出 `FACTORYOS_VALIDATION_BUILD=1`，设置 `FACTORYOS_API_INTERNAL_ORIGIN=http://127.0.0.1:3313` 后运行 `pnpm build`。
- `pnpm --filter @factoryos/api exec node --require ts-node/register --test test/deployment.test.cjs` 验证正式配置拒绝和端口入口。Windows 完整验证使用已构建的 Web、API、已安装 Chrome 及同版本本机 PostgreSQL 客户端，运行 `node scripts/test-deployment.mjs`。只复测浏览器时加 `--browser-only`。每次创建新测试集群，在 `work/r8-staging-*/result.json` 生成本机报告。
- `node scripts/test-inventory.mjs --oa --prove-rollback` 复现从已核验 R0 虚构备份、R7-E 增量升级、另库回退以及库存与 OA 回归。证据取运行日志对应的 `oa-upgrade-proof.json`，避免后一次运行覆盖“最新”指针。

## 回归测试结果

| 命令 | 结果 |
| --- | --- |
| `pnpm lint`、`pnpm typecheck`、`pnpm build`、`pnpm --filter @factoryos/api build` | 全部通过。Web 的构建使用独立输出，最后一次后端构建覆盖新增私网 DNS 校验 |
| `pnpm --filter @factoryos/api exec node --require ts-node/register --test --test-concurrency=1 test/deployment.test.cjs test/health.test.cjs` | 4 项通过 |
| `pnpm --filter @factoryos/shared test` | 2 项通过 |
| `pnpm --filter @factoryos/web test` | 设置 `WEB_TEST_URL` 到本机隔离 Next.js 后，中文首页 HTTP 冒烟 1 项通过 |
| `pnpm test:security`、`pnpm test:workflow`、`pnpm test:master`、`pnpm test:plm`、`pnpm test:r0`、`pnpm test:recovery`、`pnpm test:planning-engine` | 分别通过 16、23、16、14、7、12、6 项，共 94 项，无跳过和失败 |
| `node scripts/test-inventory.mjs --oa --prove-rollback` | 通过，覆盖 14 项库存及 4 项 OA 测试和独立的数据库恢复、升级及回退。与全领域运行重叠，不重复累计 |
| `node scripts/test-inventory.mjs --planning --recruitment --performance --training --equipment --assets --oa --prove-rollback` | PostgreSQL 18.4 实测 21 套、249 项通过，零失败、零跳过，含库存、采购、质量、生产、交付、人事与薪酬、会计与资金、成本、计划及 R7 六个子包。结束后独立数据库正常停止 |

去重后共 350 项测试通过，另有合并 HTTPS、浏览器与并发流程验收。根目录默认 `pnpm test` 首轮在 Windows 并行启动子进程时中断，复跑长时间未产出 API 汇总后已终止。Web 冒烟补设 `WEB_TEST_URL` 后独立通过。其余通过上述独立命令执行权限、数据库模块、工作流和单元回归。迁移日志、测试命令输出和浏览器证据均位于 Git 忽略的 `work/`。全领域回归见 `work/r8-regression-retry.log`。合并 HTTPS／浏览器／压测证据为 `work/r8-staging-1794716360101/result.json`，对应日志为 `work/r8-complete-retry.log`。本表 4.467 秒恢复的记录为 `work/inventory-test-1794715524893/oa-upgrade-proof.json`。

## 正式上线前签核

- [ ] 企业确认选型、法人及域名、云地域或 VPN 范围、运维责任人和替补。确认费用预算、SLA、禁止公开数据库与 SSH。
- [ ] 固化带提交 ID 的构建，完成 Linux／WSL2 迁移和 Nginx 配置检验。在企业私网测试 PostgreSQL 正确及错误 CA、访问拒绝、备份权限、域名证书和代理信任。预发布和正式各有专用数据库、密钥、监控及备份。
- [ ] 管理员与敏感角色 MFA、找回、近期二次验证、会话撤销及员工离职全部验收。落实隐私告知、日志脱敏和留存、敏感权限独立审批与端点访问。目前照片校验后保留原始字节，企业需确认去除定位等元数据的处理规则并验收。
- [ ] 在 Android Chrome、iPhone Safari、平板及 Windows Chrome/Edge 上通过登录、实际相机、5 MiB 限制、照片下载、审批和退出。分别在工厂 Wi-Fi、家中网络和移动数据测试断线重试，抽测普通员工和同、异部门主管权限。
- [ ] 云上或企业机房目标规格实压，保存错误率、延迟、CPU、连接与锁数据。完成一套停机时点恢复、正向迁移、应用工件回退、独立数据库恢复及重新接流量演练，核对附件、增量和实际恢复目标。
- [ ] 接入商及专业人员完成 [合规清单](R8-DEPLOYMENT.md#中国大陆合规人工核验) 的适用性确认，保留回执、责任和事件报告时限。形成个人信息处理、备份加密以及访问审计制度。
- [ ] 用户单独确认正式环境、切换窗口、真实数据转移范围、操作责任和回退条件后执行正式上线。

真机人工复验按同一张虚构日报核对。员工先在手机登录并拍摄无个人信息的照片，提交时切换 Wi-Fi 与移动数据，重新进入详情核对附件与唯一提交记录。主管在平板切换团队视图并审批，异部门账号在电脑打开同一详情和下载地址应被拒绝。原员工重新登录查看审批历史，随后分别退出并确认返回登录页。记录设备、系统、浏览器、网络、时点和结果，核验人与值班人分别签核。

操作与培训见 [部署手册](R8-DEPLOYMENT.md)、[备份与恢复手册](R8-BACKUP.md)、[管理员手册](R8-ADMIN.md) 和 [员工使用说明](R8-EMPLOYEE.md)。
