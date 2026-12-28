import { useEffect, useState } from 'react';

let database: Promise<IDBDatabase> | undefined;
function db() {
  return database ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('qualivision_materials_v1', 1);
    request.onupgradeneeded = () => { request.result.createObjectStore('files'); };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => { database = undefined; reject(request.error ?? new Error('Local file storage is unavailable.')); };
  });
}
export async function storeFiles(files: { key: string; file: Blob }[]) {
  const connection = await db();
  await new Promise<void>((resolve, reject) => {
    const transaction = connection.transaction('files', 'readwrite');
    files.forEach(({ key, file }) => transaction.objectStore('files').put(file, key));
    transaction.oncomplete = () => resolve();
    transaction.onabort = transaction.onerror = () => reject(transaction.error ?? new Error('Could not store the files. Check available browser storage.'));
  });
}
export async function readFile(key: string): Promise<Blob | undefined> {
  const connection = await db();
  return new Promise((resolve, reject) => { const request = connection.transaction('files').objectStore('files').get(key); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
}
const urls = new Map<string, Promise<string>>();
export function fileSource(key: string) {
  if (!urls.has(key)) urls.set(key, readFile(key).then(blob => blob ? URL.createObjectURL(blob) : ''));
  return urls.get(key)!;
}
export function useFileSource(key: string | undefined, fallback = '') {
  const [source, setSource] = useState(fallback);
  useEffect(() => { let mounted = true; setSource(fallback); if (key) void fileSource(key).then(url => { if (mounted) setSource(url || fallback); }).catch(() => { if (mounted) setSource(fallback); }); return () => { mounted = false; }; }, [key, fallback]);
  return source;
}
export async function mediaDuration(file: File): Promise<number> {
  const url = URL.createObjectURL(file);
  return new Promise(resolve => {
    const media = document.createElement(file.type.startsWith('audio/') || /\.(wav|mp3|m4a|ogg|flac|aac)$/i.test(file.name) ? 'audio' : 'video');
    let finished = false;
    const done = (value: number) => { if (finished) return; finished = true; clearTimeout(timer); media.removeAttribute('src'); media.load(); URL.revokeObjectURL(url); resolve(value); };
    const timer = setTimeout(() => done(0), 8000);
    media.preload = 'metadata'; media.onloadedmetadata = () => done(Number.isFinite(media.duration) ? media.duration : 0); media.onerror = () => done(0); media.src = url;
  });
}
