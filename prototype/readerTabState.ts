// An empty active ID follows the primary transcript as recordings change.
export type ReaderTabs={ids:string[];active:string};
export function restoreTabs(value:unknown,available:string[]):ReaderTabs{
  const saved=value as Partial<ReaderTabs>|null;
  const valid=new Set(available);
  const ids=Array.isArray(saved?.ids)?[...new Set(saved.ids.filter(id=>valid.has(id)))]:[];
  return {ids,active:saved?.active&&ids.includes(saved.active)?saved.active:''};
}
export function openTab(state:ReaderTabs,id:string,primary?:string):ReaderTabs{
  const active=id===primary?'':id;
  if(!active||state.ids.includes(active))return {...state,active};
  return {ids:[...state.ids,active],active};
}
export function closeTab(state:ReaderTabs,id:string,primary?:string):ReaderTabs{
  const visible=state.ids.filter(key=>key!==primary);
  const index=visible.indexOf(id);
  if(index<0)return state;
  const active=state.active===id?visible[index+1]??visible[index-1]??'':state.active;
  return {ids:state.ids.filter(key=>key!==id),active};
}
