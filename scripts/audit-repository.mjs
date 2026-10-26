import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
const git=args=>execFileSync('git',args,{maxBuffer:10_000_000}).toString();
const api=createRequire(resolve('apps/api/package.json'));
const knownSecrets=[];
for(const file of ['.env','.env.demo']) {
  try {
    const env=api('dotenv').parse(await readFile(file));
    if(env.POSTGRES_PASSWORD?.length>=12)knownSecrets.push(env.POSTGRES_PASSWORD);
    if(env.DATABASE_URL)knownSecrets.push(decodeURIComponent(new URL(env.DATABASE_URL).password));
  } catch(error) {if(error.code!=='ENOENT')throw error;}
}
const rules={privateKey:/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,token:/\b(?:ghp_[A-Za-z0-9]{30,}|AKIA[A-Z0-9]{16}|sk-[A-Za-z0-9]{32,})\b/,personalNumber:/(?<![\w])(?:1[3-9]\d{9}|[1-9]\d{16}[\dXx])(?![\w])/};
const findings=[];
function inspect(file,text,revision) {
  for(const [rule,pattern] of Object.entries(rules)) if(pattern.test(text))findings.push({file,revision,rule});
  if(knownSecrets.some(s=>s.length>=12&&text.includes(s)))findings.push({file,revision,rule:'known-local-secret'});
  for(const match of text.matchAll(/postgres(?:ql)?:\/\/[^\s/:]+:([^\s@]{8,})@/g)) if(!/\$\{|process\.|password|encodeURIComponent/.test(match[0]))findings.push({file,revision,rule:'credential-url'});
  if(/(^|\/)(work|backups|pgdata|node_modules|dist|\.next|\.next-validation)\//.test(file)||/(^|\/)\.env(?:\.|$)/.test(file)&&file!=='.env.example')findings.push({file,revision,rule:'forbidden-file'});
}
const candidates=[...new Set(git(['ls-files','--cached','--others','--exclude-standard','-z']).split('\0').filter(Boolean))];
for(const file of candidates)inspect(file,(await readFile(file)).toString(),'working-tree');
const commits=git(['rev-list','--all']).trim().split('\n');let historyObjects=0;
for(const commit of commits)for(const file of git(['ls-tree','-r','--name-only','-z',commit]).split('\0').filter(Boolean)){inspect(file,git(['show',`${commit}:${file}`]),commit);historyObjects++;}
const result={candidates:candidates.length,commits:commits.length,historyObjects,findings,limitations:'规则扫描及已知本机凭据比对，不能代替人工审阅；只输出命中文件及规则，不输出秘密。'};
await writeFile('work/r0-repository-audit.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));if(findings.length)process.exitCode=1;
