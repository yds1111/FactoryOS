import { Body, Controller, Get, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { AuthRequest, Require } from './policy';
import { OrgService } from './org.service';

@Controller('org')
export class OrgController {
  constructor(private readonly org: OrgService) {}
  @Get('departments') @Require('department.read')
  departments(@Req() req: AuthRequest) { return this.org.departments(req); }
  @Post('departments') @Require('department.write')
  addDepartment(@Req() req: AuthRequest, @Body() body: unknown) { return this.org.saveDepartment(req, body); }
  @Patch('departments/:id') @Require('department.write')
  editDepartment(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.org.saveDepartment(req, body, id); }
  @Get('positions') @Require('position.read')
  positions(@Req() req: AuthRequest) { return this.org.positions(req); }
  @Post('positions') @Require('position.write')
  addPosition(@Req() req: AuthRequest, @Body() body: unknown) { return this.org.savePosition(req, body); }
  @Patch('positions/:id') @Require('position.write')
  editPosition(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.org.savePosition(req, body, id); }
  @Get('employees') @Require('employee.read')
  employees(@Req() req: AuthRequest) { return this.org.employees(req); }
  @Get('employees/:id') @Require('employee.read')
  employee(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string) { return this.org.employee(req, id); }
  @Post('employees') @Require('employee.write')
  addEmployee(@Req() req: AuthRequest, @Body() body: unknown) { return this.org.saveEmployee(req, body); }
  @Patch('employees/:id') @Require('employee.write')
  editEmployee(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.org.saveEmployee(req, body, id); }
  @Get('accounts') @Require('account.manage')
  accounts() { return this.org.accounts(); }
  @Post('accounts') @Require('account.manage')
  addAccount(@Req() req: AuthRequest, @Body() body: unknown) { return this.org.createAccount(req, body); }
  @Patch('accounts/:id') @Require('account.manage')
  editAccount(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.org.updateAccount(req, id, body); }
  @Get('roles') @Require('role.manage')
  roles() { return this.org.roles(); }
  @Post('roles') @Require('role.manage')
  addRole(@Req() req: AuthRequest, @Body() body: unknown) { return this.org.saveRole(req, body); }
  @Patch('roles/:id') @Require('role.manage')
  editRole(@Req() req: AuthRequest, @Param('id', ParseUUIDPipe) id: string, @Body() body: unknown) { return this.org.saveRole(req, body, id); }
  @Get('permissions') @Require('role.manage')
  permissions() { return this.org.permissions(); }
  @Get('audit') @Require('audit.read')
  audit() { return this.org.audit(); }
}
