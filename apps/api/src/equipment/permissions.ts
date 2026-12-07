export const equipmentPermissions = {
  read: 'equipment.read', manage: 'equipment.manage', inspect: 'equipment.inspect',
  repair: 'equipment.repair', verify: 'equipment.verify',
} as const;

export const EQUIPMENT_PERMISSIONS = {
  'equipment.read': '查看授权设备和停机',
  'equipment.manage': '建立工作中心与设备档案',
  'equipment.inspect': '登记点检和故障',
  'equipment.repair': '执行维修及提请复机',
  'equipment.verify': '独立验证复机',
};
