// GitHub Pages projects on the same account share a browser origin.
declare const __STUDIO_PAGES__:boolean;
declare const __QV_TEST_NAMESPACE__:string;
export const pages=typeof __STUDIO_PAGES__!=='undefined'&&__STUDIO_PAGES__;
// Local integration tests may need the same OAuth-approved origin. Keep every
// library, history, media and sync binding separate from the normal workspace.
// This route has no effect in production builds.
const sandbox=typeof __QV_TEST_NAMESPACE__!=='undefined'?__QV_TEST_NAMESPACE__:
  import.meta.env?.DEV&&typeof location!=='undefined'?
  /^\/__qa__\/([a-z0-9-]+)(?:\/|$)/.exec(location.pathname)?.[1]:undefined;
export const storagePrefix=sandbox?'qualivision-test:'+sandbox+':':pages?'qualivision-studio:':'';
export const sampleRoot=pages?'./samples/':'/samples/';
