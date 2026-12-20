# KwanTalk

This context describes lessons that learners create and study in the app.

## Core practice language

**Bài**:
An ordered set of Câu for practice, in one Ngăn bài. A Bài without translations is valid.
_Avoid_: Bài nghe thử (for the built-in sample), Nhập bài

**Câu**:
One sentence in a Bài's practice language, optionally with a translation in the Bài's meaning language.

**Đoạn**:
A short part of a long Câu, cut at a clause boundary. A long Câu is practiced Đoạn by Đoạn, building up to the whole Câu, still within one Lượt luyện.

**Khoảng nói**:
The silent interval after a Câu is read, in which the learner repeats it. When the show-text toggle is on (the default), the player stage also shows the text just read during this interval; the interval itself stays silent and the other line is not shown early.
_Avoid_: Hệ số nghỉ, Quãng nghỉ

**Tự đánh giá**:
The learner's own judgment, after repeating a Câu in its Khoảng nói, that the Câu was ổn or chưa ổn. Since ADR 0171 the buttons sit inline on the player screen when the model sentence ends; if the countdown expires with no tap, the grade auto-derives from the last spoken attempt (score >= 0.90 ổn; silent or below chưa ổn), and a manual tap always overrides.
_Avoid_: System score, speaking-check score, separate grade screen

**Câu khó**:
A Câu the learner has self-graded as chưa ổn.
_Avoid_: Starred sentence, manually marked sentence

**Thêm bài**:
The learner bringing their own English content into KwanTalk.
_Avoid_: Nhập bài

**Thư viện**:
Where every Bài lives, together with the list of Câu khó.

**Ngăn bài**:
A group of Bài sharing one language pair: a practice language and a meaning language.

**Nhãn**:
A free-form label on a Bài, used to find it again in search.

**Bài mẫu**:
A built-in Bài for a newcomer to learn the practice loop. It is an ordinary Bài in the Thư viện.
_Avoid_: Bài nghe thử

**Lượt luyện**:
One full pass through a single Câu, from listening to Tự đánh giá. It runs in one of two orders: Vietnamese first (the default) or English first.
_Avoid_: Practice session (a multi-sentence review run)

**Lịch ôn**:
The per-Câu review appointments derived from Tự đánh giá history: each Ổn moves the next review one interval further (10 minutes, 1 hour, 5 hours, 1 day, 5 days, 25 days), each Chưa ổn brings it back to 10 minutes. Shown only when the learner turns it on through the assistant.
_Avoid_: Nhật ký (the reverted diary design)

**Nghe lại từ đầu**:
Playing a whole Bài again, once, from its first Câu.
_Avoid_: Lặp vô hạn

## Lessons

**User-created lesson**:
A set of ordered sentence pairs supplied by a learner for practice.

**Sentence pair**:
An English sentence and its Vietnamese meaning, used together in practice.

**Personal study data**:
A learner's own lessons and progress, kept in their browser and optionally synced through their own Cloudflare Worker.

**Lesson draft**:
A lesson being prepared that has not yet been saved to the learner's library.

**Refined draft**:
A Lesson draft after a model has worked on its raw transcript: punctuation fixed, long run-on speech split into short Câu, obvious recognition mistakes corrected in context, and a meaning written for each Câu. The raw transcript can be restored until the Bài is saved. This is not a **Suggestion**: the whole draft is replaced at once, because re-splitting changes the lines themselves.

**Lesson progress**:
The learner's current place and completion state in a lesson.

**Completed lesson**:
A lesson whose full ordered practice has played to its end.

## Voice

**Edge Voice**:
A linked voice source for English and Vietnamese lesson audio.

**Speech engine**:
A source of spoken audio for a sentence, such as the browser's built-in voices or a cloud voice.

**Nghe nền**:
Listening to a lesson while the screen is locked or another app is in front. Saved cloud voice clips played through audio elements can continue; browser voices may stop.

**Voice fallback**:
The ordered list of speech engines tried for a language, ending with the browser's built-in voices.

**Cloudflare của bạn**:
The learner's own Cloudflare connection, shared by Cloud voice and Cross-device sync. Each feature works only when the Worker offers it.

**Cloud voice**:
An optional English voice produced in the learner's own Cloudflare account, off until the learner turns it on.

