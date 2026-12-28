// GitHub Pages projects on the same account share a browser origin.
declare const __STUDIO_PAGES__:boolean;
export const pages=typeof __STUDIO_PAGES__!=='undefined'&&__STUDIO_PAGES__;
export const storagePrefix=pages?'qualivision-studio:':'';
export const sampleRoot=pages?'./samples/':'/samples/';
