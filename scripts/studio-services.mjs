// Public connection settings only. Never place access tokens or project data here.
export const productionHistoryURL='https://qualivision-history-reader-783931881891.us-central1.run.app/google-revision';
export function studioServices(env={}){
  const history=String(env.VITE_GOOGLE_HISTORY_URL??productionHistoryURL).trim();
  if(history){
    const url=new URL(history);
    if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/google-revision')
      throw Error('Production history reader must be an HTTPS /google-revision URL without credentials, query or fragment.');
  }
  return {'import.meta.env.VITE_GOOGLE_CLIENT_ID':JSON.stringify(env.VITE_GOOGLE_CLIENT_ID||''),
    'import.meta.env.VITE_GOOGLE_HISTORY_URL':JSON.stringify(history)};
}
