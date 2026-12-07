const assert = require('node:assert/strict');
const { test } = require('node:test');
const { businessDate } = require('@factoryos/shared');
const { managementFixture } = require('./support/management.cjs');

test('R7-E 固定资产和折旧模拟', { skip: process.env.ASSETS_INTEGRATION !== '1' }, async t => {
  const { db, login, grant, admin, owner, send, ok, input, action } = await managementFixture(t);
  const prefix = '/assets/';
  const today = businessDate();
  const employee = await db.user.findUniqueOrThrow({ where:{username:'demo.supervisor'},include:{employee:true} });
  const person = await db.user.findUniqueOrThrow({ where:{username:'demo.quality'},include:{employee:true} });
  const external = await db.user.findUniqueOrThrow({ where:{username:'demo.other'},include:{employee:true} });
  const departmentId = employee.employee.departmentId;
  const date = new Date(today);
  const month = offset => {
    const start = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset,1));
    const end = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+offset+1,0));
    return { startsOn:start.toISOString().slice(0,10),endsOn:end.toISOString().slice(0,10) };
  };
  const acceptOn = month(-4).startsOn;
  let writer, reviewer, other, poster, book, rule, card, periods, equipment;

  await t.test('显式资产权限与账套范围、设备真实关联', async () => {
    for (const actor of [admin,owner]) assert.equal((await send(prefix+'options',actor)).status,403);
    await login('demo.supervisor');
    for (const perm of ['finance.asset.read','finance.asset.write','finance.asset.review','finance.period.manage','finance.book.manage','finance.journal.write'])
      await grant('demo.supervisor',perm);
    await login('demo.quality');
    for (const perm of ['finance.asset.read','finance.asset.review','finance.journal.review']) await grant('demo.quality',perm);
    await login('demo.finance');
    await grant('demo.finance','finance.journal.simulate');
    await login('demo.other');
    await grant('demo.other','finance.asset.read');
    const role = await ok('/org/roles',admin,{code:'ASSET_SOURCE_TEST',name:'虚构设备来源读取',scope:'DEPARTMENT',permissionCodes:['equipment.read']});
    await db.userRole.create({data:{userId:employee.id,roleId:role.id}});
    writer=await login('demo.supervisor');
    reviewer=await login('demo.quality');
    poster=await login('demo.finance');
    other=await login('demo.other');
    book=await ok('/accounting/books',writer,input({code:'SIM-ASSETS-R7E',name:'虚构资产账套',entityName:'虚构主体',departmentId,
      startsOn:acceptOn,standardChoice:'UNCONFIRMED',taxpayerChoice:'UNCONFIRMED'}));
    assert.equal((await send(prefix+'cards?bookId='+book.id,other)).status,404);
    rule=await ok(prefix+'rules',writer,input({bookId:book.id,title:'虚构三月模拟',months:3,residualRate:'10.00',effectiveOn:acceptOn}));
    const center=await db.workCenter.create({data:{code:'FA-WC',name:'虚构关联工作中心',departmentId,dailyMinutes:400,createdById:employee.id}});
    equipment=await db.equipment.create({data:{code:'FA-EQ',name:'虚构关联设备',model:'虚构规格',workCenterId:center.id,
      checkEveryDays:7,commissionedOn:new Date(acceptOn),createdById:employee.id}});
    const body=input({bookId:book.id,ruleId:rule.id,departmentId,custodianId:employee.employeeId,equipmentId:equipment.id,
      originalValue:'100.01',name:'虚构设备资产卡片'});
    assert.equal((await send(prefix+'cards',writer,{...body,originalValue:'10.005'})).status,400);
    card=await ok(prefix+'cards',writer,body);
    assert.deepEqual(await ok(prefix+'cards',writer,body),card);
    assert.equal((await send(prefix+'cards',writer,input(body))).status,409);
  });

  await t.test('独立验收、保管调拨和盘点保留历史，设备台账不重写', async () => {
    const path=prefix+'cards/'+card.id+'/actions/';
    const op=(actor,kind,fields={})=>send(path+kind,actor,input({revision:card.revision,businessDate:acceptOn,note:'虚构资产办理依据',...fields}));
    assert.equal((await op(writer,'accept')).status,403);
    card=(await op(reviewer,'accept')).data;
    assert.equal(card.status,'ACTIVE');
    assert.equal((await op(writer,'transfer',{departmentId:external.employee.departmentId,custodianId:external.employeeId})).status,403);
    card=(await op(writer,'transfer',{departmentId,custodianId:person.employeeId})).data;
    assert.equal(card.status,'ACTIVE');
    card=(await op(writer,'count_found')).data;
    card=(await op(writer,'count_difference')).data;
    const detail=await ok(prefix+'cards/'+card.id,reviewer);
    assert.equal(detail.custodian.name,person.employee.name);
    assert.deepEqual(new Set(detail.actions.map(row=>row.kind)),new Set(['ACCEPT','TRANSFER','COUNT_FOUND','COUNT_DIFFERENCE']));
    assert.equal((await db.equipment.findUniqueOrThrow({where:{id:equipment.id}})).workCenterId,equipment.workCenterId);
    await assert.rejects(db.fixedAsset.update({where:{id:card.id},data:{originalValue:'9.00',revision:{increment:1}}}));
  });

  await t.test('每期一次、跨期保留分位差额、锁期与会计边界', async () => {
    periods=[];
    for(const offset of [-3,-2,-1]){
      const period=month(offset);
      periods.push(await ok('/accounting/books/'+book.id+'/periods',writer,input({...period,code:period.startsOn.slice(0,7)})));
    }
    const openingPeriod=await ok('/accounting/books/'+book.id+'/periods',writer,input({...month(-4),code:acceptOn.slice(0,7)}));
    let opening=await ok('/accounting/books/'+book.id+'/journals',writer,input({periodId:openingPeriod.id,kind:'OPENING',
      businessDate:acceptOn,description:'虚构零期初',evidenceReference:'FICTIONAL-ZERO',zeroOpening:true,lines:[]}));
    const openingPath='/accounting/journals/'+opening.id+'/actions/';
    opening=await ok(openingPath+'submit',writer,action(opening));
    opening=await ok(openingPath+'review',reviewer,action(opening));
    opening=await ok(openingPath+'post',poster,action(opening));
    assert.equal(opening.status,'POSTED');
    const path=prefix+'cards/'+card.id+'/depreciate';
    assert.equal((await send(path,writer,input({periodId:periods[1].id}))).status,409);
    const args=input({periodId:periods[0].id});
    const results=await Promise.all([args,input(args)].map(body=>send(path,writer,body)));
    assert.deepEqual(results.map(row=>row.status).sort(),[201,409]);
    let row=results.find(row=>row.status===201).data;
    const review=prefix+'depreciation/'+row.id+'/review';
    assert.equal((await send(review,writer,action(row))).status,403);
    const lock='/accounting/periods/'+periods[0].id+'/lock';
    assert.equal((await send(lock,writer,action(periods[0]))).status,409);
    assert.equal((await ok(review,reviewer,action(row))).status,'REVIEWED');
    assert.equal((await ok(lock,writer,action(periods[0]))).status,'LOCKED');
    assert.equal((await send(path,writer,input({periodId:periods[0].id}))).status,409);
    for(const period of periods.slice(1)){
      row=await ok(path,writer,input({periodId:period.id}));
      await ok(prefix+'depreciation/'+row.id+'/review',reviewer,action(row));
    }
    const rows=await db.assetDepreciation.findMany({where:{assetId:card.id},orderBy:{ordinal:'asc'}});
    assert.deepEqual(rows.map(row=>row.amount.toFixed(2)),['30.00','30.00','30.01']);
    assert.equal(await db.journal.count({where:{bookId:book.id}}),1);
    assert.equal(await db.accountingEvent.count({where:{bookId:book.id}}),0);
    const dispose=prefix+'cards/'+card.id+'/actions/dispose';
    assert.equal((await send(dispose,reviewer,input({revision:card.revision,businessDate:month(-2).endsOn,note:'虚构倒签处置'}))).status,409);
    assert.equal((await ok(dispose,reviewer,input({revision:card.revision,businessDate:today,note:'虚构批准处置'}))).status,'DISPOSED');
    await assert.rejects(db.assetDepreciation.delete({where:{id:rows[0].id}}));
  });
});
