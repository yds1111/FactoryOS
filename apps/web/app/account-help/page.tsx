export default function AccountHelp() {
  return <main className="account-help"><h1>账号怎么开通和管理？</h1><p>FactoryOS是企业内部系统，由管理员开通员工账号，不开放匿名自助注册。</p>
    <section><h2>我是员工：申请开通账号</h2><ol><li>向公司管理员提供姓名、员工编号和所属部门。</li><li>管理员建立员工档案、选择角色，并创建登录账号。</li><li>通过公司内部渠道领取账号和初始密码，<a href="/organization">登录</a>后立即修改初始密码。</li></ol><p>忘记账号名称时，请联系管理员按姓名或员工编号查询，不要创建重复账号。</p></section>
    <section><h2>我是管理员：创建与管理账号</h2><ol><li>先到<a href="/organization?tab=departments">组织管理</a>建立部门、岗位，再到<a href="/organization?tab=employees">员工档案</a>添加员工。</li><li>打开<a href="/account-management">账号管理</a>，点击“创建账号”，绑定员工并选择角色。</li><li>设置至少12个字符的临时密码，私下交给本人；系统要求首次登录改密。</li><li>员工离职时停用账号，岗位调整时修改角色；所有旧会话立即失效，历史业务保留。</li></ol><p>账号管理页面还可以按账号、姓名或员工编号查询，以及处理忘记密码申请。第一次安装系统时，需要服务器负责人按README执行一次性管理员初始化。</p></section>
    <section><h2>修改或找回密码</h2><p>记得当前密码：点击页面顶部的<a href="/account">修改密码</a>。</p><p>忘记密码：打开<a href="/forgot-password">忘记密码</a>提交账号，联系管理员核实身份并领取15分钟内有效的一次性链接。</p><p>重置成功后，所有设备需要重新登录。系统不会显示原密码，也不会通过未配置的邮箱或短信发送验证码。</p></section>
  </main>;
}
