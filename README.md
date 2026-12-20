<div align="center">

<img src="media/icon.png" width="84" alt="Pane Link">

# Pane Link

**Scroll either preview. The other follows.**

Synchronize vertical scrolling between side-by-side previews, webviews, custom editors and rendered diffs in Visual Studio Code.

[Install Pane Link](https://marketplace.visualstudio.com/items?itemName=AntonyDalmiere.pane-link) · By [Antony Dalmiere](https://github.com/AntonyDalmiere)

</div>

![Two versions of a field guide scrolling together in VS Code as the user switches panes](media/demo.gif)

*Recorded in VS Code on Linux with two sample webviews and the **Diffs or same viewer** trigger.*

## Quick start

1. Install **Pane Link** in VS Code desktop and open a trusted workspace.
2. Open a rendered side-by-side diff in your viewer. Pane Link automatically links recognized comparisons.
3. Scroll either pane. Click **Scroll sync** in the status bar to pause or resume.

## Frequently asked questions

### How do I sync scrolling between two previews in VS Code?

For separate tabs, open exactly two previews side by side using the same viewer. Set **Pane Link › Trigger** to **Diffs or same viewer**, then focus either preview.

### Can I synchronize scrolling in a non-text diff editor?

Yes, if Pane Link can detect both scrollable panes in your viewer’s rendered diff. Ordinary text diffs keep VS Code’s built-in scrolling.

### Why doesn’t VS Code’s Locked Scrolling work with my previews?

A preview can scroll inside its own webview independently of the editor. If **View: Toggle Locked Scrolling Across Editors** leaves a preview behind, try Pane Link. It uses local desktop accessibility services to find the two panes.

### Can I synchronize two webviews from a third-party extension?

Yes, if both previews use the same viewer and expose accessible scrollbars or accept mirrored wheel input. No changes to the viewer are required. Nested frames and custom scroll controls can prevent detection.

### How do I compare two files without linking unrelated previews?

Search for `@ext:AntonyDalmiere.pane-link` in Settings. Every **Trigger** includes recognized rendered diffs. The table shows which separate previews can also link.

| Trigger | Additional previews from the same viewer |
| --- | --- |
| **Rendered diffs only** (default) | None, even if the files share an extension |
| **Diffs or same file** | The same full file URI, including the revision |
| **Diffs or same filename** | Matching names such as `before/guide.md` and `after/guide.md` |
| **Diffs or same viewer** | Any two previews, even with different filenames |

Filename matching is case-sensitive. For webviews that provide no file URI, use **Diffs or same viewer**.

### Can I sync documents of different lengths?

**Automatic** tracking matches scroll percentages when possible. Halfway down one document puts you halfway down the other. On supported desktops it can fall back to **Mirror wheel input**, which can drift when page lengths differ.

### How do I keep a scroll offset between panes?

Pause **Scroll sync**, line up the headings, select **Tracking › Preserve offset**, then resume. **Preserve offset** and **Match percentage** both require accessible scrollbars.

### Does Pane Link work on Windows, macOS and Linux?

Use VS Code 1.90 or later. For WSL, Remote SSH or containers, install Pane Link on the local desktop.

| Desktop | Requirements |
| --- | --- |
| Windows | Windows PowerShell, .NET UI Automation and two accessible scrollbars |
| macOS | Swift from Xcode Command Line Tools or Xcode, plus Accessibility permission. Wheel mirroring may require Input Monitoring. |
| Linux | `/usr/bin/python3` and AT-SPI (`libatspi.so.0`). Native Wayland requires accessible scrollbars. X11 and XWayland also support wheel mirroring with `libX11` and `libXi`. |

<details>
<summary>Troubleshooting and timing settings</summary>

- **No status button?** Focus a preview, check workspace trust and confirm that **Trigger** matches your layout. You can also run **Pane Link: Toggle Scroll Sync** from the Command Palette.
- **Waiting** means detection will retry. Try closing extra previews and keeping both panes visible.
- **Unavailable** means the desktop helper failed. Hover over the status item or open **Output › Pane Link** for details. After fixing permissions, refocus VS Code.

Settings take effect immediately. All timing values are in milliseconds.

| Setting | Default | Purpose |
| --- | ---: | --- |
| `paneLink.linkDelayMs` | 240 | Wait for previews to open |
| `paneLink.pollIntervalMs` | 55 | Check scrollbar positions |
| `paneLink.wheelPollIntervalMs` | 30 | Check X11 wheel events or macOS window state |
| `paneLink.retryDelayMs` | 350 | Initial delay between detection attempts |
| `paneLink.maxRetryDelayMs` | 12000 | Limit the delay as retries back off |
| `paneLink.feedbackDelayMs` | 350 | Ignore delayed movement from the receiving pane |

</details>

[Report an issue](https://github.com/AntonyDalmiere/vscode-pane-link/issues) · [MIT license](LICENSE.txt)
