export const intentKinds={unspecified:'Not specified',interpretation:'Alternative interpretation',correction:'Correction check',coexistence:'Coexisting labels'} as const;
export const intentDecisions={undecided:'Not decided',both:'Retain both readings',insufficient:'Insufficient evidence'} as const;
export type ComparisonIntent={version:1;kind:keyof typeof intentKinds;reason:string;decision:keyof typeof intentDecisions};
export function validComparisonIntent(value:unknown):value is ComparisonIntent{
 const v=value as ComparisonIntent;return !!v&&v.version===1&&Object.keys(v).every(k=>['version','kind','reason','decision'].includes(k))&&Object.hasOwn(intentKinds,v.kind)&&typeof v.reason==='string'&&v.reason.length<=2000&&Object.hasOwn(intentDecisions,v.decision);
}
export function comparisonIntentLabel(intent?:ComparisonIntent){return intent?intentKinds[intent.kind]+' · '+intentDecisions[intent.decision]:'Purpose not specified'}
