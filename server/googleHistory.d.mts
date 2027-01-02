import type {IncomingMessage,ServerResponse} from 'node:http';
export function readGoogleRevision(input:{token:string;fileId:string;revisionId:string;signal?:AbortSignal},fetcher?:typeof fetch):Promise<Uint8Array>;
export function historyHandler(options:{origins:string[];fileIds?:string[];fetcher?:typeof fetch}):(req:IncomingMessage,res:ServerResponse)=>Promise<void>;
