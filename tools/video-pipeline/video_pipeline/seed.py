"""Deterministic seeded fixture (PO-V2-1).

Store shape verified in app source (2026-12-14):
- LessonStore {version:1, lessons:Lesson[]} src/lib/lessons.ts (isLessonStore)
- Primary storage IndexedDB kwankii-lessons/kv key "store" (lessons-store.ts),
  legacy localStorage pimsleur.custom-lessons.v1 migrated on load when IDB empty.
  Capture seeds the legacy key before first load -> providers migrate it (ADR 0021).
- Settings localStorage kwankii.settings.v1 (providers.tsx): uiLang, speakingPrompt...
Fixture: sample lesson + non-sample titled lesson, mid-progress currentIndex=1/4,
>=1 graded difficult sentence, vi UI, speaking prompt off (steady state, no modal leak).
"""
import json

CREATED="2026-12-01T00:00:00.000Z"; GRADED="2026-12-10T00:00:00.000Z"
def _pair(pid,en,vi,**kw):
    d={"id":pid,"english":en,"vietnamese":vi,"difficult":False}; d.update(kw); return d
def seed_store()->dict:
    sample={"id":"kwankii-sample-v1","title":"Bài mẫu","createdAt":CREATED,
      "pairs":[_pair(f"seed-sample-{i}",e,v) for i,(e,v) in enumerate([
        ("I would like a cup of coffee.","Tôi muốn một tách cà phê."),
        ("Could I see the menu, please?","Cho tôi xem thực đơn với?"),
        ("How much is this?","Cái này bao nhiêu tiền?"),
        ("Thank you very much.","Cảm ơn bạn rất nhiều.")])],
      "currentIndex":0,"completed":False,"sample":True}
    lesson={"id":"video-seed-lesson-2","title":"Du lịch ở Hà Nội","createdAt":CREATED,
      "lastListenedAt":"2026-12-13T00:00:00.000Z",
      "pairs":[
        _pair("seed-v2-0","Where is the nearest station?","Ga gần nhất ở đâu?",grades=[{"id":"seed-g0","at":GRADED,"ok":False}]),
        _pair("seed-v2-1","I would like to book a room for two nights.","Tôi muốn đặt một phòng trong hai đêm.",difficult=True,grades=[{"id":"seed-g1","at":GRADED,"ok":False}],stats={"attempts":2,"best":0.4,"last":0.4}),
        _pair("seed-v2-2","How long does it take by bus?","Đi xe buýt mất bao lâu?"),
        _pair("seed-v2-3","Thank you for your help.","Cảm ơn bạn đã giúp đỡ.")],
      "currentIndex":1,"completed":False}
    return {"version":1,"lessons":[sample,lesson]}
def seed_settings()->dict:
    return {"uiLang":"vi","speakingPrompt":"off","sampleSeeded":True,"rate":1,"speaking":"off","showPromptText":True}
def assert_seed_valid(store=None):
    store=store or seed_store()
    ls=store["lessons"]; assert len(ls)>=2
    assert any(l.get("sample") for l in ls) and any(not l.get("sample") for l in ls)
    mid=[l for l in ls if 0<l["currentIndex"]<len(l["pairs"])-0 and l["currentIndex"]==1 and len(l["pairs"])==4 and not l["completed"]]
    assert mid, "need mid-progress lesson (sentence 2 of 4, not completed)"
    assert any(p.get("difficult") and p.get("grades") for l in ls for p in l["pairs"]), "need graded difficult sentence"
    assert seed_settings()["uiLang"]=="vi" and seed_settings()["speakingPrompt"]=="off"
def seed_init_script()->str:
    assert_seed_valid()
    return ("localStorage.setItem('pimsleur.custom-lessons.v1',"
      + json.dumps(json.dumps(seed_store(),ensure_ascii=False)) + ");"
      "localStorage.setItem('kwankii.settings.v1',"
      + json.dumps(json.dumps(seed_settings(),ensure_ascii=False)) + ");")
