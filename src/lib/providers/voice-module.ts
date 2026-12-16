export type VoicePort = { ensureFeatures: () => Promise<void>; tryCached: (text:string, lang:string, systemRef?: unknown) => Promise<boolean>; speakFallback: (text:string, lang:string) => Promise<void>; };
export function createOnceNotifier(notify: () => void) { let fired=false; return { notifyOnce(){ if(fired) return; fired=true; notify(); }, reset(){fired=false;}, get fired(){return fired;} }; }
export function createSpeakText(port: VoicePort, onFallback: () => void) {
  void onFallback; // fallback notification is owned by the port's speakFallback wiring
  return async (text:string, lang:string, systemRef?: unknown) => { await port.ensureFeatures(); if (await port.tryCached(text,lang,systemRef)) return; await port.speakFallback(text,lang); };
}
export { createOnceNotifier as _gate };
