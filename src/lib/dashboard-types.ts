import type { ReportFactionIdentity } from './report-faction';

export interface DashboardCounts { members: number; online: number; hospitalized: number }
export interface DashboardRoster {
  state: 'fresh' | 'stale' | 'permission' | 'reconnect' | 'unavailable';
  source: string;
  counts: DashboardCounts | null;
  updatedAt: number | null;
  retryAt: number | null;
}
export interface DashboardLibrary {
  reports: ({ id: string; name: string; createdAt: number | null; updatedAt: number | null } & ReportFactionIdentity)[];
  guides: { slug: string; title: string; updatedAt: number }[];
}
export interface DashboardData {
  faction: { id: number; name: string };
  roster: DashboardRoster;
  library: DashboardLibrary & { state: 'ready' | 'unavailable' };
}
