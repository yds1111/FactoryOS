# R3-B 外协加工与组装验收

日期：2026-10-29。环境：本机原生 Windows / Node / pnpm / 独立 PostgreSQL 18.4。业务本位币 CNY，业务日期 Asia/Shanghai，技术时刻 UTC。本轮不代表 WSL2、Docker、真实手机或正式部署已验收。

## 结论与范围

外协**同版本在制件/半成品**加工及组装交接核心闭环已实现：订单与草稿修订、独立审批、分批发出、在外待检保管、组装进度/异常、检验复核、分批回厂、直交关联、返工待检、损耗报废及费用候选。

不把本包称为完整多物料外协制造：不同组件按 BOM 消耗后生成新 SKU 的组装转换、供应商门户、外协在途分级签收、已过账差错冲销、隔离不良的二次返工/复验、费用税率及对账确认和正式应付/付款未完成。报工不隐式生成库存，也不自动覆盖本厂工序报工、工单良品或员工工时。详见[外协设计](R3-OUTSOURCE-DESIGN.md)。

## 实现证据

- Prisma 新增 OutsourceOrder、OutsourceIssue、OutsourceReceipt、OutsourceReport、OutsourceFeeSource、OutsourceDeliveryLink、OutsourceMutation、OutsourceEvent；真实 FK 指向原工单、可选工序、供应商、产品版本、批次余额、库位、库存单和交付行。
- `apps/api/src/outsource/` 为专用领域服务，沿用 IAM 与 InventoryService 安全事务锁。动作权限、部门范围、有效会话、账号启停、CSRF、幂等、revision、审计和库存 Outbox 共同生效。
- 新增 `202610290005_outsource` 至 `202610290009_outsource_editor_separation` 五个增量迁移；约束和触发器保护数量、方向、质量、所有权、独立审核、交接来源及不可变历史。已有成功应用迁移未编辑。
- `apps/web/app/outsource/page.tsx` 提供中文列表、查询/状态筛选、分页、详情、草稿编辑、交接录入、检验、在外库存、进度异常、费用候选和直交追溯。首页入口及当前位置已接入；交付行使用授权选择器，不要求普通用户填写 UUID。
- 复用现有 Delivery/Line、物流、Acceptance、销售行余额及交付附件；外协直交不生成虚构回厂流水。来源工单已有外协事实时禁止直接取消，外协未结清时不能结束工单。
- 订单制单人和最后编辑人均不能自审。草稿修订通过不可变 OutsourceEvent 留痕，并由服务端与数据库共同校验，未扩大 HR/薪资/银行敏感权限。财务只有部门内普通外协候选读取权限。

## 数据库保护与迁移演练

未使用原 `.env` 开发库连接或 `.env.demo` 演示库连接执行迁移、种子或写操作。只消费已确认 R0 加密备份，在新建回环 `_test` 集群恢复，凭据随机生成并保存在忽略目录。本轮环境结果 `sourceDatabaseAccessed=false`。

最终整体验证证据：`work/inventory-test-1793224268392/result.json`；稳定索引：`work/r3b-full-result-path.txt`。已应用迁移 **32**，checksum、原附件字节/摘要、空库安装、旧库升级及各领域测试均 PASS。

R0 备份密文摘要：`f676c68dff81bf7d875b90e84839dfdb6c64f410b38b85029c14841e410440f8`。原六迁移逐文件摘要匹配；恢复的 33 张旧表原业务记录保留，不伪造期初或历史外协。

专项 R3-A→R3-B：安装原 27 个迁移，构造虚构旧事实，`pg_dump`→独立目标库 `pg_restore`→逐行比对→部署新增迁移→再次核对 **99 张旧表**，含已过账 7 件库存、来源单据及旧事件。升级前备份摘要：`0e6c631cb162bc613c028019505edcf2f1d409d342a7b3fadcb402fb9a54feda`；证据同目录 `r1g-upgrade-result.json`。没有覆盖原库，也没有重写旧库存事件。

## 实际测试

| 实际命令 | 结果及口径 | 日志 |
| --- | --- | --- |
| `pnpm db:validate` / `pnpm db:generate` | Schema 校验和客户端生成通过 | `work/r3b-schema.log`、`r3b-generate.log` |
| `pnpm lint` | 通过 | `work/r3b-lint.log` |
| `pnpm typecheck` | 通过 | `work/r3b-typecheck.log` |
| 设置验收构建环境后 `pnpm build` | 前后端构建通过，包含 `/outsource`；Windows 首次目录 EPERM 后重新构建成功 | `work/r3b-build.log` |
| `pnpm --filter @factoryos/api build` | 来源工单保护补充后的最终 API 构建通过 | `work/r3b-api-build.log` |
| `pnpm test:outsource` | 真实 PostgreSQL：R1-A 14、R1-B 15、R1-C 13、采购 13、来料 18、交付 17、工序 13、外协 14，合计 **117** 个结果，0 失败、0 跳过 | `work/r3b-accepted-full.log` |
| `pnpm test:security` | 16 个结果 | `work/r3b-security.log` |
| `pnpm test:master` | 16 个结果 | `work/r3b-master.log` |
| `pnpm test:workflow` | 23 个结果 | `work/r3b-workflow.log` |
| `pnpm test:recovery` | 12 个结果 | `work/r3b-recovery.log` |
| `pnpm test:plm` | 14 个结果 | `work/r3b-plm.log` |
| `pnpm test:r0` | 7 个结果 | `work/r3b-r0.log` |
| `pnpm test` | shared 2 + API health 1 通过；14 个条件数据库测试和 1 个 Web 条件测试跳过，不能当作数据库业务验收 | `work/r3b-unit.log` |

