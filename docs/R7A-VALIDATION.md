# R7-A 招聘验收记录

日期 2026-11-12。招聘入口 `/recruitment`。设计和验收步骤见 [招聘设计](R7A-RECRUITMENT-DESIGN.md)。

## 数据库与安全

- 隔离本机 PostgreSQL 18.4。核对既有受保护的 R0 演示备份；在独立库构建 R6 基线，再导出并恢复到另一隔离库，恢复校验完成后部署招聘增量迁移。63 号迁移创建招聘表，64 号迁移修复真实录用测试发现的触发器 SQL 别名冲突。保留已应用迁移原文。
- R6 的 183 张既有表、721 条历史记录逐行核对，2 份附件按字节数和 SHA-256 核对。旧迁移摘要保持，升级到 64 条成功。备份 SHA-256 为 `6da7a6791dd2ab7986f6d084ab598a53f2bbe82a87553f2ed58217dd06f179e2`。空库应用 64 条迁移成功。
- 原开发、演示及正式库未连接或迁移；未建立真实候选人、雇员账号或发出邮件。

## 实际命令与结果

| 命令 | 结果 |
| --- | --- |
| `pnpm db:generate`、`pnpm db:validate` | 通过 |
| `pnpm lint`、`pnpm typecheck` | 通过 |
| 设置 `FACTORYOS_VALIDATION_BUILD=1`、`FACTORYOS_API_INTERNAL_ORIGIN=http://127.0.0.1:3313` 后运行 `pnpm build` | 本机 Next.js 验证构建通过。首次受限执行遇到构建目录权限错误，获授权后重跑通过。 |
| `pnpm test:recruitment` | 招聘 7 项、库存基础 14 项通过，零失败、零跳过。 |
| `pnpm test:r0`、`pnpm test:security`、`pnpm test:master`、`pnpm test:workflow`、`pnpm test:plm`、`pnpm test:recovery`、`pnpm test:planning-engine` | 分别通过 7、16、16、23、14、12、6 项，零失败、零跳过。 |

录用验证覆盖同一候选人的两个并发请求只有一笔成功，重放返回原回执。一个开放名额不可被两个需求同时占用。审核人与编制人分离。账号数与录用前一致。授权撤销后旧会话无效，复登后受限；跨部门候选、联系方式和 Offer 金额不可读。 

## 人工验收与范围

在隔离库将两名虚构用户通过 [R0 双人敏感授权](R0-VALIDATION.md) 分配为编制、审核与录用角色。页面从岗位编制走到录用，再检查员工档案、试用任职及账号目录。前端完成构建；手机实际操作、数据留存和候选自助待验收或后续决策。完整 R1–R6 回归在 `node scripts/test-inventory.mjs --planning` 中通过前 13 套共 195 项。成本套件原先以总表数 183 作为前置条件，招聘增量后有 192 表，导致套件提前失败。改为检查成本和会计实际依赖的表，成本业务逻辑未变。用 `node scripts/test-inventory.mjs --planning --focused-personnel --costing-only` 重跑，成本 14 项及计划 10 项通过，零失败、零跳过。两次合计旧领域 219 项通过。
