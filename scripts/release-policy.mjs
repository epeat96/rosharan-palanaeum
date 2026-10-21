import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export function evaluateScan(report, exceptions, image, now = new Date()) {
 if (report?.SchemaVersion !== 2 || !Array.isArray(report.Results)) throw new Error('Invalid vulnerability scan results');
 if (!Array.isArray(exceptions) || !['runtime','migration'].includes(image)) throw new Error('Invalid exception policy');
 const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toISOString().slice(0,10) === value ? Date.parse(value) : NaN;
 const relevant=[];
 for (const item of exceptions) {
  const created=date(item.created), expires=date(item.expires);
  if (!['runtime','migration'].includes(item.image) || !/^CVE-\d{4}-\d+$/.test(item.vulnerability) || !/^[\w@/.+:-]+$/.test(item.package) || !item.owner?.trim() || !item.reason?.trim() || !Number.isFinite(created) || !Number.isFinite(expires) || created>now.getTime() || expires<=now.getTime() || expires<=created || expires-created>30*86400000) throw new Error('Invalid or expired image security exception');
  if (item.image === image) relevant.push(item);
 }
 const used=new Set(); const blocked=[]; const accepted=[];
 for (const result of report.Results) {
  if (!result || (result.Vulnerabilities !== undefined && !Array.isArray(result.Vulnerabilities))) throw new Error('Invalid vulnerability scan entry');
  for (const v of result.Vulnerabilities ?? []) {
   if (typeof v.VulnerabilityID !== 'string' || typeof v.PkgName !== 'string' || !['UNKNOWN','LOW','MEDIUM','HIGH','CRITICAL'].includes(v.Severity)) throw new Error('Invalid vulnerability scan finding');
   if (!['HIGH','CRITICAL'].includes(v.Severity)) continue;
   const index=relevant.findIndex(e=>e.vulnerability === v.VulnerabilityID && e.package === v.PkgName);
   const safe={vulnerability:v.VulnerabilityID,package:v.PkgName,severity:v.Severity};
   if (index>=0) {used.add(index); accepted.push({...safe,expires:relevant[index].expires});} else blocked.push(safe);
  }
 }
 if (used.size !== relevant.length) throw new Error('Unused image security exception must be removed');
 return {image,passed:blocked.length===0,threshold:['HIGH','CRITICAL'],blocked,exceptions:accepted,evaluatedAt:now.toISOString()};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 try {
  const [scan,policy,image,output]=process.argv.slice(2);
  const result=evaluateScan(JSON.parse(readFileSync(scan,'utf8')),JSON.parse(readFileSync(policy,'utf8')),image);
  writeFileSync(output,JSON.stringify(result,null,2)+'\n');
  console.log(`Image security policy: ${result.passed?'passed':'blocked'} (${result.blocked.length} HIGH/CRITICAL findings)`);
  if (!result.passed) process.exitCode=1;
 } catch {console.error('Image security policy failed: invalid scan or invalid/expired exceptions');process.exitCode=1;}
}
