# Release checklist

- [ ] Bump the version constants (e.g. `APP_VERSION`, `APP_BUILD`). Add a changelog entry at the top, written for staff (what they'll notice), not for developers.
- [ ] If the change writes a new field or collection, or changes who can write what:
  - update the rules and the rules tests;
  - run the rules tests;
  - ask the owner to deploy the rules **first**;
  - wait for "rules deployed" before opening or merging the PR.
- [ ] Run the rules tests and the browser tests. Paste the pass counts in the PR body.
- [ ] Network-first service worker means no cache-name bump is needed. A cache-first one needs a version bump.
- [ ] Commit on the working branch. Open the PR only when the owner asks.
- [ ] If the repo's CLAUDE.md says so, merge it yourself via the API:
  ```bash
  gh api repos/{owner}/{repo}/pulls/{n}/merge -X PUT -f merge_method=merge
  ```
- [ ] Confirm the version on `main` after merging. Tell the owner to close and reopen the app, then check the version in the top bar.
- [ ] Update BACKLOG.md: tick finished items with "Done in vX.Y.Z" and list what still needs the owner.
