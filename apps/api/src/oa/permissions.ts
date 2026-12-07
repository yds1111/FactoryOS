export const oaPermissions = {
  read: 'oa.read', manage: 'oa.manage', review: 'oa.review',
} as const;
export const OA_PERMISSIONS = {
  'oa.read': '查看授权OA跟进、审批和文件入口',
  'oa.manage': '建立跟进、发起审批和触发逾期提醒',
  'oa.review': '处理已分配OA审批并设置单步代理',
};
