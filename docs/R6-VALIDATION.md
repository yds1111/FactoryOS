# R6 生产计划验收

日期：2026-11-04。目标：数量计划、真实来源净需求、独立审核转草稿及历史兼容；不验收精确排程或财务上线。

## 环境与迁移

仅使用APP_ENV=test、127.0.0.1随机端口、库名以_test结尾的全新虚构PostgreSQL18.4集群。先核对受保护R0备份，再建立R5的57迁移/173表基线，备份并恢复到独立临时库，逐表核对历史、已过账凭证和附件字节/大小/SHA256，再增量升级。原开发5432、演示55432未连接或升级。

新增202611040001至202611040005共5个迁移，累计62个；183张表（含迁移表）。001增加模型和可空工单来源；002约束及兼容；003修复多表延迟触发器分派；004版本唯一键/索引；005加强净需求守恒与派生MTO来源。已应用SQL未编辑，修复采用追加迁移。历史工单来源必须仍为NULL，旧行比较只允许该新增可空列，另行验证未伪造计划来源。

## 当前验证记录

R6最终10个真实PostgreSQL测试结果、6个纯计算测试全部通过；全量领域回归中的R1–R5为209个结果，原IAM/客商/订单日报/PLM/找回密码/R0为88个，共享规则2个、健康检查1个。按各套件最终结果合并为316个结果（含Node分组），失败/跳过均为0；不是单条命令一次输出316。全量运行最初含R6的9个结果，后续增加跨订单用例及防价格泄露断言后，最后复跑R6为10个结果。

| 实际执行 | 结果 | 本地证据 |
| --- | --- | --- |
| `node scripts/test-inventory.mjs --planning --serve` | 全量R1–R6 218/218，其中旧领域209、本包初轮9 | work/planning-full-final.log |
| `pnpm preview:planning`（最终版本） | 本包10/10；空库安装、独立恢复、升级、校验通过 | work/planning-preview-acceptance.log |
| `pnpm test:planning-engine` | 6/6 | work/planning-engine-final.log |
| `pnpm test:r0` | 7/7 | work/planning-r0.log |
| `pnpm test:security` | 16/16 | work/planning-security.log |
| `pnpm test:master` | 16/16 | work/planning-master.log |
| `pnpm test:workflow` | 23/23 | work/planning-workflow.log |
| `pnpm test:plm` | 14/14 | work/planning-plm.log |
| `pnpm test:recovery` | 12/12 | work/planning-recovery.log |
| `pnpm --filter @factoryos/shared test` | 2/2 | work/planning-shared-final.log |
| `pnpm --filter @factoryos/api exec node --require ts-node/register --test test/health.test.cjs` | 1/1 | work/planning-health-final.log |
| `pnpm test:planning-http`，设置PLANNING_PREVIEW_DIR | 4角色真实会话/首次改密/退出、客户料权限、两个页面通过 | work/planning-http-final.log |

最终预览及R6证据：work/inventory-test-1793785353167，数据库仅127.0.0.1:65218；result.json记录62迁移、checksum/attachments/upgrade/emptyInstall/integration均PASS，sourceDatabaseAccessed=false。R5基线备份SHA256为f794e252d01b46dc75bf842af97e215bbebddb2e4e9186917d3032658fdb69cb，planning-upgrade-proof.json记录57迁移/173表、独立恢复、旧行和附件均PASS。完整旧域回归证据为work/inventory-test-1793760206985/result.json；其全部领域PASS，验证后已停止该集群。

初轮修复包括：采购动作名与现有ISSUED状态的适配、延迟触发器按表分派、JSONB键顺序导致的摘要差异、MRP工单固定路线的下达复用、MTO中间在制的根订单范围。最终对计划详情实施最小字段投影，断言不返回销售单价、行金额或订单总金额；planning.read不扩展销售价格权限。

lint、typecheck和生产构建已执行通过；证据位于work/planning-lint-final.log、planning-typecheck-final.log、planning-build-final.log。新增物料策略、MPS、缺口、追溯、采购和生产建议页面为/planning，含首页入口和当前位置。

