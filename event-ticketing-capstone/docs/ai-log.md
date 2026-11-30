
<!-- Append Build 2 entries under their own heading so team merges stay clean -->

## Build 2 — Search, Sorting & First Tests

<!-- 1. What you asked -->

### Prompt Asked

Implement pure search and filter helpers, a custom stable merge sort with comparator functions, user stories with acceptance criteria in `docs/user-stories.md`, and unit tests using `node:test`[cite: 2].

<!-- 2. What came back -->

### What Came Back

A pure `src/domain/searchSort.js` module with `mergeSort`, `comparators`, `searchEvents`, and `filterEvents`, documented user stories in `docs/user-stories.md`, a `node:test` suite in `test/domain.test.js`, and `"test": "node --test"` in `package.json`[cite: 2].

<!-- 3. What was wrong (or "nothing") -->

### What Was Wrong (or "Nothing")

Ensured merge sort uses `<= 0` when taking from the left sub-array on equal comparator scores so equal-key elements stay in their original order (stability), validated whole-cent price bounds, and avoided mutating input arrays[cite: 2, 4].

<!-- 4. What you changed -->

### What I Changed

Added commented `src/domain/searchSort.js`, `docs/user-stories.md`, and `test/domain.test.js`, ran `node --test`, and prepared the changes on branch `build-2`[cite: 2].
