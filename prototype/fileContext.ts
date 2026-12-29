import {createContext,useContext} from 'react';
import type {Material} from './model';

export type Action='menu'|'move'|'rename'|'remove'|'replace';
export type Request={m:Material;action:Action;file?:File};
export type NameTarget={initial:'participants'|'tasks'|'files';focus:string;taskFocus?:string};
export const Manager=createContext<{names:(target:NameTarget)=>void;open:(request:Request)=>void}>({names:()=>{},open:()=>{}});
export const useFiles=()=>useContext(Manager);
