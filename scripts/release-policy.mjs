import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

function scanCoverage(report) {
 const text=value=>typeof value==='string' && value.trim().length>0;
 const os=report.Metadata?.OS;
 if(report.ArtifactType!=='container_image' || !text(report.ArtifactName) || !/^sha256:[a-f0-9]{64}$/.test(report.Metadata?.ImageID) || os?.Family!=='alpine' || !text(os.Name)) throw new Error('Invalid vulnerability scan coverage: expected Alpine container image metadata');
 const results=[];
 for(const result of report.Results) {
  if(!result || !text(result.Target) || !['os-pkgs','lang-pkgs'].includes(result.Class) || !text(result.Type) || !Array.isArray(result.Packages) || !result.Packages.length || result.Packages.some(p=>!p || !text(p.Name) || !text(p.Version))) throw new Error('Invalid vulnerability scan coverage: each result needs a target, class, type and populated package inventory');
  if(result.Vulnerabilities!==undefined && !Array.isArray(result.Vulnerabilities))throw new Error('Invalid vulnerability scan entry');
  results.push({target:result.Target,class:result.Class,type:result.Type,packages:result.Packages.length});
 }
 if(!results.some(r=>r.class==='os-pkgs' && r.type===os.Family) || !results.some(r=>r.class==='lang-pkgs' && r.type==='node-pkg')) throw new Error('Invalid vulnerability scan coverage: both Alpine OS and Node package results are required');
 return {imageId:report.Metadata.ImageID,os:{family:os.Family,name:os.Name},results};
}

export function evaluateScan(report, exceptions, image, now = new Date()) {
 if (report?.SchemaVersion !== 2 || !Array.isArray(report.Results)) throw new Error('Invalid vulnerability scan results');
 const coverage=scanCoverage(report);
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
   if (!v || typeof v.VulnerabilityID !== 'string' || !v.VulnerabilityID.trim() || typeof v.PkgName !== 'string' || !v.PkgName.trim() || !['UNKNOWN','LOW','MEDIUM','HIGH','CRITICAL'].includes(v.Severity)) throw new Error('Invalid vulnerability scan finding');
   if (!['HIGH','CRITICAL'].includes(v.Severity)) continue;
   const index=relevant.findIndex(e=>e.vulnerability === v.VulnerabilityID && e.package === v.PkgName);
   const safe={vulnerability:v.VulnerabilityID,package:v.PkgName,severity:v.Severity};
   if (index>=0) {used.add(index); accepted.push({...safe,expires:relevant[index].expires});} else blocked.push(safe);
  }
 }
 if (used.size !== relevant.length) throw new Error('Unused image security exception must be removed');
 return {image,passed:blocked.length===0,threshold:['HIGH','CRITICAL'],blocked,exceptions:accepted,coverage,evaluatedAt:now.toISOString()};
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
 const [scan,policy,image,output]=process.argv.slice(2);
 try {
  const result=evaluateScan(JSON.parse(readFileSync(scan,'utf8')),JSON.parse(readFileSync(policy,'utf8')),image);
  writeFileSync(output,JSON.stringify(result,null,2)+'\n');
  console.log(`Image security policy: ${result.passed?'passed':'blocked'} (${result.blocked.length} HIGH/CRITICAL findings)`);
  if (!result.passed) process.exitCode=1;
 } catch(error) {
  const reason=/^(Invalid vulnerability scan|Invalid exception policy|Invalid or expired image security exception|Unused image security exception)/.test(error.message)?error.message:'Unable to read or parse scan/exception policy';
  if(output)writeFileSync(output,JSON.stringify({image,passed:false,threshold:['HIGH','CRITICAL'],blocked:[],exceptions:[],errors:[reason],evaluatedAt:new Date().toISOString()},null,2)+'\n');
  console.error(`Image security policy failed: ${reason}`);process.exitCode=1;
 }
}
