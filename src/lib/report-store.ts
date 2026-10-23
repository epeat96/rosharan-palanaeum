import type { Pool } from 'pg';
import { runDbTransaction } from './db-transaction';
import { readSnapshot, ReportError, type Snapshot } from './report-snapshot';
import type { UserAuth } from './permissions';
import { isFactionName, type ReportFactionIdentity } from './report-faction';
export interface HistoryQuery {limit:number;offset:number;q:string;sort:'updated'|'created'|'name';direction:'asc'|'desc';archived:'active'|'archived'|'all'}
export interface SaveReport {operation:'create'|'replace'|'version'; name:string; id?:string; expectedRevision?:number; snapshot:Snapshot}
const currentColumns = 'id,name,faction_id,revision,created_at,updated_at,created_by,updated_by,archived_at,parent_id,snapshot_trust,war_result,data';
function factionMetadata(row:any): ReportFactionIdentity {
  const meta = row.report_meta ?? row.data?.meta;
  // Both IDs come from storage, never from the viewer's current session.
  const storedId = row.faction_id == null ? undefined : Number(row.faction_id); // pg returns bigint as text.
  const id = meta?.ourFactionId ?? storedId;
  const validId = Number.isSafeInteger(id) && id > 0 && (storedId === undefined || id === storedId);
  return {
    ourFactionId: validId ? id : null,
    ourFactionName: validId && meta?.ourFactionId === id && isFactionName(meta?.ourFactionName) ? meta.ourFactionName : null,
    opposingFactionName: isFactionName(meta?.opposingFactionName) ? meta.opposingFactionName : null,
  };
}
const metadata = (row:any) => ({id:row.id,name:row.name,revision:row.revision,created_at:row.created_at == null ? null : Number(row.created_at),updated_at:row.updated_at == null ? null : Number(row.updated_at),created_by:row.created_by === null ? null : Number(row.created_by),updated_by:row.updated_by === null ? null : Number(row.updated_by),archived_at:row.archived_at === null ? null : Number(row.archived_at),war_result:row.war_result,parent_id:row.parent_id,trust:row.snapshot_trust,...factionMetadata(row)});
const conflict = (): never => { throw new ReportError(409,'Report changed. Reload its latest revision before retrying.'); };
const validateRevision = (v:any) => { if (!Number.isSafeInteger(v) || v < 1) throw new ReportError(400,'expectedRevision must be a positive integer.'); };
const pagination = (q:{limit:number;offset:number}) => { if (!Number.isSafeInteger(q.limit)||q.limit<1||q.limit>100||!Number.isSafeInteger(q.offset)||q.offset<0||q.offset>100000) throw new ReportError(400,'Invalid history pagination.'); };
export class ReportStore {
  constructor(private pool:Pick<Pool,'connect'|'query'>) {}
  async save(actor:UserAuth,input:SaveReport) {
    const snapshot = readSnapshot(input.snapshot,actor.factionId);
    if (snapshot.provenance.trust !== 'server-generated' || (snapshot as any).payout) throw new ReportError(400,'A verified server snapshot is required.');
    if (!['create','replace','version'].includes(input.operation) || typeof input.name !== 'string'||!input.name.trim()||input.name.length>200) throw new ReportError(400,'Invalid report operation or name.');
    return runDbTransaction(this.pool,async client => {
      let row:any;
      if(input.operation !== 'create') {
        validateRevision(input.expectedRevision);
        const found=await client.query(`SELECT ${currentColumns} FROM reports WHERE id=$1 AND faction_id=$2 FOR UPDATE`,[input.id,actor.factionId]);
        row=found.rows[0]; if(!row) throw new ReportError(404,'Report not found.');
        if(row.snapshot_trust !== 'server-generated') throw new ReportError(409,'Historical legacy reports are read-only.');
        if(row.revision!==input.expectedRevision) conflict();
      }
      const now=Math.floor(Date.now()/1000);
      if(input.operation === 'replace') {
        if(row.archived_at!==null) throw new ReportError(409,'Restore the report before replacing it.');
        if(row.data?.payout) throw new ReportError(409,'Reports with accepted payout history cannot be replaced. Create a new version.');
        if(row.name!==input.name) throw new ReportError(400,'Replacement must keep its existing name; use version for a new name.');
        const previous={...metadata(row),data:row.data};
        const updated=await client.query("UPDATE reports SET data=$3,war_result=$4,revision=revision+1,updated_at=$5,updated_by=$6,snapshot_trust='server-generated',versions=versions || $7::jsonb WHERE id=$1 AND faction_id=$2 RETURNING *",
          [row.id,actor.factionId,JSON.stringify(snapshot),snapshot.warResult,now,actor.id,JSON.stringify([previous])]);
        return metadata(updated.rows[0]);
      }
      const inserted=await client.query("INSERT INTO reports(name,faction_id,created_at,updated_at,created_by,updated_by,data,war_result,snapshot_trust,parent_id) VALUES($1,$2,$3,$3,$4,$4,$5,$6,'server-generated',$7) ON CONFLICT(name,faction_id) DO NOTHING RETURNING *",
        [input.name,actor.factionId,now,actor.id,JSON.stringify(snapshot),snapshot.warResult,row?.id ?? null]);
      if(!inserted.rows.length) {
        const existing=(await client.query('SELECT id,name,revision FROM reports WHERE name=$1 AND faction_id=$2',[input.name,actor.factionId])).rows[0];
        throw new ReportError(409,'Report name already exists, including archived reports. Choose replace or a distinct version name.',existing);
      }
      return metadata(inserted.rows[0]);
    });
  }
  async archive(actor:UserAuth,id:string,expectedRevision:number,archived:boolean) {
    validateRevision(expectedRevision);
    return runDbTransaction(this.pool,async client => {
      const found=await client.query(`SELECT ${currentColumns} FROM reports WHERE id=$1 AND faction_id=$2 FOR UPDATE`,[id,actor.factionId]);
      const row=found.rows[0]; if(!row) throw new ReportError(404,'Report not found.');
      if(row.snapshot_trust !== 'server-generated') throw new ReportError(409,'Historical legacy reports are read-only.');
      if(row.revision!==expectedRevision) conflict();
      if((row.archived_at!==null)===archived) throw new ReportError(409,archived?'Report is already archived.':'Report is already active.');
      const now=Math.floor(Date.now()/1000);
      const updated=await client.query('UPDATE reports SET archived_at=$3,revision=revision+1,updated_at=$4,updated_by=$5,versions=versions || $6::jsonb WHERE id=$1 AND faction_id=$2 RETURNING *',
        [id,actor.factionId,archived?now:null,now,actor.id,JSON.stringify([{...metadata(row),data:row.data}])]);
      return metadata(updated.rows[0]);
    });
  }
  async load(factionId:number,id:string,revision?:number,byName=false):Promise<any> {
    if(revision!==undefined) validateRevision(revision);
    // Fetch only the requested historical JSON; avoid transferring all revisions.
    const result=await this.pool.query(`SELECT id,name,faction_id,revision,created_at,updated_at,created_by,updated_by,archived_at,parent_id,snapshot_trust,war_result,
      CASE WHEN $3::integer IS NULL OR revision=$3 THEN data ELSE (SELECT v->'data' FROM jsonb_array_elements(versions) v WHERE (v->>'revision')::integer=$3) END AS data,
      CASE WHEN $3::integer IS NULL OR revision=$3 THEN NULL ELSE (SELECT v-'data' FROM jsonb_array_elements(versions) v WHERE (v->>'revision')::integer=$3) END AS historical
      FROM reports WHERE ${byName?'name':'id'}=$1 AND faction_id=$2`,[id,factionId,revision??null]);
    const row=result.rows[0]; if(!row||!row.data) throw new ReportError(404,'Report or revision not found.');
    const meta=row.historical??metadata(row);
    const snapshot=readSnapshot({...row.data,warResult:row.historical?.war_result??row.war_result},factionId,meta.trust==='server-generated');
    return {...snapshot,report:{...meta,...factionMetadata(row)}};
  }
  async list(factionId:number,q:HistoryQuery) {
    pagination(q);
    if(typeof q.q!=='string'||q.q.length>200||!['updated','created','name'].includes(q.sort)||!['asc','desc'].includes(q.direction)||!['active','archived','all'].includes(q.archived)) throw new ReportError(400,'Invalid history filters.');
    const sort={updated:'updated_at',created:'created_at',name:'lower(name)'}[q.sort];
    const archive=q.archived==='all'?'TRUE':q.archived==='active'?'archived_at IS NULL':'archived_at IS NOT NULL';
    const rows=(await this.pool.query(`SELECT id,name,faction_id,revision,created_at,updated_at,created_by,updated_by,archived_at,parent_id,snapshot_trust,war_result,data->'meta' AS report_meta FROM reports WHERE faction_id=$1 AND ${archive} AND strpos(lower(name),lower($2))>0 ORDER BY ${sort} ${q.direction==='asc'?'ASC':'DESC'} NULLS LAST,id ASC LIMIT $3 OFFSET $4`,[factionId,q.q,q.limit+1,q.offset])).rows;
    return {rows:rows.slice(0,q.limit).map(metadata),hasMore:rows.length>q.limit};
  }
  async history(factionId:number,id:string,q:{limit:number;offset:number}) {
    pagination(q);
    const rows=await this.pool.query(`SELECT v FROM reports r CROSS JOIN LATERAL (SELECT jsonb_build_object('id',id,'name',name,'revision',revision,'updated_at',updated_at,'updated_by',updated_by,'created_at',created_at,'archived_at',archived_at,'war_result',war_result,'trust',snapshot_trust) AS v UNION ALL SELECT value-'data' FROM jsonb_array_elements(r.versions)) h WHERE r.id=$1 AND faction_id=$2 ORDER BY (v->>'revision')::integer DESC LIMIT $3 OFFSET $4`,[id,factionId,q.limit+1,q.offset]);
    if(!rows.rows.length) { const exists=await this.pool.query('SELECT 1 FROM reports WHERE id=$1 AND faction_id=$2',[id,factionId]); if(!exists.rows.length) throw new ReportError(404,'Report not found.'); }
    return Object.assign(rows.rows.slice(0,q.limit).map(r=>r.v),{hasMore:rows.rows.length>q.limit});
  }
}
