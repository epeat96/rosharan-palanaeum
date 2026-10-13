import { fetchTornApi } from './torn-api';

export interface ImportAuth { id: number; factionId: number }
export type ImportFetcher = (url: string, apiKey?: string) => Promise<Response>;

export class ImportError extends Error {
  constructor(message: string, public readonly status = 502) { super(message); }
}

/** Always resolve the supplied key afresh: no cached association survives replacement or revocation. */
export async function verifyImportCredential(
  apiKey: string,
  auth: ImportAuth,
  fetchApi: ImportFetcher = fetchTornApi,
  readJson: (response: Response) => Promise<any> = response => response.json(),
): Promise<{ userId: number; factionId: number }> {
  const url = new URL('https://api.torn.com/v2/user');
  url.searchParams.set('selections', 'basic,faction');
  url.searchParams.set('key', apiKey);
  let response: Response;
  try { response = await fetchApi(url.toString(), apiKey); }
  catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('Could not verify Torn credential');
  }
  if (!response.ok) throw new ImportError('Could not verify Torn credential');
  let data: any;
  try { data = await readJson(response); }
  catch (error) {
    if (error instanceof ImportError) throw error;
    throw new ImportError('Invalid Torn credential identity response');
  }
  if (data?.error) throw new ImportError('Invalid Torn credential', 401);
  const userId = data?.profile?.id;
  const factionId = data?.faction?.id;
  if (!Number.isSafeInteger(userId) || userId <= 0 || !Number.isSafeInteger(factionId) || factionId <= 0) {
    throw new ImportError('Invalid Torn credential identity response');
  }
  if (userId !== auth.id || factionId !== auth.factionId) {
    throw new ImportError('Torn credential owner or faction does not match the authenticated session', 403);
  }
  return { userId, factionId };
}
