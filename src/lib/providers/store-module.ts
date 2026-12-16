export function applyPatchLesson<T extends {id:string}>(lessons: T[], lessonId: string, patch:(l:T)=>T): {lessons:T[]; found:boolean; lesson?:T} {
  let found=false; let out: T|undefined;
  const next = lessons.map(l=>{ if(l.id!==lessonId) return l; found=true; out=patch(l); return out; });
  return found?{lessons:next,found,lesson:out}:{lessons,found};
}
export function recordGradeEffect<T>(pair:T, ok:boolean, apply:(p:T,ok:boolean)=>T): {pair:T; ok:boolean} { return {pair: apply(pair,ok), ok}; }
