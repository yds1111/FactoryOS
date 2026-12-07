# R2-B 采购收货、来料检验与退货验收

日期：2026-10-28。此文只记录本轮实际执行；不把历史验收或条件跳过视为本轮通过。设计见[R2收货设计](R2-RECEIVING-DESIGN.md)，前阶段补充记录见[R2-A验收](R2-A-VALIDATION.md)。

## 交付范围

新增 /incoming 中文响应式工作台，含收货列表/详情、多行实收、待检入库、规范版本、检验录入、独立复核、放行/拒收隔离、退货审批过账、超收差异申请审批及批次来源追踪。首页、面包屑、返回首页、采购与库存入口互相连接；关联库存单引导到收货工作台办理。

新增Receipt、ReceiptLine、InspectionSpec、Inspection、InspectionResult、QualityDisposition、PurchaseReturn、ReceiptTolerance、PayableSource、IncomingMutation、IncomingEvent，复用原采购到货、IAM、客商、产品版本、库存单/流水/余额/Outbox。生产工单、BOM及原业务ID未替换。

- 收货行唯一关联采购到货行，数量/版本/单位/精度/部门一致；公司料与客户来料分权属。
- 每次实收进入PENDING；检验合格+不良=实收，质量处置成对转桶，不二次增加库存。普通出库仍只允许RELEASED。
- 退货引用原批次及拒收/冻结桶，审核后扣减，保持毛到货历史。默认不自动补回采购收货额度。
- 超收默认零，单独显式申请及独立审核上限；不修改旧批准采购数量、价格或原申请分配。
- 会话/禁用/撤权/对象范围/CSRF/动作权限在服务端复查；制单、提交与复核分离；幂等、revision、全局安全锁及原库存锁保留。
- 业务、流水、余额、审计、幂等结果和Outbox同事务；数据库不可变、FK、CHECK、唯一及延迟约束兜底。通用库存操作不能单独过账或冲销采购来源事实。
- 应付仅预留ACCEPTED与RETURN_REVIEW匹配来源，不生成会计凭证、银行付款或自动红字冲应付；客户来料不产生本厂材料采购成本。

## 数据库保护与迁移

1. 原.env开发库、.env.demo演示库未连接或迁移。本轮只用脚本新建的回环随机端口、随机凭据、_test库名的独立PostgreSQL 18.4集群。未开放公网。
2. 读取既有加密R0非正式虚构备份，验证密文/明文SHA256、六个原迁移checksum、33张旧表逐行摘要及附件内容/大小/SHA256。
3. 另构造旧R1/R2-A结构的虚构基线，备份后恢复到不同临时库，再增量升级并逐行核对。R2-A基线为14迁移、67张表，含虚构采购需求/申请及7件已过账库存；旧BOM、业务单、文件不修改。不将这一最小夹具称为真实企业生产数据验收。
4. 新迁移202610280004—202610280007只新增专用表/权限/保护函数及后续修复，不编辑既有已应用迁移，不执行reset/db push/删表/清空数据。最终校验结果以最新result.json为准。
5. 未伪造旧到货入库、历史期初、会计成本或报工耗料。权限只增加普通收货/检验动作，不自动增加HR/薪资/银行敏感访问。

## 本轮命令与结果

| 命令 | 状态 / 证据 |
| --- | --- |
| pnpm db:generate / pnpm db:validate | Prisma 6.19生成及Schema验证通过；work/r2b-generate.log、r2b-schema.log |
| pnpm lint | 通过；work/r2b-lint.log |
| pnpm typecheck | 通过；work/r2b-typecheck.log |
| pnpm build（专用3313代理配置） | 通过，含/incoming；work/r2b-build.log |
| pnpm test | shared 2及API health 1通过；API 11个数据库条件测试、Web 1个条件HTTP测试跳过，不算数据库验收 |
| pnpm test:incoming | 通过；R1-A 14、R1-B 15、R1-C 13、采购13、收货质检18，共73；work/r2b-final-full.log |
| pnpm test:security / test:master / test:workflow / test:recovery / test:plm / test:r0 | 16 / 16 / 23 / 12 / 14 / 7通过，共88；work/r2b-对应套件.log |
| pnpm test:incoming-http | 通过：首页、收货、采购、库存、组织登录入口HTTP 200；收货登录链接正确；同源数据库就绪；未登录收货API 401。work/r2b-http.log |
| WEB_TEST_URL指定3311后 pnpm --filter @factoryos/web test | 1个真实首页HTTP测试通过，无跳过；work/r2b-web-http.log |

完整真实PostgreSQL结果合计161（含11个父测试，150个子测试），无失败/跳过；不重复累计定向和预览重跑。完整结果指针work/r2b-full-result-path.txt，18个迁移checksum、空库安装、旧库升级、附件及恢复均PASS。

新增来料测试包括：未登录/普通员工/CSRF/无价格选择器；规范版本及独立审核；多次到货/超收；唯一实收入库及重复请求；未生效规范/客户权属；禁止绕过检验；检验数量守恒与自审；质量分流；拒收退货；客户保管账无应付；授权容差；并发复核；事件失败全事务回滚；冻结再放行绕过；代提交人不能审核；禁止通用冲销；不可变历史、余额重建、跨部门、禁用及撤权。

开发中发现并修复：触发器跨表字段引用错误；通用入口单独办理关联库存单时错误提示不清；冻结后绕过检验放行风险；代提交自审边界。均保留数据库保护，不以删除约束换取通过。Windows首次构建因输出目录EPERM失败，相同构建在获准执行环境中重跑通过。曾失败的中间日志保留在work，不将其当通过证据。

## 人工验收与未完成范围

按README的PowerShell命令构建并运行pnpm preview:incoming。预览地址为 http://127.0.0.1:3311/incoming；凭据仅写入本次work私有目录，首次登录须改密。当前用户原3000页面不代表已经重启到这个隔离库。

人工按“质检编规范→主管批准→采购订单与到货→仓库实收→主管批准→仓库待检过账→质检填结果→另一名有权人员复核→放行/拒收→退货审批过账→库存一致性检查”操作。核对客户料保管账、旧采购版本和旧工单仍可查。真实手机/平板、WSL2/Docker、正式部署与真实业务数据尚未验收。

本轮已实际启动隔离预览并通过上述HTTP检查。最终预览命令为node scripts/test-inventory.mjs --incoming --focused-incoming --serve（先再次恢复演练及来料18项测试，再启动服务）；日志work/r2b-preview-final.log。虚构账号私有文件为work/inventory-test-1793172736466/preview-credentials.json，不在此抄录密码。前一个预览为修正登录入口已正常停止，当前验收以最终日志及新文件为准；重复预览测试不累加进161个数据库结果。

仍有边界：一个到货行对应一个批次；无抽样计划、复验/让步/返工、更正已批准检验及独立检验证书附件；冻结来料恢复需后续受控复验；收退货草稿未提供就地修改，取消的采购实收关联保持保留，正式使用前应完善有审计的修正/重新登记。选择器限200条。R2销售发货/客户签收/财务匹配不在本轮，不能宣布整个R2完成或直接正式上线。
