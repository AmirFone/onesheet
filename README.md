# Onesheet

All your notes on one page, for macOS. Fast indenting, reminders on any row, and it stays out of screen shares.

<img src="docs/screenshots/notes.gif" width="640" alt="Writing and indenting rows in one section, crossing one off so it slides below the open ones, resting on a folded section to see what it holds, blurring a section, and zooming out to see everything">

When a reminder is due, it appears in the corner and comes back until you answer it.

<img src="docs/screenshots/notification.gif" width="420" alt="A reminder popup with a sunrise along its bottom edge. One reminder is crossed off, the other is answered with Got it">

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/AmirFone/onesheet/main/scripts/install.sh | bash
```

Run it again to update. Your notes are kept.

Or download [Onesheet.dmg](https://github.com/AmirFone/onesheet/releases/latest/download/Onesheet.dmg). The app is not notarized by Apple, so the first time you open it macOS will refuse: go to System Settings → Privacy & Security and choose **Open Anyway**.

Works on Apple silicon and Intel, macOS 13 or later.

## Use

| | |
|---|---|
| Show or hide from anywhere | `⌃⌥N`, or the menu bar icon |
| Indent, outdent | `Tab`, `Shift Tab`. Select several rows, or a whole section, to move them together |
| Cross off | `⌘↩`, or click the bullet |
| Change how bullets look | **Settings**, then **Bullets**: shape, color and size for main points and subpoints |
| Everything a row can do | Double click it, or right click |
| Remind me | `⌘R`. Type `3pm`, `in 20m`, `fri 2pm` |
| Highlight | `⌘1` to `⌘5` for the row, or select words first |
| Move a row and everything under it | `⌥↑`, `⌥↓`, or drag its bullet. Drag sideways to change the level |
| Move a row to another section | Double click it, then **Move to section** |
| Fold a row, fold everything | `⌘.`, `⇧⌘.` |
| Zoom in and out | Pinch, `⌘` and scroll, or `⌘+` and `⌘-`. `⌘0` goes back to 100%, `⇧⌘0` shows everything at once |
| New section | **New section** in the menu, `⇧⌘N`, or `#` then Space |
| Blur a sensitive section | `⇧⌘B`, or double click a row. Click the blurred rows to read them. They blur again when you leave |
| Look inside a folded section | Rest the pointer on it |
| Tag a person | `@name`, then `⌘` click it to see only their rows |

A reminder appears in the corner of your screen and comes back every 10 minutes until you answer it. You can change the interval for one reminder or for all of them. A reminder can also repeat daily, on weekdays, weekly, monthly or yearly. **Got it** then moves it to its next date.

The light behind your notes moves aside for long rows and drifts very slowly. **Movement** in Settings sets how much, down to not at all.

## Privacy

Everything stays in one file on your Mac: `~/Library/Application Support/com.amirfone.onesheet/notes.json`, with 14 days of backups beside it. The app never uses the network.

The notes and reminders are left out of screenshots, recordings and screen shares. Apple does not promise this for every capture method, so check it once in the meeting app you use. The menu bar icon stays visible.

## Build

```sh
npm install
npm test && npm run test:e2e
./scripts/build.sh
```

Built with Tauri, ProseMirror and Solid. [MIT](LICENSE). The typeface is Mona Sans, under the [Open Font License](docs/FONT-LICENSE.txt).
