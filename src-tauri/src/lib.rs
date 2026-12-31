mod reminders;
mod store;
mod windows;

use std::{
    collections::BTreeMap,
    sync::{Mutex, MutexGuard},
    thread,
    time::Duration,
};

use tauri::{
    AppHandle, Emitter, Manager, RunEvent, State, WindowEvent,
    menu::{AboutMetadata, Menu, MenuItem, PredefinedMenuItem, Submenu},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

use reminders::{Reminder, Repeat};
use store::{Row, Settings, Sheet, Store};

const TICK: Duration = Duration::from_millis(500);
const TOGGLE_SHORTCUT: &str = "ctrl+alt+n";
const STARTED_AT_LOGIN: &str = "--background";

struct Notes(Mutex<Store>);

impl Notes {
    fn lock(&self) -> MutexGuard<'_, Store> {
        self.0.lock().expect("notes lock is never poisoned")
    }
}

type Reminders = BTreeMap<String, Reminder>;

fn now() -> i64 {
    chrono::Utc::now().timestamp_millis()
}

#[tauri::command]
fn load(notes: State<Notes>) -> Sheet {
    notes.lock().sheet.clone()
}

#[tauri::command]
fn save_rows(rows: Vec<Row>, notes: State<Notes>) {
    notes.lock().edit(|sheet| sheet.rows = rows);
}

fn change_reminders(app: &AppHandle, change: impl FnOnce(&mut Reminders)) -> tauri::Result<()> {
    let reminders = app.state::<Notes>().lock().edit(|sheet| {
        change(&mut sheet.reminders);
        sheet.reminders.clone()
    });
    app.emit("reminders", reminders)
}

#[tauri::command]
fn set_reminder(
    id: String,
    at: i64,
    nag_minutes: u32,
    repeat: Option<Repeat>,
    app: AppHandle,
) -> tauri::Result<()> {
    change_reminders(&app, |reminders| {
        reminders.insert(id, Reminder::new(at, nag_minutes, repeat));
    })
}

#[tauri::command]
fn clear_reminder(id: String, app: AppHandle) -> tauri::Result<()> {
    change_reminders(&app, |reminders| {
        reminders.remove(&id);
    })
}

#[tauri::command]
fn postpone_reminder(id: String, app: AppHandle) -> tauri::Result<()> {
    change_reminders(&app, |reminders| {
        if let Some(reminder) = reminders.get_mut(&id) {
            reminder.postpone(now());
        }
    })
}

/// Returns whether the reminder will be back on a later date.
fn answer(app: &AppHandle, id: &str) -> tauri::Result<bool> {
    let mut returns = false;
    change_reminders(app, |reminders| {
        if let Some(next) = reminders.remove(id).and_then(|it| it.answered(now())) {
            reminders.insert(id.into(), next);
            returns = true;
        }
    })?;
    Ok(returns)
}

#[tauri::command]
fn answer_reminder(id: String, app: AppHandle) -> tauri::Result<()> {
    answer(&app, &id).map(drop)
}

/// The editor owns the rows, so it is asked to check the row off. A repeating
/// row is only done for now: checked off, it would stay silent next time.
#[tauri::command]
fn complete_row(id: String, app: AppHandle) -> tauri::Result<()> {
    if answer(&app, &id)? {
        return Ok(());
    }
    app.emit_to("main", "complete-row", id)
}

#[tauri::command]
fn open_row(id: String, app: AppHandle) -> tauri::Result<()> {
    windows::show_main(&app)?;
    app.emit_to("main", "open-row", id)
}

#[tauri::command]
fn show_panel(height: f64, app: AppHandle) -> tauri::Result<()> {
    windows::show_panel(&app, height)
}

#[tauri::command]
fn hide_panel(app: AppHandle) -> tauri::Result<()> {
    windows::panel_window(&app).hide()
}

#[tauri::command]
fn set_settings(settings: Settings, app: AppHandle) -> Result<(), String> {
    app.state::<Notes>()
        .lock()
        .edit(|sheet| sheet.settings = settings.clone());
    apply_settings(&app, &settings).map_err(|error| error.to_string())
}

fn apply_settings(app: &AppHandle, settings: &Settings) -> Result<(), Box<dyn std::error::Error>> {
    for window in [windows::main_window(app), windows::panel_window(app)] {
        window.set_content_protected(settings.hide_from_capture)?;
    }
    app.set_activation_policy(if settings.show_in_dock {
        tauri::ActivationPolicy::Regular
    } else {
        tauri::ActivationPolicy::Accessory
    })?;
    apply_launch_at_login(app, settings.launch_at_login)
}

/// Only an installed copy may register itself: a login item that points into a
/// disk image or a build folder is broken by the next restart.
fn apply_launch_at_login(app: &AppHandle, enabled: bool) -> Result<(), Box<dyn std::error::Error>> {
    let installed = std::env::current_exe()?
        .components()
        .any(|part| part.as_os_str() == "Applications");
    let autolaunch = app.autolaunch();
    if enabled && installed {
        autolaunch.enable()?;
    } else if !enabled && autolaunch.is_enabled()? {
        autolaunch.disable()?;
    }
    Ok(())
}

