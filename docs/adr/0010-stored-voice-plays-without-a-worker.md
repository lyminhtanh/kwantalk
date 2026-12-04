---
status: accepted, amends ADR 0004 and ADR 0008
---
# Stored cloud voice plays without a Worker, and the Worker moves to a phone by QR

A device that has stored cloud voice clips, for example from a zip backup, plays them even when it has no Worker configured or is offline. The "Bật giọng đám mây" switch now only decides whether the app may call the Worker for sentences that are not stored yet. Before this, the switch gated everything, so a phone that imported a zip ignored every stored clip. A clip is looked up first under the learner's chosen speaker and then under any other speaker, because a backup made on another device may have used a different one. A miss falls back to the browser voice without a warning.

The zip carries the learner's voice choices but never the Worker URL or app key. To use the Worker on a phone, the desktop shows a QR code of an app link that holds the URL and key in the URL fragment. The phone's camera opens the link, and the app asks before saving and then removes the fragment from the address bar. The fragment is not sent to any server. The QR code shows a secret on screen, so it is hidden behind a button, comes with a warning, and disappears after 60 seconds.
