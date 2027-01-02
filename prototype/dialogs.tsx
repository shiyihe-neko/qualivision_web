import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
type TextOptions={title?:string;field?:string;initial?:string;submit?:string};
type Request = TextOptions & { message: string; text: boolean; resolve: (value: string | boolean | null) => void };
let show: ((request: Request) => void) | null = null;
let active = false;
function request(message: string, text: boolean,options:TextOptions={}) {
  return new Promise<string | boolean | null>(resolve => {
    if (!show || active) { resolve(null); return; }
    active = true; show({ message, text, ...options,resolve });
  });
}
export const confirmAction = async (message: string) => (await request(message, false)) === true;
export const requestText = async (message: string,options:TextOptions={}) => { const value = await request(message, true,options); return typeof value === 'string' ? value : null; };
export function DialogHost() {
  const [current, setCurrent] = useState<Request | null>(null), [text, setText] = useState('');
  useEffect(() => { show = r => { setText(r.initial??''); setCurrent(r); }; return () => { show = null; active = false; }; }, []);
  if (!current) return null;
  const finish = (value: string | boolean | null) => { current.resolve(value); active = false; setCurrent(null); };
  return <div className="qv-modal-backdrop" style={{ zIndex: 150 }}><section className="qv-modal" role="dialog" aria-modal="true" aria-label={current.text ? "Enter information" : "Confirm action"}><button className="qv-modal-close" aria-label="Close confirmation" onClick={() => finish(null)}><X size={20}/></button><h2>{current.title??(current.text ? "Record this decision" : "Confirm this action")}</h2><p>{current.message}</p>{current.text && <label className="qv-field">{current.field??'Text'}<input autoFocus value={text} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && text.trim()) finish(text.trim()); }}/></label>}<div className="qv-actions"><button className="qv-button" onClick={() => finish(null)}>Cancel</button><button autoFocus={!current.text} className="qv-button qv-primary" disabled={current.text && !text.trim()} onClick={() => finish(current.text ? text.trim() : true)}>{current.submit??'Confirm'}</button></div></section></div>;
}
