import {createContext,useContext} from 'react';
import type {Material} from './model';

export type Action='menu'|'move'|'rename'|'remove'|'replace'|'restore';
export type Request={m:Material;action:Action;file?:File};
export type NameTarget={initial:'participants'|'tasks'|'files';focus:string;taskFocus?:string};
export const Manager=createContext<{names:(target:NameTarget)=>void;list:(id:string)=>void;open:(request:Request)=>void}>({names:()=>{},list:()=>{},open:()=>{}});
export const useFiles=()=>useContext(Manager);
