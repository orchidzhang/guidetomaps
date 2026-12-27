# POI extraction samples

Each `.json` file contains one real note-style input plus `expectedPois` and `unexpectedPois`.

Run the regression check from the repository root:

```sh
node test-samples/run-tests.mjs
```

The script loads the extractor directly from `extractor.js`, so tests exercise the same parser used by the page.

To rerun tests when the extractor changes, use `node --watch test-samples/run-tests.mjs`. No browser or external dependencies are required.
