# 基础档案验证记录

验证日期：2026-10-21。环境与账号权限验证相同，使用真实PostgreSQL持久化。

## 实际结果

| 检查 | 结果 |
|---|---|
| pnpm lint | 通过 |
| pnpm typecheck | 通过 |
| pnpm build | 通过，包含首页、组织权限和基础档案页面 |
| pnpm test:master | 16通过、0失败、0跳过；15个子用例加父用例 |
| pnpm test:security | 16通过、0失败、0跳过；原账号权限回归 |
| WEB_TEST_URL设置后的pnpm test | 3通过，2个集成入口按设计跳过 |
| pnpm demo:upgrade | 已有演示库增量迁移成功，保留原账号 |
| pnpm demo:smoke | 同源登录、首次改密、重新登录、三类档案读取、真实数据库就绪全部通过 |

演示读取结果：客户1条、供应商1条、产品3条，均为虚构数据。浏览器直接访问/master确认未登录时显示登录入口，不展示档案。已登录业务操作的自动化验证通过真实HTTP接口执行；不将此记录表述为所有页面交互均完成浏览器自动化覆盖。

## 集成覆盖

- 创建、编辑、唯一编号、分页筛选、并发revision冲突、停用及审计。
- 未登录、无权限、部门隔离、跨档案文件下载、CSRF与禁用账号。
- 供应商审核权限、禁止自审、资质更新后重新审核。
- 三种产品业务类型、MTO/MTS、不可变历史版本、BOM预留外键。
- PNG与PDF上传下载、伪造类型、活动PDF内容、空文件、超限文件、历史版本冻结。
- 通过另一数据库连接读取持久数据、数据库不可变约束和审计记录。

## 启动与边界

网页：http://localhost:3000/master；登录：http://localhost:3000/organization。请使用localhost以匹配CSRF Origin配置。

全新虚构演示：先pnpm build，再分别在三个终端运行pnpm demo:db、pnpm demo:api、pnpm --filter @factoryos/web start。数据库终端就绪后再启动API。demo:db每次创建新的隔离演示库，保留以前的数据目录，不作为真实业务库重启工具。常规持久开发库按README的Docker Compose流程启动。

本轮运行环境是Windows原生服务，数据库仅监听127.0.0.1:55432。WSL2与Docker启动步骤已写入README，但尚未在本机执行验证。附件暂限PDF/PNG/JPEG、每文件5MiB，不支持原生CAD文件；没有接入独立杀毒服务。BOM仅预留模型和关联，未开发BOM业务功能。
