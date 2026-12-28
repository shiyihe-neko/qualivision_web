import React from 'react';
import { ArrowDownToLine, FileAudio, FileText, Link2 } from 'lucide-react';
import { Material } from './model';
import { useFileSource } from './fileStore';

export default function ReferenceMaterial({ material, onPlay, onRelink }: { material: Material; onPlay: () => void; onRelink: (file: File) => void }) {
  const source = useFileSource(material.fileKey, material.src);
  if (!source) return <div className="qv-reference-empty"><FileText size={30}/><p>This file is not available in this browser.</p><label className="qv-button qv-file-link">Relink original file<input hidden type="file" aria-label={`Relink ${material.label}`} onChange={e => { if (e.target.files?.[0]) onRelink(e.target.files[0]); }}/></label></div>;
  if (material.kind === 'image') return <div className="qv-reference-image"><img src={source} alt={material.label}/></div>;
  if (material.kind === 'audio' || material.kind === 'video') return <div className="qv-independent-media">{material.kind === 'audio' ? <><FileAudio size={32}/><strong>Post-task / reference audio</strong><audio src={source} controls preload="metadata" onPlay={onPlay}/></> : <video src={source} controls preload="metadata" onPlay={onPlay}/>}<span><Link2 size={13}/>Independent clock · task recordings pause when this plays</span></div>;
  if (material.kind === 'pdf') return <div className="qv-reference-pdf"><object data={source} type="application/pdf"><p>PDF preview is unavailable.</p><a href={source} download={material.label}>Download PDF</a></object><a href={source} download={material.label}>Open / download original</a></div>;
  return <div className="qv-reference-empty"><FileText size={30}/><p>{material.label}</p><a className="qv-button" href={source} download={material.label}><ArrowDownToLine size={14}/>Download original</a></div>;
}