/// Saves edits and shows reminders for as long as the app runs. Due times are
/// compared with the wall clock, so sleep and clock changes need no handling.
fn run_background_loop(app: AppHandle) {
    let mut save_failed = false;
    loop {
        thread::sleep(TICK);
        let notes = app.state::<Notes>();
        let mut store = notes.lock();

        let saved = store.flush();
        if saved.is_err() != save_failed {
            save_failed = saved.is_err();
            let message = saved.err().map(|error| error.to_string());
            report(app.emit_to("main", "save-error", message));
        }

        let due = store.sheet.due(now());
        if due.is_empty() {
            continue;
        }
        let sound = store.sheet.settings.sound;
        drop(store);

        report(change_reminders(&app, |reminders| {
            for shown in &due {
                if let Some(reminder) = reminders.get_mut(&shown.id) {
                    reminder.postpone(now());
                }
            }
        }));
        report(app.emit_to("panel", "due", &due));
        if sound {
            report(app.run_on_main_thread(windows::play_reminder_sound));
        }
    }
}

fn report(result: tauri::Result<()>) {
    if let Err(error) = result {
        log::error!("{error}");
    }
}

/// App Nap would otherwise delay reminders while the notes are hidden.
fn stay_awake_in_background() {
    use objc2_foundation::{NSActivityOptions, NSProcessInfo, NSString};
    let activity = NSProcessInfo::processInfo().beginActivityWithOptions_reason(
        NSActivityOptions::UserInitiatedAllowingIdleSystemSleep,
        &NSString::from_str("Reminders have to arrive on time"),
    );
    std::mem::forget(activity);
}

/// Undo and Redo are left out on purpose: as menu items they would take the
/// keys before the editor's own history sees them.
fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let about = AboutMetadata {
        version: Some(app.package_info().version.to_string()),
        ..Default::default()
    };
    Menu::with_items(
        app,
        &[
            &Submenu::with_items(
                app,
                "Onesheet",
                true,
                &[
                    &PredefinedMenuItem::about(app, None, Some(about))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, None)?,
                    &PredefinedMenuItem::hide_others(app, None)?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::quit(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Edit",
                true,
                &[
                    &PredefinedMenuItem::cut(app, None)?,
                    &PredefinedMenuItem::copy(app, None)?,
                    &PredefinedMenuItem::paste(app, None)?,
                    &PredefinedMenuItem::select_all(app, None)?,
                ],
            )?,
            &Submenu::with_items(
                app,
                "Window",
                true,
                &[
                    &PredefinedMenuItem::minimize(app, None)?,
                    &PredefinedMenuItem::close_window(app, None)?,
                ],
            )?,
        ],
    )
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Open Onesheet", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit", true, None::<&str>)?;
    TrayIconBuilder::with_id("tray")
        .icon_templated(tauri::include_image!("icons/tray.png"))
        .menu(&Menu::with_items(app, &[&open, &quit])?)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => report(windows::show_main(app)),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                report(windows::toggle_main(tray.app_handle()));
            }
        })
        .build(app)?;
    Ok(())
}

pub fn run() {
    env_logger::Builder::from_env(env_logger::Env::default().default_filter_or("warn")).init();

    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            report(windows::show_main(app));
        }))
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![STARTED_AT_LOGIN]),
        ))
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, _, event| {
                    if event.state() == ShortcutState::Pressed {
                        report(windows::toggle_main(app));
                    }
                })
                .build(),
        )
        .menu(build_menu)
        .setup(|app| {
            let handle = app.handle().clone();
            let dir = match std::env::var_os("ONESHEET_DATA_DIR") {
                Some(dir) => dir.into(),
                None => app.path().app_data_dir()?,
            };
            let store = Store::open(dir)?;
            let settings = store.sheet.settings.clone();
            app.manage(Notes(Mutex::new(store)));

            if let Err(error) = apply_settings(&handle, &settings) {
                log::error!("could not apply settings: {error}");
            }
            if let Err(error) = app.global_shortcut().register(TOGGLE_SHORTCUT) {
                log::warn!("{TOGGLE_SHORTCUT} is taken by another app: {error}");
            }
            windows::prepare_panel(&handle)?;
            build_tray(&handle)?;
            stay_awake_in_background();
            if !std::env::args().any(|arg| arg == STARTED_AT_LOGIN) {
                windows::show_main(&handle)?;
            }
            thread::spawn(move || run_background_loop(handle));
            Ok(())
        })
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();
                if window.label() == "main" {
                    report(windows::hide_main(window.app_handle()));
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            load,
            save_rows,
            set_reminder,
            clear_reminder,
            answer_reminder,
            postpone_reminder,
            complete_row,
            open_row,
            show_panel,
            hide_panel,
            set_settings,
        ])
        .build(tauri::generate_context!())
        .expect("the app configuration is valid")
        .run(|app, event| match event {
            RunEvent::Reopen { .. } => report(windows::show_main(app)),
            RunEvent::Exit => {
                if let Err(error) = app.state::<Notes>().lock().flush() {
                    log::error!("could not save on quit: {error}");
                }
            }
            _ => {}
        });
}
