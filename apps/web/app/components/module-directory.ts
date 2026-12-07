export const moduleGroups = [
  { key: 'work', label: '员工协同', modules: [
    { href: '/workplace', title: '员工工作台', description: '我的任务、日报与生产报工' },
    { href: '/oa', title: 'OA 协作', description: '文件、跟进与审批' },
  ] },
  { key: 'sales', label: '销售与交付', modules: [
    { href: '/business', title: '销售订单与合同', description: '订单、合同及自主生产计划' },
    { href: '/master', title: '基础档案', description: '客户、供应商与产品档案' },
    { href: '/delivery', title: '交付与验收', description: '分批发货、签收和销售退货' },
  ] },
  { key: 'stock', label: '采购与库存', modules: [
    { href: '/procurement', title: '采购管理', description: '采购申请、询比价与订单' },
    { href: '/incoming', title: '收货与来料检验', description: '收货、质检及采购退货' },
    { href: '/inventory', title: '仓库与库位', description: '库存基础档案和批次' },
    { href: '/stock', title: '库存单据', description: '收货、发料、调拨与库存查询' },
    { href: '/stock-control', title: '库存盘点与核验', description: '盘点、批次台账与审批待办' },
  ] },
  { key: 'production', label: '研发与生产', modules: [
    { href: '/plm', title: '研发与 BOM', description: '研发项目、图纸与版本' },
    { href: '/planning', title: '主生产计划', description: 'MPS / MRP、物料缺口与建议' },
    { href: '/production', title: '工序生产', description: '工艺路线、工单、领料与工序报工' },
    { href: '/outsource', title: '外协加工与组装', description: '外协订单、交接与在外库存' },
    { href: '/quality', title: '质量管理', description: '质量标准、检验、整改及追溯' },
    { href: '/equipment', title: '设备与工作中心', description: '点检、维修和停机记录' },
  ] },
  { key: 'people', label: '人力资源', modules: [
    { href: '/personnel', title: '人事与员工自助', description: '任职、劳动合同与人事档案' },
    { href: '/recruitment', title: '招聘管理', description: '岗位编制、招聘和录用' },
    { href: '/performance', title: '绩效考核', description: 'KPI、绩效考核与申诉' },
    { href: '/training', title: '培训与资质', description: '培训计划、签到和工序资质' },
    { href: '/payroll', title: '薪酬试算', description: '薪酬配置与模拟核算' },
  ] },
  { key: 'finance', label: '财务与资产', modules: [
    { href: '/accounting', title: '会计与账簿', description: '科目、凭证与模拟账簿' },
    { href: '/treasury', title: '应收应付与资金', description: '出纳、核销与银行对账' },
    { href: '/costing', title: '成本与经营报表', description: '存货计价、成本与经营分析' },
    { href: '/assets', title: '固定资产', description: '资产卡片、盘点与模拟折旧' },
  ] },
  { key: 'system', label: '系统管理', modules: [
    { href: '/organization', title: '组织与权限', description: '部门、岗位、员工与角色' },
  ] },
] as const;

export type ModuleGroup = (typeof moduleGroups)[number];

const accountTitles: Record<string, string> = {
  '/': '首页',
  '/account': '修改密码',
  '/account-management': '账号管理',
  '/account-help': '账号开通说明',
  '/forgot-password': '忘记密码',
  '/reset-password': '重置密码',
};

export function groupForPath(pathname: string) {
  return moduleGroups.find(group => group.modules.some(module => module.href === pathname));
}

export function titleForPath(pathname: string) {
  const group = groupForPath(pathname);
  return group?.modules.find(module => module.href === pathname)?.title ?? accountTitles[pathname] ?? '当前页面';
}