`pnpm db:generate`与`pnpm db:validate`通过，后者见work/planning-schema-final.log。秘密模式扫描及git diff --check通过；未将.env、work凭据或备份加入Git，未修改sources、未提交或推送。模式扫描不能代替真实上线前的人工资料核验。

## 验证场景

1. 未登录401、普通员工/仓库无默认计划权限、CSRF失败403、跨部门版本及运行404、禁用账号401。
2. 真实批准A→2B→3C，MTO订单4冲抵同桶预测6后剩2，展开原料36。
3. 公司库存10、其他工单预留3，只计自由7；替代料6按2:1满足主料3；已下单采购在途5；批量5形成采购建议合计25，计划不改真实库存。
4. 客户A库存2、客户B库存100，对A需求4只满足2；缺口2只建议客户补料，不转公司采购。
5. 独立MPS及建议审核，禁止自审；重复/并发转单仅生成一份采购申请草稿或一份工单。
6. 工单保留产品/BOM/路线；原业务下达和生产下达均复用同一执行记录，不重复创建工序。
7. 固定快照复算相同输入/输出摘要，JSONB键顺序不影响摘要，历史不可覆盖。
8. 已转MTO中间工单不供另一个订单，错误负责人导致目标工单、执行运行锁和状态一起回滚。
9. 单独计算测试覆盖时间桶、独立备货、附加损耗、安全量、批量、提前期、迟到供应、预留范围、批量余量、客户隔离、循环BOM和版本生效。

## 人工验收

启动隔离预览后登录虚构计划员，打开/planning，选“虚构十二月计划”。查看MPS需求、历史MRP运行、物料缺口，点击需求查看批次/采购/工单追溯，核对采购与生产建议状态；使用独立审核人审核，转单后到/procurement或/production核对真实草稿及固定版本。

客户料计划需明确使用权限；普通主管运行该计划应拒绝。复制新版本验证旧需求与旧运行不变。对比快照摘要验证复算，确认库存数量未被计划改变。手机视觉/触屏和WSL2环境仍需人工验收，本轮不将HTTP检查称为浏览器交互验收。

当前验收地址：http://127.0.0.1:3311/planning。凭据仅在本机work/inventory-test-1793785353167/preview-credentials.json：demo.supervisor为本部门编制/运行/转单，demo.admin为独立审核及客户料授权，demo.warehouse和demo.employee应被计划接口拒绝。上述4个账号已完成首次改密，文件中为当前随机密码；其他虚构账号首次登录仍须改密。客户料新计划需要另一名同时拥有planning.review与planning.customer.use的独立审核人，可通过原组织权限模块按需授权，不能自审。

原生Windows PowerShell重现（先用Ctrl+C停止本轮占用3311/3313的预览）：

```powershell
$env:FACTORYOS_VALIDATION_BUILD='1'
$env:FACTORYOS_API_INTERNAL_ORIGIN='http://127.0.0.1:3313'
pnpm build
pnpm preview:planning
```

命令建立新的独立虚构集群并输出新的私有凭据路径，不复用当前随机端口或密码。全量回归运行pnpm test:planning，算法运行pnpm test:planning-engine。实际会话复查设置PLANNING_PREVIEW_DIR为对应work目录后运行pnpm test:planning-http。本轮原生Windows通过，WSL2所需Linux PostgreSQL工具链和恢复流程未实测。不得将新构建直接切换到未升级的原开发/演示库；旧模块兼容性结论限于已升级隔离库。

## 未纳入与下一步

无自动下单、自动下达、自动领料/库存预留、精确有限产能排程。采购建议转采购申请，仍须R2审核与询价。旧备货计划不自动批量吸纳，退货不自动变补发，供应商退货不自动变补货。业务口径与边界见[R6设计](R6-PLANNING-DESIGN.md)。

下一步由计划负责人核对物料策略和一组脱敏真实业务对应的虚构样例，手机人工验收后，再评估计划发布、执行差异监控、跨部门库存及产能日历；不以本包结果承诺精确交期。
