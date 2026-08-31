import fs from 'fs';
import path from 'path';
import { db } from './src/lib/db.ts';
import { guides } from './src/lib/schema.ts';

async function seed() {
  const content = fs.readFileSync(path.join(process.cwd(), 'src/content/guides/oc-primer.md'), 'utf-8');
  
  // Quick parse frontmatter
  const lines = content.split('\n');
  const bodyStart = lines.indexOf('---', 1) + 1;
  const body = lines.slice(bodyStart).join('\n').trim();

  await db.insert(guides).values({
    slug: 'oc-primer',
    title: 'Organised Crime — A Knight\'s Primer',
    description: 'Everything a new Knight needs to know about participating in Organised Crime runs, payout splits, and maximising XP gains.',
    author: 'NNescio',
    pubDate: new Date('2026-07-01').getTime(),
    tags: ["OC", "beginner", "income"],
    featured: true,
    content: body
  }).onConflictDoUpdate({
    target: guides.slug,
    set: {
      title: 'Organised Crime — A Knight\'s Primer',
      content: body
    }
  });

  console.log('Seeded oc-primer successfully.');
  process.exit(0);
}

seed().catch(console.error);
