import { ImportJobsPanel } from '../../../../src/components/war/ImportJobsPanel';
const identity='7:55523';
export default function ImportBudget() {
 return <ImportJobsPanel identityKey={identity} isIdentityCurrent={key=>key===identity}
  resolveSource={async()=>({version:1,from:1,to:1000,warId:null,warResult:'unknown'})} disabled={false} onBusyChange={()=>{}} />;
}
