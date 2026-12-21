<div align="center">

<img src="media/icon.png" width="84" alt="Pane Link">

# Pane Link

**Sync scrolling between two previews in VS Code.**

Scroll either side of a rendered diff and the other follows. Pane Link works with compatible custom editors and third-party webviews on Windows, macOS and Linux.

[Install Pane Link](https://marketplace.visualstudio.com/items?itemName=AntonyDalmiere.pane-link) · By [Antony Dalmiere](https://github.com/AntonyDalmiere)

</div>

![Two versions of a field guide in VS Code split view. Scrolling the left preview moves the right, then the right leads.](media/demo.gif)

*Recorded on Linux with two sample webviews and **Diffs or same viewer** enabled.*

## How do I sync scrolling between two previews in VS Code?

Install Pane Link in **VS Code desktop 1.90+** and open a trusted workspace.

- **For one rendered diff**, open the comparison side by side in your viewer. Pane Link automatically links recognized diffs.
- **For separate tabs**, show exactly two previews side by side in the same viewer. In Settings, search for `@ext:AntonyDalmiere.pane-link`, set **Trigger** to **Diffs or same viewer** and focus either preview.

Scroll either pane. Click **Scroll sync** in the status bar to pause or resume, or run **Pane Link: Toggle Scroll Sync** from the Command Palette.

## How do I sync only two previews in split view?

Choose the narrowest **Trigger** that fits your files. Every option includes recognized rendered diffs. The table shows which separate previews can also link.

| Trigger | What links in the same viewer |
| --- | --- |
| **Rendered diffs only** (default) | Separate tabs stay independent |
| **Diffs or same file** | Two views of the same file URI, including the revision |
| **Diffs or same filename** | `before/guide.md` and `after/guide.md`, while `budget.md` stays independent |
| **Diffs or same viewer** | Any two previews, including webviews that expose no file URI |

Filename matching is case-sensitive. If more than two previews are visible, Pane Link leaves them alone. Hide the extra preview and focus one of the two you want to compare.

## Can I sync documents of different lengths?

**Automatic** tracking matches scroll percentages when possible. Halfway down a short document puts you halfway down a longer one. On supported desktops it can fall back to **Mirror wheel input**, which can drift when the lengths differ.

### How do I keep a scroll offset between panes?

If a new introduction moves a heading from 20% to 35%, pause **Scroll sync**, line up the headings, choose **Tracking › Preserve offset** and resume. When the left pane reaches 40%, the right follows to 55%. **Preserve offset** and **Match percentage** require two accessible scrollbars.

To use this setup for two versions of `guide.md` in different folders, add these entries to **User Settings (JSON)**.

```json
{
  "paneLink.trigger": "sameName",
  "paneLink.tracking": "relative"
}
```

[Compare tracking modes with worked examples](https://dev.to/antooooony/how-to-sync-scrolling-between-two-documents-of-different-lengths-in-vs-code-1c3m)

## Frequently asked questions

### How do I scroll both panes simultaneously in a VS Code split editor?

For two plain text files, use [View: Toggle Locked Scrolling Across Editors](https://code.visualstudio.com/updates/v1_88#_locked-scrolling). Ordinary text diffs already scroll together. Pane Link handles vertical scrolling in rendered panes.

### Can I synchronize scrolling in a non-text diff editor?

Yes, if Pane Link can identify both scrollable panes in the custom diff editor. Keep both versions visible side by side and leave **Rendered diffs only** selected.

### Why doesn’t VS Code’s Locked Scrolling work with my previews?

A preview can scroll inside its own webview independently of the text editor. Pane Link uses local desktop accessibility services to find the scroll controls in the viewer you already use.

### Can I synchronize two webviews from a third-party extension?

Yes, when both previews use the same viewer and expose accessible scrollbars or accept mirrored wheel input. No viewer changes are needed. Nested frames and custom scroll controls can prevent detection. [See which webview pairs matched in a VS Code test](https://dev.to/antooooony/can-you-sync-scrolling-in-non-text-editors-and-third-party-webviews-in-vs-code-20a0).

### Does Pane Link work on Windows, macOS and Linux?

Yes. For WSL, Remote SSH or Dev Containers, install Pane Link on the local desktop.

| Desktop | Requirements |
| --- | --- |
| Windows | Windows PowerShell, .NET UI Automation and two accessible scrollbars |
| macOS | Swift from Xcode Command Line Tools or Xcode, plus Accessibility permission. Wheel mirroring may require Input Monitoring. |
| Linux | `/usr/bin/python3` and AT-SPI (`libatspi.so.0`). Native Wayland requires accessible scrollbars. X11 and XWayland also support wheel mirroring with `libX11` and `libXi`. |

<details>
<summary>Troubleshooting and timing settings</summary>

- **No status button?** Focus a preview, check workspace trust and confirm that **Trigger** matches your layout.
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
