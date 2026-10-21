import { randomUUID } from 'node:crypto';
import { ReportError, type Snapshot } from './report-snapshot';
/** Disposable live-preview cache only; durable named reports always live in PG. */
export class SnapshotCache {
 private entries=new Map<string,{json:string;bytes:number;expires:number;factionId:number}>();private bytes=0;
 constructor(private options={maxEntries:128,maxBytes:32*1024*1024,ttlMs:7200_000,now:()=>Date.now()}) {}
 private remove(id:string){const entry=this.entries.get(id);if(entry){this.bytes-=entry.bytes;this.entries.delete(id);}}
 put(snapshot:Snapshot){
  for(const [id,e] of this.entries)if(e.expires<=this.options.now())this.remove(id);
  const json=JSON.stringify(snapshot);const bytes=Buffer.byteLength(json);if(bytes>this.options.maxBytes)throw new ReportError(413,'Snapshot exceeds preview capacity. Choose a narrower range.');
  while(this.entries.size>=this.options.maxEntries||this.bytes+bytes>this.options.maxBytes)this.remove(this.entries.keys().next().value!);
  const id=randomUUID();this.entries.set(id,{json,bytes,expires:this.options.now()+this.options.ttlMs,factionId:snapshot.provenance.factionId});this.bytes+=bytes;return id;
 }
 get(id:string,factionId:number):Snapshot {
  const entry=this.entries.get(id);if(!entry||entry.expires<=this.options.now()){this.remove(id);throw new ReportError(410,'Live snapshot expired. Load the war report again.');}
  if(entry.factionId!==factionId)throw new ReportError(404,'Report not found.');return JSON.parse(entry.json);
 }
}
export const liveSnapshotCache=new SnapshotCache();
