//! The sheet and everything attached to it, held in memory and kept in one
//! readable JSON file.

use std::{
    collections::BTreeMap,
    fs::{self, File, OpenOptions},
    io::{self, Write},
    os::unix::fs::OpenOptionsExt,
    path::{Path, PathBuf},
};

use chrono::Local;
use serde::{Deserialize, Serialize};

use crate::reminders::Reminder;

const DAILY_BACKUPS: usize = 14;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Span {
    pub text: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub highlight: Option<String>,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum RowKind {
    Note,
    Category,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Row {
    pub id: String,
    pub kind: RowKind,
    pub indent: u32,
    pub checked: bool,
    pub collapsed: bool,
    /// On a section: its rows cannot be read until they are revealed.
    #[serde(default)]
    pub blurred: bool,
    pub content: Vec<Span>,
}

impl Row {
    pub fn text(&self) -> String {
        self.content.iter().map(|span| span.text.as_str()).collect()
    }
}

/// How bullets look. The page owns the names of shapes and sizes.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(default)]
pub struct Bullets {
    pub main: BulletStyle,
    pub sub: BulletStyle,
    pub size: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct BulletStyle {
    pub shape: String,
    pub color: String,
}

impl Default for Bullets {
    fn default() -> Self {
        let style = |shape: &str, color: &str| BulletStyle {
            shape: shape.into(),
            color: color.into(),
        };
        Self {
            main: style("dot", "#ffc05a"),
            sub: style("ring", "#a5c8f2"),
            size: "medium".into(),
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub nag_minutes: u32,
    pub sound: bool,
    pub hide_from_capture: bool,
    pub show_in_dock: bool,
    pub launch_at_login: bool,
    pub hide_done: bool,
    /// Crossing a row off moves it below the open rows around it.
    pub sink_done: bool,
    /// How far the light behind the notes wanders, 0 to 100.
    pub movement: u8,
    pub bullets: Bullets,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            nag_minutes: 10,
            sound: true,
            hide_from_capture: true,
            show_in_dock: false,
            launch_at_login: true,
            hide_done: false,
            sink_done: true,
            movement: 50,
            bullets: Bullets::default(),
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Sheet {
    pub rows: Vec<Row>,
    #[serde(default)]
    pub reminders: BTreeMap<String, Reminder>,
    #[serde(default)]
    pub settings: Settings,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DueReminder {
    pub id: String,
    pub text: String,
    pub category: Option<String>,
    pub blurred: bool,
    pub at: i64,
    pub nag_minutes: u32,
}

impl Sheet {
    /// Reminders to show now. Checking a row off or deleting it silences its
    /// reminder; undoing that brings the reminder back.
    pub fn due(&self, now: i64) -> Vec<DueReminder> {
        let mut category = None;
        let mut blurred = false;
        let mut due = Vec::new();
        for row in &self.rows {
            if row.kind == RowKind::Category {
                category = Some(row.text());
                blurred = row.blurred;
            }
            let Some(reminder) = self.reminders.get(&row.id) else {
                continue;
            };
            if !row.checked && reminder.is_due(now) {
                due.push(DueReminder {
                    id: row.id.clone(),
                    text: row.text(),
                    category: category.clone().filter(|_| row.kind == RowKind::Note),
                    blurred: blurred && row.kind == RowKind::Note,
                    at: reminder.at,
                    nag_minutes: reminder.nag_minutes,
                });
            }
        }
        due
    }

    fn drop_orphaned_reminders(&mut self) {
        let rows = &self.rows;
        self.reminders
            .retain(|id, _| rows.iter().any(|row| &row.id == id));
    }
}

pub struct Store {
    dir: PathBuf,
    pub sheet: Sheet,
    dirty: bool,
}

impl Store {
    /// Opens the sheet in `dir`. A damaged file is set aside, never
    /// overwritten, and the newest readable backup takes its place.
    pub fn open(dir: PathBuf) -> io::Result<Self> {
        fs::create_dir_all(dir.join("backups"))?;
        let mut store = Self {
            dir,
            sheet: Sheet::default(),
            dirty: false,
        };
        match read_sheet(&store.file()) {
            Ok(sheet) => store.sheet = sheet,
            Err(error) if error.kind() == io::ErrorKind::NotFound => {}
            Err(error) if error.kind() == io::ErrorKind::InvalidData => {
                let aside = format!("damaged-{}.json", Local::now().format("%Y%m%d-%H%M%S"));
                log::error!("notes file is damaged ({error}), keeping it as {aside}");
                fs::rename(store.file(), store.dir.join(aside))?;
                if let Some(sheet) = store.newest_backup() {
                    store.sheet = sheet;
                    store.dirty = true;
                }
            }
            Err(error) => return Err(error),
        }
        store.sheet.drop_orphaned_reminders();
        Ok(store)
    }

    pub fn edit<T>(&mut self, change: impl FnOnce(&mut Sheet) -> T) -> T {
        self.dirty = true;
        change(&mut self.sheet)
    }

    /// Writes pending changes. On failure they stay pending for the next call.
    pub fn flush(&mut self) -> io::Result<()> {
        if !self.dirty {
            return Ok(());
        }
        self.back_up_once_a_day()?;
        let staged = self.dir.join("notes.json.new");
        let mut file = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(true)
            .mode(0o600)
            .open(&staged)?;
        file.write_all(&serde_json::to_vec_pretty(&self.sheet)?)?;
        file.sync_all()?;
        fs::rename(&staged, self.file())?;
        self.dirty = false;
        Ok(())
    }

    fn file(&self) -> PathBuf {
        self.dir.join("notes.json")
    }

    /// Keeps the sheet as it was before the first change of each day.
    fn back_up_once_a_day(&self) -> io::Result<()> {
        let today = format!("{}.json", Local::now().format("%Y-%m-%d"));
        let backup = self.dir.join("backups").join(today);
        if backup.exists() || !self.file().exists() {
            return Ok(());
        }
        fs::copy(self.file(), backup)?;
        let backups = self.backups()?;
        for old in backups.iter().rev().skip(DAILY_BACKUPS) {
            fs::remove_file(old)?;
        }
        Ok(())
    }

    /// Oldest first; the names are dates.
    fn backups(&self) -> io::Result<Vec<PathBuf>> {
        let mut paths = fs::read_dir(self.dir.join("backups"))?
            .map(|entry| entry.map(|entry| entry.path()))
            .collect::<io::Result<Vec<_>>>()?;
        paths.retain(|path| path.extension().is_some_and(|ext| ext == "json"));
        paths.sort();
        Ok(paths)
    }

    fn newest_backup(&self) -> Option<Sheet> {
        let backups = self.backups().ok()?;
        backups.iter().rev().find_map(|path| read_sheet(path).ok())
    }
}

fn read_sheet(path: &Path) -> io::Result<Sheet> {
    Ok(serde_json::from_reader(io::BufReader::new(File::open(
        path,
    )?))?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn row(id: &str, kind: RowKind, text: &str) -> Row {
        Row {
            id: id.into(),
            kind,
            indent: 0,
            checked: false,
            collapsed: false,
            blurred: false,
            content: vec![Span {
                text: text.into(),
                highlight: None,
            }],
        }
    }

    fn sheet_with_reminder() -> Sheet {
        Sheet {
            rows: vec![
                row("work", RowKind::Category, "Work"),
                row("call", RowKind::Note, "Call the bank"),
            ],
            reminders: BTreeMap::from([("call".into(), Reminder::new(1_000, 10, None))]),
            settings: Settings::default(),
        }
    }

    #[test]
    fn due_reminders_carry_their_text_and_category() {
        let due = sheet_with_reminder().due(1_000);
        assert_eq!(due.len(), 1);
        assert_eq!(due[0].text, "Call the bank");
        assert_eq!(due[0].category.as_deref(), Some("Work"));
    }

    #[test]
    fn a_reminder_in_a_blurred_section_is_blurred_too() {
        let mut sheet = sheet_with_reminder();
        assert!(!sheet.due(1_000)[0].blurred);
        sheet.rows[0].blurred = true;
        assert!(sheet.due(1_000)[0].blurred);
    }

    #[test]
    fn notes_saved_before_sections_could_blur_still_open() {
        let row: Row = serde_json::from_str(
            r#"{"id":"a","kind":"note","indent":0,"checked":false,"collapsed":false,"content":[]}"#,
        )
        .unwrap();
        assert!(!row.blurred);
    }

    #[test]
    fn a_checked_row_is_silent_until_unchecked() {
        let mut sheet = sheet_with_reminder();
        sheet.rows[1].checked = true;
        assert!(sheet.due(1_000).is_empty());
        sheet.rows[1].checked = false;
        assert_eq!(sheet.due(1_000).len(), 1);
    }

    #[test]
    fn a_deleted_row_is_silent_until_undone() {
        let mut sheet = sheet_with_reminder();
        let deleted = sheet.rows.pop().unwrap();
        assert!(sheet.due(1_000).is_empty());
        sheet.rows.push(deleted);
        assert_eq!(sheet.due(1_000).len(), 1);
    }

    #[test]
    fn survives_a_restart() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(dir.path().into()).unwrap();
        store.edit(|sheet| *sheet = sheet_with_reminder());
        store.flush().unwrap();
        let reopened = Store::open(dir.path().into()).unwrap();
        assert_eq!(reopened.sheet, sheet_with_reminder());
    }

    #[test]
    fn a_damaged_file_is_kept_and_the_backup_restored() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(dir.path().into()).unwrap();
        store.edit(|sheet| *sheet = sheet_with_reminder());
        store.flush().unwrap();
        store.edit(|sheet| sheet.rows.truncate(1));
        store.flush().unwrap();
        fs::write(dir.path().join("notes.json"), "{ half a fi").unwrap();

        let recovered = Store::open(dir.path().into()).unwrap();
        assert_eq!(recovered.sheet, sheet_with_reminder());
        let kept = fs::read_dir(dir.path())
            .unwrap()
            .filter_map(Result::ok)
            .any(|entry| entry.file_name().to_string_lossy().starts_with("damaged-"));
        assert!(kept);
    }

    #[test]
    fn reminders_of_rows_deleted_last_session_are_dropped() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(dir.path().into()).unwrap();
        store.edit(|sheet| {
            *sheet = sheet_with_reminder();
            sheet.rows.pop();
        });
        store.flush().unwrap();
        assert!(
            Store::open(dir.path().into())
                .unwrap()
                .sheet
                .reminders
                .is_empty()
        );
    }

    #[test]
    fn settings_missing_from_an_older_file_take_their_defaults() {
        let sheet: Sheet = serde_json::from_str(
            r#"{"rows":[],"settings":{"nagMinutes":5,"appearance":"paper","glow":50}}"#,
        )
        .unwrap();
        assert_eq!(sheet.settings.nag_minutes, 5);
        assert!(sheet.settings.hide_from_capture);
        assert_eq!(sheet.settings.movement, 50);
        assert!(sheet.settings.sink_done);
        assert_eq!(sheet.settings.bullets, Bullets::default());
    }

    #[test]
    fn a_failed_write_is_retried() {
        let dir = tempfile::tempdir().unwrap();
        let mut store = Store::open(dir.path().into()).unwrap();
        store.edit(|sheet| *sheet = sheet_with_reminder());
        let blocker = dir.path().join("notes.json.new");
        fs::create_dir(&blocker).unwrap();
        assert!(store.flush().is_err());
        fs::remove_dir(&blocker).unwrap();
        store.flush().unwrap();
        assert_eq!(
            Store::open(dir.path().into()).unwrap().sheet,
            sheet_with_reminder()
        );
    }
}
