# R5 存货计价、成本和报表验收

日期：2026-11-03。阶段：模拟开发验收，正式财务准入未通过。

## 本轮边界

用户指定沿用金蝶K3既定程序；未提供现有K3账套参数、具体计价规则、科目/现金流映射及虚构预期结果。因此仅提供可配置模型、FIFO模拟及虚构凭证报表，所有结果statutoryUseAllowed=false。详见[R5设计](R5-COSTING-DESIGN.md)。

新增14张专用表和两份增量迁移；复用现有库存、工单、产品、客商、会计、资金和IAM，不重建项目、不伪造历史期初。只在临时回环测试集群迁移，未修改原开发/演示库。没有公网部署、真实支付或K3连接。

## 已执行与待完成

- `pnpm db:validate`、`pnpm db:generate`：已通过。
- `pnpm typecheck`：已通过，见work/costing-typecheck-final.log。
- `pnpm lint`：修复变量及规则注释后通过，见work/costing-lint-final.log。
- `pnpm build`：已通过，见work/costing-build-final.log。首次构建因本地目录访问限制失败，重新获准执行本地构建后成功。
- 真实PostgreSQL集成及原模块回归：297个结果通过，失败/跳过均为0；包含本包14个结果。共享规则2个、健康检查1个通过，总计300个结果（含Node测试分组）。
- HTTP及真实会话：5个虚构角色、首页和成本页面通过。浏览器视觉/触屏交互仍待人工验收；ego-browser命令未安装，未将HTTP检查冒称浏览器操作通过。

| 实际命令 | 结果 | 本地证据 |
| --- | --- | --- |
| `node scripts/test-inventory.mjs --costing --serve` | R1–R5共209/209，0失败、0跳过；完成后保留隔离预览 | work/costing-full-final.log |
| `pnpm test:r0` | 7/7 | work/costing-legacy-final.log |
| `pnpm test:security` | 16/16 | work/costing-security.log |
| `pnpm test:master` | 16/16 | work/costing-master.log |
| `pnpm test:workflow` | 23/23 | work/costing-workflow.log |
| `pnpm test:plm` | 14/14 | work/costing-plm.log |
| `pnpm test:recovery` | 12/12 | work/costing-recovery.log |
| `pnpm --filter @factoryos/shared test` | 2/2 | work/costing-shared-final.log |
| `pnpm --filter @factoryos/api exec node --require ts-node/register --test test/health.test.cjs` | 1/1 | work/costing-health-final.log |
| `pnpm test:costing-http`，指定COSTING_PREVIEW_DIR | 五角色同源会话及两个页面通过 | work/costing-http-final.log |

最初`pnpm test`通用并发命令未完成，停止后改用上表隔离领域套件及共享/健康测试逐项验证；不把该中断命令列为通过。早期失败包括测试夹具自审授权、质检放行使用错误执行人、选择器字段及健康检查依赖人事数据库，均已修复并通过最终相应套件。健康检查现在独立于人事变动应用，所有业务/登录请求仍保留生效日撤权检查。

## 测试目标

覆盖未登录、默认管理员无权、显式敏感授权、跨部门/禁用拒绝；收10价2、质量转桶、出3、调拨2后价值14；客户来料5只保管且价值为零；重复流水拒绝；材料6、人工预计20被实际25替代、实际调整-1，公司成本30；来源分摊守恒及重复拒绝；草稿999不进报表；期初100、收入50、费用20，净利润30、期末现金130，借贷、资产负债及现金勾稽；驾驶舱无来源明细、导出独立授权及SQL不可变。

备份恢复演练使用既有受保护虚构R0备份及额外55迁移/159表历史基线，在独立数据库恢复后升级；核对原表记录和数据库附件内容/大小/SHA256。脚本不访问原业务数据库，不覆盖现有库。

本次最终集群：work/inventory-test-1793707757212，PostgreSQL18.4，仅127.0.0.1:60671；新库实际173张表（含迁移表），57个迁移checksum通过。55迁移/159表基线独立恢复、旧记录、附件校验均PASS，备份SHA256为4f7debc75356479cd8f8c5a8811f0bb2bc53ad41ac9440613fe503e323d621dc。证据为同目录result.json和costing-upgrade-proof.json；sourceDatabaseAccessed=false。既有开发5432、演示55432未迁移。

补充用例：两批3件价2、2件价5，FIFO发4件耗用11、剩余价值5；重复幂等请求只建一来源，并发分摊只有一笔成功；第二来源失败时第一来源分摊和运行整笔回滚。首次样例公司存货14，追加FIFO样例后合计19；经营成本样例30，额外并发样例归集1后合计31，不能把不同测试阶段数值混淆。

秘密模式检查319个版本候选文件未发现匹配项，git diff --check通过；未修改sources、提交Git或推送远端。work及凭据保持忽略，不打印密码。此模式检查不是对所有未知敏感数据的绝对保证。

## 人工验收

完成隔离预览后，在`/costing`选择虚构账套、日期及映射版本，依次核对驾驶舱、数量价值桥接、有效成本来源/分摊、三表和现金流分类。入口含返回首页和当前位置。使用财务编制、独立复核和仅驾驶舱授权账号；默认技术管理员应被拒绝。

当前验收地址：http://127.0.0.1:3311/costing。选择“虚构成本报表账套”、2026-11-01至2026-11-30及映射v1。私有账号密码文件位于work/inventory-test-1793707757212/preview-credentials.json；已完成首次改密，文件中为当前随机密码：demo.supervisor为成本编制、demo.quality为独立复核、demo.finance为授权导出、demo.purchase仅为本隔离夹具的汇总查看人，demo.admin应无成本访问权。采购角色本身未因此获得财务权限。

在原生Windows PowerShell重现（先停止占用3311/3313的本轮预览）：

```powershell
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:costing
```

脚本创建新的隔离虚构集群并显示新的私有凭据路径；Ctrl+C停止自有预览进程，不删数据。完整回归使用pnpm test:costing。再次会话检查设置COSTING_PREVIEW_DIR为新work目录，再运行pnpm test:costing-http。本轮未实测WSL2和手机/平板，不宣称这些环境已通过。

## 遗留与下一阶段

不宣称R5正式验收通过。FIFO仅模拟；移动/月末加权、自动价差重估、在制资本化/完工成本、实际工资归集、历史时点价值报表、完整法定表式及K3对账仍未完成。下一阶段先由财务提供脱敏K3规则及虚构月结样例，签核后补齐所选算法、跨期调整、总账存货桥接和正式准入测试。
