# Classic UI

**Brings back the old look of VS Code: square, compact, no floating panels.** It is built to keep working after Microsoft removes the built-in option.

![Before and after](docs/before-after.png)

Microsoft has said it plans to [move everyone to the new UI and remove the classic one](https://github.com/microsoft/vscode/issues/334285). No date is set.

## Use it

Press `F1` and run **Classic UI: Turn On**. To undo everything, run **Classic UI: Turn Off**.

## How it works

| | Today | Once the option is gone |
|---|---|---|
| What it does | Switches off VS Code's own `workbench.experimental.modernUI` setting | Rebuilds the look with a stylesheet and a small startup script |
| Changes VS Code's files | No | Yes: one line in `workbench.html`, and two small files next to it |
| Result | The real classic UI | The same layout, to within 2 pixels |

When the option disappears, Classic UI notices and asks before it touches any file. After that it puts itself back whenever a VS Code update resets it.

## Good to know once the look is rebuilt

- **VS Code will say "Your Code installation appears to be corrupt".** That is the changed line. Turning Classic UI off restores the file exactly.
- **VS Code must be able to write to its own folder.** Per-user installs are fine. Snap, Flatpak and Nix installs are read-only, so it can't work there.
- **On a Mac**, VS Code keeps opening and updating as usual. The change does break the app's signature seal, so don't copy a changed VS Code to another Mac: macOS will call it "damaged" there. Download a fresh one instead.
- It sets `window.density.layout` and `workbench.sizeCustomizations`, and puts your own values back when you turn it off.
- The chat view keeps the new look.
- No telemetry, no network requests, no dependencies.

Set `classicUI.mode` to `native` if you never want VS Code's files touched.

## Tested on

| | Built-in option | Rebuilt look |
|---|---|---|
| Windows 10 | Yes | Yes |
| Windows Server 2025 | Yes | Yes, also on Insiders |
| Linux | Yes | Yes, also on Insiders |
| macOS 26 (Apple silicon) | Yes | Yes, also on Insiders |

The tests delete Microsoft's option from a real copy of VS Code, rename its internals, and then compare the rebuilt window with the real classic one.

## Help out

Something still looks modern? Open an issue with a screenshot, your theme and your VS Code version. All the styling is in [`media/classic.css`](media/classic.css).

```sh
npm test                                             # quick checks
npm install --no-save playwright-core
node e2e/run.js <unpacked VS Code> <vsix> <folder>   # the whole story in a real, throwaway VS Code
```

---

MIT licensed. Not affiliated with or endorsed by Microsoft.
