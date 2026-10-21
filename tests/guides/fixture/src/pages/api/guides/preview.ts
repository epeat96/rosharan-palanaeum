export const prerender = false;
import { renderGuideMarkdown } from '../../../../../../../src/lib/guide-markdown';
export async function POST({ request }: { request: Request }) { return Response.json({ html: renderGuideMarkdown((await request.json()).content) }); }
