import { PrismaClient } from '@prisma/client';
import { changeSensitiveGrant } from '../iam/sensitive-grants';

// No implicit .env fallback: operator must explicitly choose the connection.
async function main() {
  if (process.env.SENSITIVE_ACCESS_CONFIRM !== 'APPROVAL_VERIFIED' || !process.env.DATABASE_URL)
    throw new Error('须明确选择数据库并确认已核验授权依据');
  const db = new PrismaClient();
  try {
    const result = await changeSensitiveGrant(db, {
      username: process.env.SENSITIVE_USERNAME, permission: process.env.SENSITIVE_PERMISSION,
      action: process.env.SENSITIVE_ACTION, scope: process.env.SENSITIVE_SCOPE,
      operator: process.env.SENSITIVE_OPERATOR, approvalReference: process.env.SENSITIVE_APPROVAL_REFERENCE,
      approver: process.env.SENSITIVE_APPROVER, operatorPassword: process.env.SENSITIVE_OPERATOR_PASSWORD,
      approverPassword: process.env.SENSITIVE_APPROVER_PASSWORD,
    });
    console.log(JSON.stringify(result));
  } finally { await db.$disconnect(); }
}
void main().catch(() => { console.error('敏感授权未完成，请检查目标账号、权限、职责分离及审批参数；不输出连接或秘密。'); process.exitCode = 1; });
