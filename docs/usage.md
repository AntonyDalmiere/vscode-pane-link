# Using Pane Link

Use VS Code 1.90 or later in a trusted desktop window. With WSL, Remote SSH or containers, install on the local desktop side. The viewer must provide a vertically scrollable preview. Pane Link cannot create a rendered diff, turn slides, answer quizzes or sync video playback.

## Settings

Search for `@ext:AntonyDalmiere.pane-link` in VS Code Settings. Changes take effect immediately and restart detection. The **Scroll sync** button and **Pane Link: Toggle Scroll Sync** control `paneLink.enabled`, which defaults to true.

### Trigger

All `paneLink.trigger` choices include recognized rendered diffs. The other choices also allow separate panes when exactly two previews use the same viewer and one is active.

| Choice | JSON value | Additional previews linked |
| --- | --- | --- |
| Rendered diffs only (default) | `diffOnly` | None |
| Diffs or same file | `sameFile` | Identical full URI, including query and fragment |
| Diffs or same filename | `sameName` | Identical case-sensitive filename including extension, even across folders or revisions |
| Diffs or same viewer | `sameViewer` | Any two previews from that viewer, as in 0.3 |

The file rules require a URI. Plain webviews that expose only a viewer type cannot qualify by filename or file identity. Matching tab titles alone never qualifies two separate previews.

### Tracking

| `paneLink.tracking` | How scrolling follows |
| --- | --- |
| `auto` (default) | Match percentages when possible, otherwise try wheel input on supported desktops. |
| `percentage` | A pane at 40% puts its partner at 40%. Requires accessible scrollbars. |
| `relative` | Preserve the starting offset in percentage points. Starting at 10% and 30%, moving the left pane to 25% puts the right at 45%. Values stop at 0% and 100%. |
| `wheel` | Forward vertical wheel input directly on macOS and Linux X11 or XWayland. Native Wayland and Windows do not support this option. |

Relative tracking requires accessible scrollbars and captures the offset again when a link restarts. Explicit tracking choices never switch to a different method automatically.

### Timing

All durations are in milliseconds. Use the defaults unless detection or scrolling needs adjustment.

| Key under `paneLink` | Default | Range | Purpose |
| --- | ---: | ---: | --- |
| `linkDelayMs` | 240 | 0–10,000 | Wait before first detection |
| `pollIntervalMs` | 55 | 16–1,000 | Wait between scrollbar checks |
| `wheelPollIntervalMs` | 30 | 10–1,000 | X11 event checks or macOS window checks. macOS forwards events immediately. |
| `retryDelayMs` | 350 | 50–30,000 | First retry delay, doubling on subsequent attempts |
| `maxRetryDelayMs` | 12,000 | 50–120,000 | Cap on every retry, including the first |
| `feedbackDelayMs` | 350 | 0–3,000 | Ignore delayed movement from the receiving pane. Zero disables the timed guard. |

## Compatibility

VS Code does not give a separate extension direct control over another viewer’s webview. Pane Link uses local desktop accessibility services to find two visible documents in the focused editor window. It matches vertical scroll percentages when possible. On X11 and macOS it can also mirror vertical wheel input. Wheel movement can drift with different page lengths and some viewers ignore forwarded events.

| Desktop | Local requirements |
| --- | --- |
| Windows | Windows PowerShell, .NET UI Automation and two accessible scroll controls. The bundled C# code compiles in memory. |
| Linux | /usr/bin/python3 and libatspi.so.0 with desktop accessibility available. Native Wayland needs accessible vertical scrollbars. X11 or XWayland can also use discrete wheel events through libX11 and libXi. |
| macOS | Swift from Xcode Command Line Tools or Xcode. Allow Accessibility for the app identified by macOS if you trust it. Wheel access may also require Input Monitoring. |

The extension only attempts to pair two same-viewer previews or a tab recognized as a rendered comparison. Recognition uses VS Code tab types and, for some custom diffs, tab labels. Desktop document bounds determine the actual pair. A viewer that hides its diff identity may require opening two independent previews with a matching rule enabled. Complex nested frames, extra panels, inaccessible controls and nonstandard layouts can prevent detection or result in an incorrect match. Use the switch to stop it. Built-in text comparisons use VS Code’s own scrolling.

**Waiting** means detection will retry. **Unavailable** means the helper failed. Hover over the status item for details. After fixing a missing permission, refocus VS Code. The Output panel has a Pane Link channel for diagnostic errors. There is no network service, keyboard hook or document text collection.

## Upgrading from a local build

Uninstall `local-tools.pane-link` before installing `AntonyDalmiere.pane-link`. VS Code treats these as two extensions. Existing `paneLink.*` settings still apply.
