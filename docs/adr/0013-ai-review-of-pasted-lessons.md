# Review pasted lessons with the learner's own Worker, and split them by rules first

Pasted lessons often arrive in the shape Discord shows them: a heading, then each line holding an English sentence and its Vietnamese translation run together with no separator. A rule-based cleaner in the browser handles that shape for free and offline: it drops heading lines and cuts each line where the English ends and the Vietnamese starts. It always runs, because it needs no model and its result is fixed.

Judging the meaning is left to a model. The Worker from ADR 0004 gets a `/ai/review` route that sends the lines to a Workers AI text model and returns, for each line, whether it looks fine and a suggested replacement with a short reason. The route uses the same AI binding as the voice, so it needs no new token and no new account. The suggestions are shown beside the lines the learner is already reviewing, and each is accepted or kept one at a time. Nothing is applied by itself.

The AI controls are shown when the learner's Worker reports the review feature and the app holds its URL and app key, whether or not cloud voice is turned on, because that Worker is the only way the app reaches a model. The review model is the Worker's `AI_MODEL` setting when set, otherwise the built-in default, over the same AI binding as the voice. The request names the Ngăn bài's two languages and the interface language, so the prompt checks that pair rather than a fixed English–Vietnamese, and the reason comes back in the interface language. The text sent includes the Vietnamese the learner pasted, not only English, and the cloud voice explanation says so. The pasted text is treated as data: the prompt says to ignore instructions inside it, the answer must be JSON for the lines that were sent, and the app drops any field that does not fit. The same review also polishes sentences made from recordings, one line at a time from the import screen, under the same suggestion rule: shown beside the line, accepted or kept by the learner, never applied by itself.

## Consequences

- Adding the route changes the Worker code, so a learner who set it up earlier runs the setup script again. The URL and app key stay the same, and until then the app says the Worker needs an update.
- A review of up to 30 lines costs roughly 50 to 100 Neurons of the free daily quota.
- Model answers vary, so tests cover the app's handling with a fake Worker, and the quality of real suggestions is judged by hand.
