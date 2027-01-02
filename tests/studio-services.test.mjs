import test from 'node:test';
import assert from 'node:assert/strict';
import {studioServices,productionHistoryURL} from '../scripts/studio-services.mjs';
test('published build includes the deployed history reader rather than silently omitting it',()=>{
  const config=studioServices({VITE_GOOGLE_CLIENT_ID:'public-oauth-client'});
  assert.equal(JSON.parse(config['import.meta.env.VITE_GOOGLE_HISTORY_URL']),productionHistoryURL);
  assert.equal(JSON.parse(config['import.meta.env.VITE_GOOGLE_CLIENT_ID']),'public-oauth-client');
  assert.deepEqual(Object.keys(config).sort(),['import.meta.env.VITE_GOOGLE_CLIENT_ID','import.meta.env.VITE_GOOGLE_HISTORY_URL']);
});
test('production endpoint overrides are explicit; invalid or credential-bearing endpoints fail the build',()=>{
  for(const value of ['http://localhost:5189/google-revision','https://secret@example.com/google-revision','https://example.com/google-revision?token=secret','https://example.com/other'])
    assert.throws(()=>studioServices({VITE_GOOGLE_HISTORY_URL:value}));
  assert.equal(JSON.parse(studioServices({VITE_GOOGLE_HISTORY_URL:''})['import.meta.env.VITE_GOOGLE_HISTORY_URL']),'');
});
