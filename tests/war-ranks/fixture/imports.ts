import { createImportJobApi } from '../../../src/lib/import-job-api.ts';
export const importJobApi=createImportJobApi({getStore:()=>({list:async()=>[]}) as any,recordEvent:async()=>{}});
