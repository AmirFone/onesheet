//! Window behaviour that AppKit owns: the notes window, and the reminder panel
//! that appears over other apps without taking the keyboard from them.

use objc2::rc::Retained;
use objc2_app_kit::{
    NSApplication, NSColor, NSSound, NSStatusWindowLevel, NSWindow, NSWindowCollectionBehavior,
};
use objc2_foundation::{MainThreadMarker, NSString};
use tauri::{AppHandle, LogicalSize, Manager, PhysicalPosition, WebviewWindow};

const PANEL_WIDTH: f64 = 340.0;
const PANEL_MARGIN: f64 = 12.0;
const PANEL_CORNER_RADIUS: f64 = 10.0;

pub fn main_window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("main").expect("main window exists")
}

pub fn panel_window(app: &AppHandle) -> WebviewWindow {
    app.get_webview_window("panel")
        .expect("panel window exists")
}

fn ns_window(window: &WebviewWindow) -> tauri::Result<Retained<NSWindow>> {
    let pointer = window.ns_window()?.cast::<NSWindow>();
    // SAFETY: Tauri returns the live NSWindow behind this webview window.
    Ok(unsafe { Retained::retain(pointer) }.expect("window has an NSWindow"))
}

pub fn show_main(app: &AppHandle) -> tauri::Result<()> {
    let window = main_window(app);
    window.unminimize()?;
    window.show()?;
    window.set_focus()
}

/// Hides the notes and gives the keyboard back to the app used before them.
pub fn hide_main(app: &AppHandle) -> tauri::Result<()> {
    main_window(app).hide()?;
    if let Some(main_thread) = MainThreadMarker::new() {
        NSApplication::sharedApplication(main_thread).hide(None);
    }
    Ok(())
}

pub fn toggle_main(app: &AppHandle) -> tauri::Result<()> {
    let window = main_window(app);
    if window.is_visible()? && window.is_focused()? {
        hide_main(app)
    } else {
        show_main(app)
    }
}

pub fn prepare_panel(app: &AppHandle) -> tauri::Result<()> {
    let window = ns_window(&panel_window(app))?;
    window.setLevel(NSStatusWindowLevel);
    window.setCanHide(false);
    window.setCollectionBehavior(
        NSWindowCollectionBehavior::CanJoinAllSpaces
            | NSWindowCollectionBehavior::FullScreenAuxiliary
            | NSWindowCollectionBehavior::Stationary
            | NSWindowCollectionBehavior::IgnoresCycle,
    );
    window.setOpaque(false);
    window.setBackgroundColor(Some(&NSColor::clearColor()));
    if let Some(view) = window.contentView() {
        view.setWantsLayer(true);
        if let Some(layer) = view.layer() {
            layer.setCornerRadius(PANEL_CORNER_RADIUS);
            layer.setMasksToBounds(true);
        }
    }
    Ok(())
}

/// Shows the panel in the top right of the screen the pointer is on.
pub fn show_panel(app: &AppHandle, height: f64) -> tauri::Result<()> {
    let panel = panel_window(app);
    let cursor = app.cursor_position()?;
    let monitor = match app.monitor_from_point(cursor.x, cursor.y)? {
        Some(monitor) => Some(monitor),
        None => app.primary_monitor()?,
    };
    panel.set_size(LogicalSize::new(PANEL_WIDTH, height))?;
    if let Some(monitor) = monitor {
        let area = monitor.work_area();
        let scale = monitor.scale_factor();
        let right = f64::from(area.position.x) + f64::from(area.size.width);
        panel.set_position(PhysicalPosition::new(
            right - (PANEL_WIDTH + PANEL_MARGIN) * scale,
            f64::from(area.position.y) + PANEL_MARGIN * scale,
        ))?;
    }
    ns_window(&panel)?.orderFrontRegardless();
    Ok(())
}

pub fn play_reminder_sound() {
    if let Some(sound) = NSSound::soundNamed(&NSString::from_str("Glass")) {
        sound.play();
    }
}
