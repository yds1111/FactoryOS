require('reflect-metadata');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { Test } = require('@nestjs/testing');
const { AppModule, DatabaseService } = require('../src/app.module');
const { seedTestAccounts, assertTestDatabase } = require('../src/cli/seed-test');
const { changeSensitiveGrant } = require('../src/iam/sensitive-grants');
const { scopeFor, userInclude } = require('../src/iam/policy');
const { digest } = require('../src/iam/password');

test('R0敏感授权真实数据库回归', { skip: process.env.R0_INTEGRATION !== '1' }, async t => {
  assertTestDatabase();
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = module.createNestApplication();
  await app.listen(0, '127.0.0.1'); t.after(() => app.close());
  const db = app.get(DatabaseService), url = await app.getUrl();
  const accounts = await seedTestAccounts(db), info = name => accounts.find(a => a.username === name);
  async function request(path, method='GET', body, auth) {
    const r = await fetch(url + path, {method, headers:{origin:process.env.APP_ORIGIN,'Content-Type':'application/json',...(auth?{cookie:auth.cookie,'x-csrf-token':auth.csrfToken}:{})},body:body?JSON.stringify(body):undefined});
    return {status:r.status,data:await r.json(),cookie:r.headers.getSetCookie().map(v=>v.split(';')[0]).find(v=>v.startsWith('factoryos_sid='))};
  }
  async function login(name) {
    const pre=await fetch(url+'/auth/csrf'), data=await pre.json();
    const r=await request('/auth/login','POST',{username:name,password:info(name).password},{cookie:pre.headers.getSetCookie()[0].split(';')[0],csrfToken:data.csrfToken});
    assert.equal(r.status,201); return {cookie:r.cookie,csrfToken:r.data.csrfToken};
  }
  async function initialize(name) {
    const a=await login(name), password=randomBytes(24).toString('hex');
    assert.equal((await request('/auth/password','POST',{currentPassword:info(name).password,newPassword:password},a)).status,201);
    info(name).password=password; return login(name);
  }
  const admin=await initialize('demo.admin'); await initialize('demo.boss'); let employee=await initialize('demo.employee');
  const boss=await db.user.findUnique({where:{username:'demo.boss'}});
  process.env.SENSITIVE_APPROVER_IDS=boss.id;
  t.after(()=>{delete process.env.SENSITIVE_APPROVER_IDS;});
  const user=await db.user.findUnique({where:{username:'demo.employee'}});
  const input=(overrides={})=>({username:user.username,permission:'payroll.read',action:'grant',scope:'SELF',operator:'demo.admin',approver:'demo.boss',operatorPassword:info('demo.admin').password,approverPassword:info('demo.boss').password,approvalReference:randomBytes(12).toString('hex'),...overrides});
  t.beforeEach(async()=>{await db.loginRateLimit.deleteMany();});
  await t.test('新初始化管理员及老板不自动获得敏感权限；旧角色误授也无效',async()=>{
    const role=await db.role.findUnique({where:{code:'ADMIN'}});
    assert.equal(await db.rolePermission.count({where:{roleId:role.id,permissionCode:{startsWith:'payroll.'}}}),0);
    await db.rolePermission.create({data:{roleId:role.id,permissionCode:'payroll.read'}});
    const a=await db.user.findUnique({where:{username:'demo.admin'},include:userInclude});
    assert.equal(scopeFor(a,'payroll.read'),undefined);
    assert.ok(!(await request('/auth/me','GET',undefined,admin)).data.permissions.includes('payroll.read'));
    await db.rolePermission.delete({where:{roleId_permissionCode:{roleId:role.id,permissionCode:'payroll.read'}}});
    assert.equal((await request('/auth/me','GET',undefined,admin)).data.businessConfig.baseCurrency,'CNY');
  });
  await t.test('未登录/普通员工/管理员不能用普通角色接口授敏感权',async()=>{
    assert.equal((await request('/org/roles')).status,401);
    const body={code:'CUSTOM_PAY',name:'测试角色',scope:'ALL',permissionCodes:['payroll.read']};
    assert.equal((await request('/org/roles','POST',body,employee)).status,403);
    assert.equal((await request('/org/roles','POST',body,admin)).status,403);
    await assert.rejects(()=>changeSensitiveGrant(db,input({permission:'finance.unknown'})));
  });
  await t.test('授权验证双人凭据、自审及初始/禁用状态',async()=>{
    delete process.env.SENSITIVE_APPROVER_IDS;
    await assert.rejects(()=>changeSensitiveGrant(db,input()));
    process.env.SENSITIVE_APPROVER_IDS=boss.id;
    await assert.rejects(()=>changeSensitiveGrant(db,input({approverPassword:'not-valid'})));
    await assert.rejects(()=>changeSensitiveGrant(db,input({username:'demo.purchase'})));
    await assert.rejects(()=>changeSensitiveGrant(db,input({username:'demo.boss'})));
    await db.user.update({where:{id:user.id},data:{enabled:false}});
    await assert.rejects(()=>changeSensitiveGrant(db,input()));
    await db.user.update({where:{id:user.id},data:{enabled:true}});
  });
  await t.test('授权事务、同审批幂等、范围及会话撤销',async()=>{
    const i=input(); const parallel=await Promise.all([changeSensitiveGrant(db,i),changeSensitiveGrant(db,i)]);
    assert.equal(parallel.filter(r=>r.changed).length,1);
    assert.equal((await changeSensitiveGrant(db,i)).changed,false);
    await assert.rejects(()=>changeSensitiveGrant(db,{...i,scope:'ALL'}));
    assert.equal((await request('/auth/me','GET',undefined,employee)).status,401);
    const fresh=await db.user.findUnique({where:{id:user.id},include:userInclude});
    assert.equal(scopeFor(fresh,'payroll.read'),'SELF'); employee=await login(user.username);
  });
  await t.test('密码找回、普通角色分配、调部门均不能绕过敏感授权',async()=>{
    const role=await db.role.findUnique({where:{code:`SENSITIVE_${user.id.replaceAll('-','')}`}});
    assert.equal((await request(`/org/accounts/${user.id}/password-reset`,'POST',{currentPassword:info('demo.admin').password,reason:'虚构身份核验',identityVerified:true},admin)).status,403);
    assert.equal((await request(`/org/accounts/${boss.id}/password-reset`,'POST',{currentPassword:info('demo.admin').password,reason:'虚构审批人核验',identityVerified:true},admin)).status,403);
    const e=await db.employee.findUnique({where:{id:user.employeeId}});
    assert.equal((await request(`/org/employees/${e.id}`,'PATCH',{employeeNo:e.employeeNo,name:e.name,departmentId:e.departmentId,positionId:e.positionId,active:true},admin)).status,403);
    const other=await db.user.findUnique({where:{username:'demo.other'}});
    assert.equal((await request(`/org/accounts/${other.id}`,'PATCH',{roleIds:[role.id]},admin)).status,403);
    assert.equal(await db.passwordResetToken.count({where:{userId:user.id}}),0);
    const token=randomBytes(32).toString('hex');
    await db.passwordResetToken.create({data:{userId:boss.id,issuedById:(await db.user.findUnique({where:{username:'demo.admin'}})).id,tokenHash:digest(token),credentialDigest:digest(boss.passwordHash),expiresAt:new Date(Date.now()+60000)}});
    const pre=await fetch(url+'/auth/csrf'), data=await pre.json();
    assert.equal((await request('/auth/reset-password','POST',{token,newPassword:randomBytes(24).toString('hex')},{cookie:pre.headers.getSetCookie()[0].split(';')[0],csrfToken:data.csrfToken})).status,409);
  });
  await t.test('职责分离与撤权立即失效，审计不含凭据',async()=>{
    await changeSensitiveGrant(db,input({permission:'payroll.write'}));
    await assert.rejects(()=>changeSensitiveGrant(db,input({permission:'payroll.approve'})));
    await changeSensitiveGrant(db,input({permission:'payroll.write',action:'revoke'}));
    employee=await login(user.username);
    await changeSensitiveGrant(db,input({action:'revoke'}));
    assert.equal((await request('/auth/me','GET',undefined,employee)).status,401);
    assert.equal(scopeFor(await db.user.findUnique({where:{id:user.id},include:userInclude}),'payroll.read'),undefined);
    const logs=JSON.stringify(await db.auditLog.findMany({where:{action:{startsWith:'sensitive.'}}}));
    assert.ok(logs.includes('sensitive.approval.applied'));
    for(const a of accounts) assert.equal(logs.includes(a.password),false);
  });
});
