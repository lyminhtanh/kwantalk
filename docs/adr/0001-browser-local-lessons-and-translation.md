# Keep learner lessons local and translate in the browser

The first release stores user-created lessons and progress only in the learner's browser, with JSON export and import for backup. English-only input uses the browser Translator API when available; the app must explain when the secure-context or browser support requirement is not met and must not silently send text to a remote translation service. Paired English and Vietnamese lines work without that API.