上述真实数据库结果合计 **205**（14 个父测试、191 个子测试），不重复计入定向测试和预览的再次运行。最终数据库安全/旧模块日志须以本轮重跑文件为准，不拿早期失败日志宣称通过。

外协 13 个子场景覆盖：未登录/员工越权/CSRF；独立审批与供应商状态；重复发料；待检不能交付及通用入口防绕过；分批回厂/直交；返工及损耗；组装进度与工单计量分离；出库/物流/签收/验收链路；Decimal 费用及历史不可改；客户来料并发和故障回滚；跨客户/跨部门；草稿编辑人不得自审；禁用与撤权。

数量样例：公司料 12，发出 10，回厂良品 4，直交 3，待返工 1、报废 1、损耗 1，再收回返工良品 1。最终 `本厂库存7 + 已交付3 + 报废损耗2 = 原始12`。客户料 4，经分批检验回厂为良品 3、隔离不良 1，所有权及总量保持 4。外协发出、检验和交付重试不重复增减。

## 页面与人工验收

本机网页：`http://127.0.0.1:3311/outsource`；API 仅回环 `3313`，数据库随机回环端口。不是旧 `localhost:3000` 环境，也不是可直接供外地手机访问的正式服务。

启动命令（Windows PowerShell，在仓库根目录）：

```powershell
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:outsource
```

预览会独立恢复和测试，再启动网站；随机虚构账号密码仅在该次命令输出指定的 `work/.../preview-credentials.json`，不提交 Git。新运行会生成新的隔离环境和密码。管理员、主管、仓库、质检分角色登录：

1. 管理员/有权人员在库存档案维护已审核供应商对应的外协仓库与库位；主管编制外协订单，另一有权人员审核。
2. 仓库选择同版本已放行批次发出，主管审核，仓库过账；核对公司料/客户料、批次和在外 PENDING 数量。
3. 质检录入规范版本、凭据和本次良品/不良/返工/损耗，独立复核后由具备放行权限的人员过账；分别验证分批回厂与直交。
4. 直交先在原交付台账创建外协放行批次草稿，在外协详情授权选择并关联交付行，再走原拣货、审核、出库、物流和客户签收/验收。客户处置未齐不得结清外协单。
5. 比对费用候选、原发出/检验、库存台账和流水一致性；费用候选不等于实际付款。

本轮已运行 `pnpm test:outsource-http`：首页、外协、生产、交付、库存、组织六个页面 HTTP200；数据库就绪、同源代理及三个未登录外协接口 401 通过（`work/r3b-http.log`）。设置 `WEB_TEST_URL=http://127.0.0.1:3311` 后的 Web 测试 1 通过、0 跳过（`work/r3b-web-http.log`）。

设置 `OUTSOURCE_PREVIEW_DIR=work/inventory-test-1793224777914` 后执行 `node scripts/outsource-source-smoke.mjs`，通过真实会话登录、读取外协详情、关联来源工单取消请求 409、退出及旧会话 401 检查（`work/r3b-source-http.log`）。该脚本仅在首次改密时更新此虚构环境管理员密码并同步私有凭据文件，不打印密码/会话。

本轮保留运行的验收环境：`work/inventory-test-1793224777914/preview-credentials.json`。管理员密码已由上述烟测更新，文件为当前有效值；其他角色首次登录仍需改密。后续重启新预览需使用新输出路径，不能复用旧密码。尚未进行真实手机、平板和登录后的完整浏览器表单点选，不将 HTTP200 当作全部移动端验收。

## 安全与遗留

Git 无远端推送，无自动提交；保留已有未提交功能。`.env`、`.env.demo`、work、备份和构建产物被忽略；可纳入版本文件进行路径及凭据模式扫描，变量插值的随机连接不当作硬编码密码，未输出密钥或密码。

早期未成功应用的迁移草稿 CASE 语法、测试故障注入 SQL 引号及测试角色不足已修正；以最终日志为证据，不修改已经成功应用的 SQL。Windows EPERM 的构建问题已在本地生成目录权限允许后验证通过。反复登录烟测曾触发现有 15 分钟限流并返回 429（`work/r3b-source-http-rate-limit.log`），未删除限流记录或放宽策略；之后创建全新的隔离虚构预览，完成一次最终登录/退出验收。请勿频繁重复登录烟测消耗验收账号配额。

仍需：真实设备操作验收、真实目标库的独立备份恢复和变更审批；不同 SKU 的 BOM 组装投入/产出及来源计量扩展；隔离不良复验、受控更正；正式财务规则。已关联直交不能直接取消或替换交付行，需后续受控纠错；通用库存入口不能代替外协流程。不得开放数据库公网、上传真实资料或据此直接上线。
