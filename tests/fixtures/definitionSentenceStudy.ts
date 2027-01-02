import {reportCheckFixture} from './reportCheckStudy';
import {findingInputs,reviewFinding} from '../../prototype/claimDependencies';
import {freezeReport,reportInputToken} from '../../prototype/reportVersions';
import {defaultReportOptions} from '../../prototype/reporting';

export function definitionSentenceFixture(){
  let s=reportCheckFixture();s.id='synthetic-definition-sentence-20270101';s.title='SYNTHETIC · definition impact and sentence checks';
  const f=s.report!.findings.find(f=>f.id==='finding-ab')!;
  f.interpretation='Interpretation A covers 30% of eligible time. Interpretation B covers 20%. This is a synthetic comparison.';
  s.report!.findings.find(f=>f.id==='finding-excerpt')!.interpretation='The transcript says “Compare”. This is a synthetic excerpt.';
  s.report!.title=s.title;
  for(const finding of s.report!.findings)s=reviewFinding(s,finding.id,findingInputs(s,finding));
  // Freeze the prior manual review before opting in to the new per-sentence UI.
  const resolved={...s,analysisResults:s.analysisResults!.map(a=>{const {recipe,...rest}=a;return rest})};
  s=freezeReport(s,resolved,defaultReportOptions,reportInputToken(s));
  return s;
}