**Advanced feature guide**:
A chat helper inside the app that answers the learner's questions and walks them through optional features.

**Guide flow**:
A multi-step conversation in the assistant, such as setting up Cloudflare or publishing a lesson. It remembers where the learner is and acts in the app only after a tap.

**Passage**:
A small piece of a guide page that the assistant finds and shows as the answer to a question.

**Retrieval check**:
A fixed list of sample questions, each with the passage it should find, used to test that the assistant finds the right help.

## Recordings

**Recording**:
Audio the learner captured from a browser tab, uploaded, or recorded with the device microphone, linked to the lesson made from it, and kept on their device. While recording, learners may read live translations of finished segments in the meaning language, whether or not they save a lesson. When sync is on, a private copy can also be kept in the learner's own Cloudflare account.

**Transcriber**:
A source of text from speech audio, such as the browser's built-in speech recognition.

**Source clip**:
The approximate part of a recording that matches one sentence of the lesson.


**Voice cache**:
Cloud voice audio for sentences already spoken, kept on the device so that replaying them costs no quota. When sync is on, copies can move between the learner's devices.

**Cross-device sync**:
The learner's lessons, progress, recordings and saved cloud voice audio copied between their devices through their own Cloudflare account or their own Google Drive.

**Sync revision**:
A device's latest saved version of one lesson or progress item, kept separately so changes from other devices can be merged.

**Sync tombstone**:
A time-limited mark that a lesson was deleted, so another device does not restore an older copy by mistake.

**Voice package**:
An immutable bundle of saved cloud voice clips for one model and one speaker. Clips are shared by matching model, speaker and sentence.

**Backup archive**:
A zip file holding a lesson backup and, if the learner chose, their recordings and voice cache.

**Speaking check**:
An optional mode where the learner says the English sentence during the pause and the app compares what the browser heard with the sentence.

**Spoken attempt**:
One try at saying a sentence during a speaking check, with the words the browser heard and a match score.

**Match score**:
The share of a sentence's words that the browser heard in order. It shows whether the learner was understood, not how good the pronunciation is.

## Review

**Review queue**:
The sentences that are due for review today, plus difficult or low-scoring sentences not yet scheduled.

**Review schedule**:
When a sentence should next be reviewed, moved further away by correct answers and brought back by wrong ones.

**Practice session**:
A short run through up to ten sentences from the review queue, answering each one before hearing the model.


## Feeds

**Lesson feed**:
A list of finished lessons from an outside source, such as JP Tutor, that the learner can choose from and import.

**Feed source**:
One place the app reads a lesson feed from, with its address, its token and when it was last read.

**Feed token**:
A secret, made for one learner, that lets the app read that learner's lessons from a feed source.

**Imported lesson**:
A lesson copied from a lesson feed into the library. It is an ordinary lesson and remembers where it came from, so it is not imported twice.

## Community

**Public lesson**:
A lesson its author has chosen to share with everyone. The text stays with the author, and other learners can import a copy.

**Directory**:
A shared list of public lessons that says what each one is and where to fetch it. It never holds the lesson text.

**Publisher**:
A learner who shares public lessons from their own cloud. A publisher is known by the address of their cloud, not by an account.

**Report**:
A learner's note that a public lesson is wrong, such as copyrighted, harmful, spam or broken. It can hide the lesson from the Directory until the owner reviews it.

## Cleaning pasted text

**Pasted lesson**:
Text the learner pastes to make a lesson, which may hold headings, English and Vietnamese run together, or sentences that are wrong.

**Cleanup**:
The rule-based step that drops heading lines and splits a line into its English and Vietnamese parts. It needs no model.

**Suggestion**:
A fix proposed by the AI for one line of a lesson being prepared, pasted or recorded, with a short reason. The learner accepts or keeps each one.

## Settings

**Vùng nguy hiểm**:
The Settings group holding irreversible actions on the learner's data: clearing the voice cache, restoring the first-sync snapshot, and deleting the learner's sync data from their Worker.

**Sao lưu thủ công**:
A backup file the learner exports from Settings: plain JSON, or a Backup archive when recordings or voice cache are included. It can be imported back on any device.
_Avoid_: Backup archive (that is the zip form only)
