# Releasing Pane Link

Push this repository, including the hidden `.github` directory, to [AntonyDalmiere/vscode-pane-link](https://github.com/AntonyDalmiere/vscode-pane-link) with `main` as its default branch. The public extension ID is `AntonyDalmiere.pane-link`. Uninstall any older `local-tools.pane-link` build before testing to avoid two active helpers.

## One-time setup

1. Confirm ownership of the publisher ID `AntonyDalmiere` at [Manage publishers](https://marketplace.visualstudio.com/manage). Register it if needed. If the ID is unavailable, update the publisher in `package.json`, the documentation and the policy.
2. In GitHub, enable Actions and create the environment `marketplace`. Restrict deployments to release tags matching `v*`. Protect that tag pattern so only trusted maintainers can create it.
3. In the Marketplace publisher dashboard, open **Trusted Publishing** and add a GitHub Actions policy with the following exact values.

| Policy field | Value |
| --- | --- |
| Owner | `AntonyDalmiere` |
| Repository | `vscode-pane-link` |
| Workflow | `release.yml` |
| Environment | `marketplace` |

This workflow uses OpenID Connect. No personal access token or repository secret is needed. See [Microsoft’s publishing instructions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension#publish-with-github-actions-and-trusted-publishing).

## Build and publish

Pull requests, pushes to `main` and manual workflow runs test and package a VSIX as a GitHub Actions artifact. These runs cannot publish. Test the VSIX before tagging, including an actual comparison on each target desktop.

For the first release, wait for the build to pass on `main`. From the reviewed commit, run

```sh
git tag -a v0.4.1 -m "Pane Link 0.4.1"
git push origin v0.4.1
```

Later, update the changelog and run `npm version patch --no-git-tag-version`. Commit both package files and the changelog, push the changes to main, then tag the tested commit with the corresponding version.

A pushed version tag must match `package.json`. GitHub Actions builds once, verifies the archive, creates a GitHub Release with the VSIX and SHA-256 checksum, then publishes the same VSIX to the Marketplace. Only the publishing job has OIDC permission. If the policy is misconfigured, fix it and rerun the failed job. Check the Marketplace before retrying an interrupted upload. Published versions are immutable.

## Local checks

Use Node.js 24 and npm. On Linux, run

```sh
npm ci --ignore-scripts
npm test
/usr/bin/python3 test/test_linux.py
npm run package
npm run check
```

The cross-platform workflow also compiles the Windows helper and type-checks Swift. The VSIX contains no npm dependencies.

## Desktop smoke test

Open two separate, long previews with the same viewer. Verify the default leaves them independent. Set Trigger to **Diffs or same viewer**. Scroll each side, pause and confirm they move independently, then resume. Resize the split, switch windows and close one preview. Repeat with a rendered diff on the default trigger. Confirm normal text diffs stay unaffected.

## Reproduce the README demo

Open the repository in VS Code and press F5 to launch **Pane Link with sample previews**. In the new window, set **Pane Link › Trigger** to **Diffs or same viewer**. Wait for the link icon in the status bar. Scroll down in the original and back up in the revision. The two percentages are calculated independently by the sample pages. The sample viewer contains no synchronization code and is excluded from the VSIX.

The README GIF was captured from VS Code 1.151.1 on Linux X11 using these sample pages. The recording environment used a temporary loopback transport for the editor’s single-instance service because it did not support local socket files. This is separate from the published extension. The capture demonstrates wheel tracking in webviews. H5P compatibility requires separate testing.
