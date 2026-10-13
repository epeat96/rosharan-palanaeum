// Disposable, API-free browser fixture: bundled by build-preview.mjs after an Astro build.
import { createRoot } from 'react-dom/client';
import { DeviationChart } from '../../src/components/war/DeviationChart';
import { LossesChart } from '../../src/components/war/LossesChart';
import { downloadCsv } from '../../src/lib/csv-export';
import { buildWarCsvExport } from '../../src/lib/csv-war-report';
import { member, report } from './fixtures';

const members = [
  member({ attackerId: 1, member: 'Kaladin', inside: 8, validOutside: 2, defensiveRevives: 1, offensiveRevives: 2, defensiveHosps: 4, validScore: 21, losses: 3 }),
  member({ attackerId: 2, member: 'Shallán #50%', inside: 2, validOutside: 1, defensiveHosps: 3, validScore: 6, losses: 1 }),
  member({ attackerId: 3, member: 'Zero scorer' }),
];
const fixture = report();
const download = () => {
  const exported = buildWarCsvExport(fixture, 'Bridge Four #50%', 'attacks');
  downloadCsv(exported.blob, exported.filename);
};
createRoot(document.getElementById('root')!).render(<main className="max-w-6xl mx-auto p-4 space-y-8">
  <h1 className="text-primary text-xl">Chart and CSV regression preview (disposable data)</h1>
  <button className="btn btn-primary" onClick={download}>Download attack fixture CSV</button>
  <DeviationChart members={members} meta={{ ...fixture.meta, factionMeanValidScore: 13.5 }} />
  <LossesChart members={members} />
</main>);
