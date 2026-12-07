# R7 管理模块总验收

2026-11-15。六个子包分别完成隔离验收。各包的操作步骤、测试数据和业务限制见下表。

| 子包 | 中文入口 | 真实 PostgreSQL 测试结果 | 验收证据 |
| --- | --- | ---: | --- |
| R7-A 招聘 | `/recruitment` | 7 | [编制、面试、Offer、录用及开户边界](R7A-VALIDATION.md) |
| R7-B 绩效 | `/performance` | 6 | [KPI 版本、自评、评价、发布和申诉](R7B-VALIDATION.md) |
| R7-C 培训 | `/training` | 5 | [培训证书和关键工序资质](R7C-VALIDATION.md) |
| R7-D 设备 | `/equipment` | 4 | [点检、维修、复机和停机分析](R7D-VALIDATION.md) |
| R7-E 固定资产 | `/assets` | 4 | [资产保管、处置和模拟折旧](R7E-VALIDATION.md) |
| R7-F OA | `/oa` | 4 | [文件授权、跨单据跟进、会签、代理及提醒](R7F-VALIDATION.md) |

## 回归与数据

- `node scripts/test-inventory.mjs --planning --recruitment --performance --training --equipment --assets --oa` 在隔离 PostgreSQL 18.4 运行 21 套，共 249 项通过。其中 R7 为 30 项，R1–R6 为 219 项。零失败、零跳过。
- `pnpm test:r0`、`pnpm test:security`、`pnpm test:master`、`pnpm test:workflow`、`pnpm test:plm`、`pnpm test:recovery`、`pnpm test:planning-engine` 分别通过 7、16、16、23、14、12、6 项。共享包测试与 API 健康检查各通过 2 项及 1 项。所有命令合计 346 项通过。
- `pnpm db:generate`、`pnpm db:validate`、`pnpm lint`、`pnpm typecheck`、`git diff --check` 通过。设置 `FACTORYOS_VALIDATION_BUILD=1` 和 `FACTORYOS_API_INTERNAL_ORIGIN=http://127.0.0.1:3313` 后执行 `pnpm build` 通过。验证进程中的首页及六个 R7 入口返回 HTTP 200。
- 各子包的独立备份恢复均核对历史记录、迁移 SHA-256 和已有附件。最终从 68 条迁移的 R7-E 虚构基线恢复并升级，保留 218 张既有表、734 条既有记录和两份附件。空库安装 69 条迁移成功。最终恢复备份摘要为 `1041fa73c07f2313e7a6effa04d0df46f713981e9b1e181056cbca48fe015c4a`。
- 原开发、演示与生产数据库未参与迁移。静态 HTTP 校验使用独立回环验证进程，验证后退出。本轮没有公网部署。

## 待人工验收及业务边界

- 按各子包步骤用虚构账号在手机浏览器完成录用、工序门禁、复机、折旧复核和代理审批。当前证据覆盖构建、页面 HTTP 及 API，手机交互尚待实测。
- 绩效已验证真实报工证据与无效过程质检来源拦截。正向的已批准过程质检证据挂接仍待补测。
- 设备名义产能供分析，排班、节假日和有限产能模型仍待确认。设备与资产分别维护，资产调拨不改写工作中心。
- 正式折旧与处置损益等待财务核对实际金蝶 K3 参数及试算样例。OA 提醒由授权人员触发，会签审批只推进 OA 跟进。

