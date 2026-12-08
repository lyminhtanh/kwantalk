# KwanTalk Terms of Use

Last updated: 08/12/2026

## 1. What the service is

KwanTalk is a language-learning web app that runs in your browser and stores your lessons and progress on your own device. KwanTalk does not run a server that stores your lessons or progress, has no KwanTalk account, and charges no fee for using the app.

## 2. The Directory exception

A public directory maintained by the KwanTalk owner lists only descriptive information about lessons shared publicly, such as title, topic, level and the address where the lesson is published. The directory does not contain lesson sentences. You search for and add public lessons through the in-app guide assistant.

## 3. Your data

Lessons, learning progress, recordings and marked sentences belong to you and are stored on your device. You are responsible for backing up your own data; the app can export a backup file. Data is lost when you clear browser data or switch devices without a backup or sync.

## 4. Features through your own accounts

Some features run through your own accounts and services, when you enable and configure them yourself: cloud voices and AI features through your own Cloudflare Worker, sync through that Worker or your own Google Drive, and your browser's speech recognition and translation. Data then goes to those parties under their terms and limits. KwanTalk does not keep your app keys, tokens or other secrets; your browser keeps those values.

## 5. Content you choose to share

When you publish a lesson publicly, you confirm that you have the right to share that content and you are responsible for the rights in it, including sentences taken from videos. See Public sharing below.

## 6. Imported lessons

A lesson added from a public source is a copy published by someone else and may be inaccurate or not fully licensed for sharing. Reusing an imported lesson is your decision and your risk.

## 7. Prohibited behaviour

You must not: publish content you have no right to share; spam or abuse the Report mechanism or the Directory; impersonate the KwanTalk brand; or use someone else's app key or token.

## 8. No warranty and limitation of liability

The app is provided "as is". Voices, AI features and speech recognition depend on your browser and on third-party services you configure yourself. Data that is lost, or not yet synced when sync is off, is not the responsibility of the KwanTalk team.

## 9. Changes to these terms

The current version of these terms and its update date are shown on this page. An updated version applies from the day it is posted.

## 10. Contact and content removal

Contact about rights and removal requests goes through the Directory's contact address, shown on the Directory's /about page, and through the Report mechanism for public lessons described under Public sharing.

## Privacy

This section lists the flows that currently send data off the device. The app contains no analytics or telemetry in its application code, has no KwanTalk account, and does not sell data.

- Cloud voice: when cloud voice is on, the English sentence text and the chosen voice are sent to your own Cloudflare Worker to be spoken.
- AI features: sentences you paste for translation review, transcripts of recordings, and guide questions with their guide passages are sent to your own Worker when you use the corresponding AI features.
- Sync: lessons and progress are sent to your own Worker or your own Google Drive when you turn sync on; recordings are sent only when you separately turn on audio sync.
- Feed sources: a feed source token is sent to the feed server you configured when lessons are downloaded from it.
- Search and Report: public-lesson search keywords and Report contents are sent to the Directory. The Directory stores a daily IP hash for reports and does not store the original IP address.
- Speech recognition: audio and transcripts are processed in your browser; audio leaves the device only when you choose network mode and agree to it, and the app prefers on-device processing by default.
- The host serving the pages: the static host serving the web pages sees the IP address and browser information of each request, like any other website. The app's service worker fetches same-origin data only, for offline use.

App keys and tokens you configure are kept only by your browser; no KwanTalk server receives them.

## Public sharing

A lesson is published to your own Worker only after you tick the "I have the right to share this content" checkbox. What is shared is the title, language, topic, level, display name, the sentence pairs and the video link if the lesson has one; recordings, learning progress and cached voices are not shared. A lesson someone else has added to their device is their own copy; unpublishing does not recall those copies, and the person who added a lesson is responsible for reusing it.

Anyone can Report a public lesson for one of four reasons: copyright, harmful, spam, or broken, with an optional note of up to 200 characters. One copyright or harmful report hides the lesson immediately; spam or broken reports hide it only after three different people report it. Reporters are recognised by a daily IP hash; the original IP address is not stored.

The Directory owner reviews reports with their own tooling on their own machine and can hide, restore or ban a feed, and is notified of reports through a private internal channel. The rights contact address is shown on the Directory's /about page. The Directory owner may hide or remove a lesson without prior notice. Publishers are responsible for the rights in what they share, including sentences taken from videos that may be copyrighted.
