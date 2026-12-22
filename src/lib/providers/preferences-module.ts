export type ProviderPrefs = { pauseScale:number; rate:number; speaking:string; speakingPrompt:string; keepAwake:boolean; originalFirst:boolean; practiceOrder:string; practiceOrderExplicit:boolean; speakVi:boolean; uiLang:string; appearanceMode:string; sampleSeeded:boolean; showPromptText:boolean; loopScope:string };
export const SETTINGS_BLOB_KEY = "kwankii.settings.v1";
export function serializePrefs(p: ProviderPrefs): string { return JSON.stringify(p); }
export function parsePrefs(raw: string|null): Partial<ProviderPrefs> { if(!raw) return {}; try { const v=JSON.parse(raw); return v && typeof v==="object" ? v : {}; } catch { return {}; } }
export function notifyPrefs(storage:{setItem:(k:string,v:string)=>void}, p: ProviderPrefs, notify:(msg:string)=>void): void { try{ storage.setItem(SETTINGS_BLOB_KEY, serializePrefs(p)); } catch { notify(""); } }
