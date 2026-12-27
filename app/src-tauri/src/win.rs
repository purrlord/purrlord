//! What only Windows needs: a strip that is no window among the others, that makes room for a film or a game, and that
//! leaves the keyboard where it was; a picture for the taskbar that says how many wait for you; one Purrlord at a time;
//! and a photo on the clipboard. A Mac does most of this by itself, and the rest of it is in `main.rs` and `photo.rs`.

use std::sync::atomic::{AtomicU64, Ordering};
use tauri::image::Image;
use tauri::tray::TrayIcon;
use tauri::{Manager, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2Controller3, ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL, COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED, COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED,
};
use webview2_com::ProcessFailedEventHandler;
use windows_core::Interface;
use windows_sys::core::{w, PCWSTR};
use windows_sys::Win32::Devices::Display::{
    DisplayConfigGetDeviceInfo, GetDisplayConfigBufferSizes, QueryDisplayConfig, DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, DISPLAYCONFIG_DEVICE_INFO_HEADER, DISPLAYCONFIG_MODE_INFO,
    DISPLAYCONFIG_PATH_INFO, DISPLAYCONFIG_SOURCE_DEVICE_NAME, DISPLAYCONFIG_TARGET_DEVICE_NAME, QDC_ONLY_ACTIVE_PATHS,
};
use windows_sys::Win32::Foundation::{GetLastError, GlobalFree, ERROR_ACCESS_DENIED, ERROR_ALREADY_EXISTS, ERROR_INSUFFICIENT_BUFFER, HWND, LPARAM, LRESULT, POINT, RECT, WAIT_OBJECT_0, WPARAM};
use windows_sys::Win32::Graphics::Dwm::{DwmGetWindowAttribute, DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CLOAKED, DWMWA_COLOR_NONE, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND};
use windows_sys::Win32::Graphics::Gdi::{
    CreateCompatibleDC, CreateDIBSection, CreateFontW, DeleteDC, DeleteObject, DrawTextW, GdiFlush, GetMonitorInfoW, MonitorFromPoint, MonitorFromWindow, SelectObject, SetBkMode, SetTextColor, ANTIALIASED_QUALITY, BITMAPINFO,
    BITMAPINFOHEADER, DIB_RGB_COLORS, DT_CENTER, DT_NOCLIP, DT_SINGLELINE, DT_VCENTER, FW_BOLD, HMONITOR, MONITORINFO, MONITOR_DEFAULTTONEAREST, MONITOR_DEFAULTTOPRIMARY, TRANSPARENT,
};
use windows_sys::Win32::System::DataExchange::{CloseClipboard, EmptyClipboard, OpenClipboard, RegisterClipboardFormatW, SetClipboardData};
use windows_sys::Win32::System::Memory::{GlobalAlloc, GlobalLock, GlobalUnlock, GMEM_MOVEABLE};
use windows_sys::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};
use windows_sys::Win32::System::Registry::{RegGetValueW, HKEY_CURRENT_USER, RRF_RT_REG_DWORD};
use windows_sys::Win32::System::Threading::{CreateEventW, GetCurrentProcessId, GetCurrentThreadId, SetEvent, WaitForSingleObject, INFINITE};
use windows_sys::Win32::UI::HiDpi::{GetDpiForMonitor, MDT_EFFECTIVE_DPI};
use windows_sys::Win32::UI::Shell::{DefSubclassProc, SHAppBarMessage, SetWindowSubclass, ABE_BOTTOM, ABM_GETAUTOHIDEBAREX, APPBARDATA};
use windows_sys::Win32::UI::WindowsAndMessaging::{
    AllowSetForegroundWindow, EnumWindows, GetClassNameW, GetCursorPos, GetForegroundWindow, GetGUIThreadInfo, GetShellWindow, GetWindowLongW, GetWindowRect, GetWindowThreadProcessId, IsIconic, IsWindowVisible, IsZoomed, SetWindowLongW, ShowWindow, ASFW_ANY, GUITHREADINFO, GUI_INMENUMODE, GUI_POPUPMENUMODE, GWL_EXSTYLE, GWL_STYLE,
    STYLESTRUCT, SW_SHOWNA, WM_STYLECHANGING, WS_CAPTION, WS_EX_APPWINDOW, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TRANSPARENT, WS_THICKFRAME, WS_VISIBLE,
};

/// Which process a window belongs to.
fn owner(window: HWND) -> u32 {
    let mut pid = 0;
    unsafe { GetWindowThreadProcessId(window, &mut pid) };
    pid
}

/// It is one of this app's own windows.
fn ours(window: HWND) -> bool {
    !window.is_null() && owner(window) == unsafe { GetCurrentProcessId() }
}

/// Which window the user was in before touching a cat.
pub mod front {
    use super::ours;
    use std::cell::Cell;
    use std::ptr::null_mut;
    use windows_sys::Win32::Foundation::HWND;
    use windows_sys::Win32::UI::WindowsAndMessaging::{GetForegroundWindow, SetForegroundWindow};

    thread_local! {
        /// Asked and answered on the main thread only.
        static BEFORE: Cell<HWND> = const { Cell::new(null_mut()) };
        static ASIDE: Cell<HWND> = const { Cell::new(null_mut()) };
    }

    /// Notes the window in front, unless it is one of this app. Returns whether there was one.
    pub fn remember() -> bool {
        let front = unsafe { GetForegroundWindow() };
        let front = if ours(front) { null_mut() } else { front };
        BEFORE.set(front);
        !front.is_null()
    }

    /// The same, but while one of this app is in front it stays the one it was.
    pub fn again() -> bool {
        let front = unsafe { GetForegroundWindow() };
        !front.is_null() && !ours(front) && !BEFORE.replace(front).is_null()
    }

    pub fn set_aside() -> bool {
        ASIDE.set(BEFORE.replace(null_mut()));
        !ASIDE.get().is_null()
    }

    /// Puts the window that was set aside in front again, if one of this app is there now.
    pub fn take_back() -> bool {
        let before = ASIDE.replace(null_mut());
        if before.is_null() {
            return false;
        }
        BEFORE.set(before);
        give_back()
    }

    /// Puts the noted window back in front if this app took its place. Returns whether it did.
    pub fn give_back() -> bool {
        let before = BEFORE.get();
        !before.is_null() && unsafe { ours(GetForegroundWindow()) && SetForegroundWindow(before) != 0 }
    }

    pub fn forget() -> bool {
        !BEFORE.replace(null_mut()).is_null()
    }
}

/// The computer has a battery and runs on it.
pub fn unplugged() -> bool {
    let mut power: SYSTEM_POWER_STATUS = unsafe { std::mem::zeroed() };
    unsafe { GetSystemPowerStatus(&mut power) != 0 && power.ACLineStatus == 0 }
}

/// The main thread, which asks this itself, has a menu open.
pub fn choosing() -> bool {
    let mut is: GUITHREADINFO = unsafe { std::mem::zeroed() };
    is.cbSize = size_of::<GUITHREADINFO>() as u32;
    unsafe { GetGUIThreadInfo(GetCurrentThreadId(), &mut is) != 0 && is.flags & (GUI_INMENUMODE | GUI_POPUPMENUMODE) != 0 }
}

/// Where the pointer is on the screens, in pixels. Asked of the system itself: the window would have its own thread
/// woken for the answer, many times a second.
pub fn cursor() -> Option<(f64, f64)> {
    let mut at = POINT { x: 0, y: 0 };
    (unsafe { GetCursorPos(&mut at) } != 0).then_some((at.x.into(), at.y.into()))
}

/// Makes the strip a window that is not in the taskbar, not among those that Alt+Tab goes through, and on every desktop.
pub fn settle(strip: HWND) {
    unsafe {
        SetWindowSubclass(strip, Some(settled), 1, 0);
        SetWindowLongW(strip, GWL_EXSTYLE, GetWindowLongW(strip, GWL_EXSTYLE)); // through `settled`
        // Windows 11 rounds off the corners of a window and draws a line around it.
        for (what, how) in [(DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND as u32), (DWMWA_BORDER_COLOR, DWMWA_COLOR_NONE)] {
            DwmSetWindowAttribute(strip, what as u32, (&raw const how).cast(), 4);
        }
    }
}

/// The window's styles are written anew whenever it is shown, takes clicks or lets them through. They are put right as
/// they come: it is a tool and no app, and once `appear` has shown it, it stays visible. While the pointer is on a cat a
/// click makes it the active window, or else Windows would not let that click bring the window of a session to the
/// front. `front` gives the keyboard back after any other click.
unsafe extern "system" fn settled(window: HWND, message: u32, wparam: WPARAM, lparam: LPARAM, _id: usize, _data: usize) -> LRESULT {
    match message {
        WM_STYLECHANGING if wparam as i32 == GWL_EXSTYLE => {
            let style = &mut *(lparam as *mut STYLESTRUCT);
            style.styleNew = style.styleNew & !WS_EX_APPWINDOW | WS_EX_TOOLWINDOW;
            if style.styleNew & WS_EX_TRANSPARENT == 0 {
                style.styleNew &= !WS_EX_NOACTIVATE;
            }
        }
        WM_STYLECHANGING if wparam as i32 == GWL_STYLE => {
            let style = &mut *(lparam as *mut STYLESTRUCT);
            style.styleNew |= style.styleOld & WS_VISIBLE;
        }
        _ => {}
    }
    DefSubclassProc(window, message, wparam, lparam)
}

/// Shows the strip without making it the active window, which would take the keyboard from whoever is typing. What Tauri
/// does to show a window makes it the active one, but not when it can be seen already.
pub fn appear(window: &WebviewWindow) {
    if let Ok(strip) = window.hwnd() {
        unsafe { ShowWindow(strip.0 as HWND, SW_SHOWNA) };
    }
}

/// Lets WebView2 give back what memory it can while the strip is out of sight, or have what it needs again.
pub fn rest(window: &WebviewWindow, out: bool) {
    let _ = window.with_webview(move |view| unsafe {
        if let Ok(page) = view.controller().CoreWebView2().and_then(|page| page.cast::<ICoreWebView2_19>()) {
            let _ = page.SetMemoryUsageTargetLevel(if out { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW } else { COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL });
        }
    });
}

/// Hears of it when the page of this window dies, or all of WebView2, and has it mended. What else WebView2 runs, such as
/// the process that draws for all pages, it starts again by itself.
pub fn heed(window: &WebviewWindow) {
    let (app, name) = (window.app_handle().clone(), window.label().to_string());
    let _ = window.with_webview(move |view| {
        let died = ProcessFailedEventHandler::create(Box::new(move |_, said| {
            let mut kind = Default::default();
            if let Some(said) = said {
                unsafe { said.ProcessFailedKind(&mut kind)? };
                let whole = kind == COREWEBVIEW2_PROCESS_FAILED_KIND_BROWSER_PROCESS_EXITED;
                if whole || kind == COREWEBVIEW2_PROCESS_FAILED_KIND_RENDER_PROCESS_EXITED {
                    crate::mend::fell(&app, &name, whole);
                }
            }
            Ok(())
        }));
        if let Ok(page) = unsafe { view.controller().CoreWebView2() } {
            let _ = unsafe { page.add_ProcessFailed(&died, &mut 0) };
        }
    });
}

/// How much larger than the scale of its screen WebView2 last said that it draws the page: the size of text that was
/// chosen for the whole system. Zero until it was asked.
static LARGER: AtomicU64 = AtomicU64::new(0);

/// How many pixels make a point of the page on a screen of this scale. The strip may be on one of another scale now.
pub fn scale(window: &WebviewWindow, screen: f64) -> f64 {
    let own = window.scale_factor().unwrap_or(screen);
    let _ = window.with_webview(move |view| {
        let mut scale = 0.0;
        if view.controller().cast::<ICoreWebView2Controller3>().is_ok_and(|view| unsafe { view.RasterizationScale(&mut scale) }.is_ok()) {
            LARGER.store((scale / own).to_bits(), Ordering::Relaxed);
        }
    });
    screen * larger()
}

/// How much larger pages are drawn because of the size of text that was chosen for the whole system.
pub fn larger() -> f64 {
    f64::from_bits(LARGER.load(Ordering::Relaxed)).max(1.0)
}

/// The screen that has this spot on it.
fn under([x, y]: [f64; 2]) -> HMONITOR {
    unsafe { MonitorFromPoint(POINT { x: x as i32, y: y as i32 }, MONITOR_DEFAULTTONEAREST) }
}

/// The whole of a screen, with the taskbar.
fn whole(screen: HMONITOR) -> Option<RECT> {
    let mut info: MONITORINFO = unsafe { std::mem::zeroed() };
    info.cbSize = size_of::<MONITORINFO>() as u32;
    (unsafe { GetMonitorInfoW(screen, &mut info) } != 0).then_some(info.rcMonitor)
}

/// How far over the lower edge of the screen with this spot the strip ends, in pixels. A taskbar that hides itself waits
/// for the pointer at that edge, and would not come out from under a cat.
pub fn lift(at: [f64; 2]) -> f64 {
    let mut bar: APPBARDATA = unsafe { std::mem::zeroed() };
    bar.cbSize = size_of::<APPBARDATA>() as u32;
    bar.uEdge = ABE_BOTTOM;
    let Some(all) = whole(under(at)) else { return 0.0 };
    bar.rc = all;
    if unsafe { SHAppBarMessage(ABM_GETAUTOHIDEBAREX, &mut bar) } != 0 { 2.0 } else { 0.0 }
}

/// The screens that are on: what Windows calls each today, `\\.\DISPLAY1`, where it is plugged in, which stays the same,
/// and what it says it is called.
pub fn screens() -> Vec<(String, String, String)> {
    let read = |text: &[u16]| String::from_utf16_lossy(text.split(|sign| *sign == 0).next().unwrap_or_default());
    let head = |kind, size: usize, adapter, id| DISPLAYCONFIG_DEVICE_INFO_HEADER { r#type: kind, size: size as u32, adapterId: adapter, id };
    unsafe {
        let mut paths = Vec::new();
        for _ in 0..3 {
            let (mut many, mut modes) = (0, 0);
            if GetDisplayConfigBufferSizes(QDC_ONLY_ACTIVE_PATHS, &mut many, &mut modes) != 0 {
                break;
            }
            let mut all = vec![DISPLAYCONFIG_MODE_INFO::default(); modes as usize];
            paths = vec![DISPLAYCONFIG_PATH_INFO::default(); many as usize];
            let done = QueryDisplayConfig(QDC_ONLY_ACTIVE_PATHS, &mut many, paths.as_mut_ptr(), &mut modes, all.as_mut_ptr(), std::ptr::null_mut());
            paths.truncate(if done == 0 { many as usize } else { 0 });
            if done != ERROR_INSUFFICIENT_BUFFER {
                break; // or else one was plugged in since they were counted
            }
        }
        let one = |path: &DISPLAYCONFIG_PATH_INFO| {
            let (from, to) = (path.sourceInfo, path.targetInfo);
            let mut today = DISPLAYCONFIG_SOURCE_DEVICE_NAME { header: head(DISPLAYCONFIG_DEVICE_INFO_GET_SOURCE_NAME, size_of::<DISPLAYCONFIG_SOURCE_DEVICE_NAME>(), from.adapterId, from.id), ..Default::default() };
            let mut always = DISPLAYCONFIG_TARGET_DEVICE_NAME { header: head(DISPLAYCONFIG_DEVICE_INFO_GET_TARGET_NAME, size_of::<DISPLAYCONFIG_TARGET_DEVICE_NAME>(), to.adapterId, to.id), ..Default::default() };
            let known = DisplayConfigGetDeviceInfo(&mut today.header) == 0 && DisplayConfigGetDeviceInfo(&mut always.header) == 0 && always.monitorDevicePath[0] != 0;
            known.then(|| (read(&today.viewGdiDeviceName), read(&always.monitorDevicePath), read(&always.monitorFriendlyDeviceName)))
        };
        paths.iter().filter_map(one).collect()
    }
}

/// Whether a film, a game or a presentation fills the screen the cats are on. The strip makes room for it then, as the
/// taskbar does.
pub struct Full {
    /// The window that fills it.
    over: HWND,
    /// How many looks in a row it has been in front: what is there for a moment only, such as the picture that is
    /// taken of the screen, does not count.
    seen: u32,
    /// The screen that was looked at last.
    screen: HMONITOR,
}

impl Full {
    pub fn new() -> Full {
        Full { over: std::ptr::null_mut(), seen: 0, screen: std::ptr::null_mut() }
    }

    /// Looks again, at the screen that has this spot on it.
    pub fn look(&mut self, at: [f64; 2]) -> bool {
        let front = unsafe { GetForegroundWindow() };
        let here = under(at);
        if here != self.screen {
            // The cats have just come here. Something may have filled it all along, while the user is on another one.
            *self = Full { over: highest(here), seen: 2, screen: here };
        }
        let elsewhere = front.is_null() || ours(front) || unsafe { MonitorFromWindow(front, MONITOR_DEFAULTTONEAREST) } != here;
        let stays = elsewhere && fills(self.over, here);
        self.saw(front, fills(front, here), stays)
    }

    /// The window in front fills the screen or does not. If not, the one that did may stay there: while the user is in a
    /// window on another screen, or in the menu of this app.
    fn saw(&mut self, front: HWND, fills: bool, stays: bool) -> bool {
        if fills {
            self.seen = if front == self.over { self.seen.saturating_add(1) } else { 1 };
            self.over = front;
        } else if !stays {
            (self.over, self.seen) = (std::ptr::null_mut(), 0);
        }
        self.seen > 1
    }
}

/// It is there to be seen: not hidden, not put away, and not on another desktop.
fn shows(window: HWND) -> bool {
    let mut away = 0u32;
    unsafe { DwmGetWindowAttribute(window, DWMWA_CLOAKED as u32, (&raw mut away).cast(), 4) };
    away == 0 && unsafe { IsWindowVisible(window) != 0 && IsIconic(window) == 0 }
}

/// The window that fills this screen, unless another one lies over the middle of it. What clicks go through, or what is
/// never in front, is no window in this sense: this app is not the only one that lays something over everything.
fn highest(screen: HMONITOR) -> HWND {
    unsafe extern "system" fn each(window: HWND, found: LPARAM) -> i32 {
        let (middle, found) = unsafe { &mut *(found as *mut (POINT, HWND)) };
        let mut is: RECT = unsafe { std::mem::zeroed() };
        let odd = unsafe { GetWindowLongW(window, GWL_EXSTYLE) } as u32 & (WS_EX_TRANSPARENT | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE) != 0;
        let there = !odd && !ours(window) && shows(window) && unsafe { GetWindowRect(window, &mut is) } != 0;
        if there && (is.left..is.right).contains(&middle.x) && (is.top..is.bottom).contains(&middle.y) {
            *found = window;
            return 0;
        }
        1
    }
    let Some(all) = whole(screen) else { return std::ptr::null_mut() };
    let mut found = (POINT { x: (all.left + all.right) / 2, y: (all.top + all.bottom) / 2 }, std::ptr::null_mut());
    unsafe { EnumWindows(Some(each), &raw mut found as LPARAM) };
    if fills(found.1, screen) { found.1 } else { std::ptr::null_mut() }
}

/// The window covers the whole of this screen and is not the desktop, the Start menu or the like. One that is only as
/// large as it gets still has its frame, and covers the screen too while the taskbar is hidden.
fn fills(window: HWND, screen: HMONITOR) -> bool {
    if window.is_null() || !shows(window) || owner(window) == owner(unsafe { GetShellWindow() }) || ours(window) {
        return false;
    }
    let mut name = [0u16; 32];
    let long = unsafe { GetClassNameW(window, name.as_mut_ptr(), name.len() as i32) };
    let framed = unsafe { GetWindowLongW(window, GWL_STYLE) as u32 & (WS_CAPTION | WS_THICKFRAME) != 0 && IsZoomed(window) != 0 };
    if framed || String::from_utf16_lossy(&name[..long as usize]) == "Windows.UI.Core.CoreWindow" {
        return false;
    }
    let mut is: RECT = unsafe { std::mem::zeroed() };
    let known = unsafe { GetWindowRect(window, &mut is) } != 0;
    known && whole(screen).is_some_and(|all| is.left <= all.left && is.top <= all.top && is.right >= all.right && is.bottom >= all.bottom)
}

/// What the first Purrlord hears when another one is started.
pub struct Bell(isize);

impl Bell {
    /// Waits until it rings.
    pub fn rings(&self) -> bool {
        unsafe { WaitForSingleObject(self.0 as _, INFINITE) == WAIT_OBJECT_0 }
    }
}

/// The bell, if no other Purrlord runs for whoever is using the computer. If one does, that one is told, and may come to
/// the front.
pub fn alone() -> Option<Bell> {
    unsafe {
        let bell = CreateEventW(std::ptr::null(), 0, 0, w!("Local\\io.github.purrlord.purrlord"));
        match GetLastError() {
            ERROR_ALREADY_EXISTS => {
                AllowSetForegroundWindow(ASFW_ANY);
                SetEvent(bell);
                None
            }
            // That one runs as administrator and cannot be told.
            ERROR_ACCESS_DENIED if bell.is_null() => None,
            _ => Some(Bell(bell as isize)),
        }
    }
}

/// The cat in the taskbar: its outline in the colour that shows there, and how many sessions wait for an answer. A Mac
/// writes that number beside the cat; here there is only the one picture, so it is in it.
pub struct Sign {
    /// What the picture was last made of.
    shown: Option<(usize, bool, usize)>,
}

impl Sign {
    pub fn new() -> Sign {
        Sign { shown: None }
    }

    /// Makes the picture say this number, unless it does. It is also made anew for another size or colour of the taskbar.
    pub fn say(&mut self, tray: &TrayIcon, waiting: usize) {
        let now = (waiting.min(10), light(), large());
        if self.shown != Some(now) && tray.set_icon(Some(picture(now.0, now.1, now.2))).is_ok() {
            let _ = tray.set_tooltip(Some(if waiting > 0 { format!("Purrlord ({waiting})") } else { "Purrlord".into() }));
            self.shown = Some(now);
        }
    }
}

/// The cat alone, for the taskbar as it is now.
pub fn cat() -> Image<'static> {
    picture(0, light(), large())
}

/// How many pixels wide and tall the pictures in the taskbar are: 16 points.
fn large() -> usize {
    let (mut dpi, mut same) = (0, 0);
    let known = unsafe { GetDpiForMonitor(MonitorFromPoint(POINT { x: 0, y: 0 }, MONITOR_DEFAULTTOPRIMARY), MDT_EFFECTIVE_DPI, &mut dpi, &mut same) } == 0;
    if known { (dpi as usize * 16 + 48) / 96 } else { 16 }
}

/// The taskbar is a light one.
fn light() -> bool {
    let (mut is, mut long) = (0u32, 4u32);
    let key = w!("Software\\Microsoft\\Windows\\CurrentVersion\\Themes\\Personalize");
    unsafe { RegGetValueW(HKEY_CURRENT_USER, key, w!("SystemUsesLightTheme"), RRF_RT_REG_DWORD, std::ptr::null_mut(), (&raw mut is).cast(), &mut long) == 0 && is != 0 }
}

/// The cat, as large as the taskbar shows it, and in the corner over its back the number on yellow, like the bubble of a
/// session that waits. Over nine there is no room for a number.
fn picture(waiting: usize, light: bool, size: usize) -> Image<'static> {
    let ink: [f32; 3] = if light { [28.0; 3] } else { [255.0; 3] };
    let cat = outline(size);
    let digits = (waiting > 0).then(|| written(if waiting > 9 { "9+" } else { &"123456789"[waiting - 1..waiting] }, size));
    let round = size as f32 * 0.32; // half of the yellow spot
    let gap = (size as f32 / 16.0).max(1.0);
    let mut rgba = Vec::with_capacity(size * size * 4);
    for (i, cat) in cat.into_iter().enumerate() {
        let (x, y) = ((i % size) as f32 + 0.5, (i / size) as f32 + 0.5);
        let far = (x - (size as f32 - round)).hypot(y - round);
        let within = |edge: f32| (edge - far + 0.5).clamp(0.0, 1.0);
        let (mut colour, mut covered) = (ink, cat);
        if let Some(digits) = &digits {
            let (spot, digit) = (within(round), digits[i]);
            covered = (cat * (1.0 - within(round + gap))).max(spot);
            if spot > 0.0 {
                colour = std::array::from_fn(|c| [251.0, 199.0, 55.0][c] * (1.0 - digit) + [41.0, 26.0, 10.0][c] * digit);
            }
        }
        rgba.extend(colour.map(|c| c.round() as u8));
        rgba.push((covered * 255.0).round() as u8);
    }
    Image::new_owned(rgba, size as u32, size as u32)
}

/// How much of each pixel the menu bar's cat covers when it is as tall as this. It sits on the left.
fn outline(size: usize) -> Vec<f32> {
    let Ok(cat) = Image::from_bytes(include_bytes!("../icons/tray.png")) else { return vec![0.0; size * size] };
    let (wide, tall) = (cat.width() as usize, cat.height() as usize);
    let inked = |x: usize, y: usize| f32::from(cat.rgba()[(y * wide + x) * 4 + 3]) / 255.0;
    let rows: Vec<usize> = (0..tall).filter(|y| (0..wide).any(|x| inked(x, *y) > 0.1)).collect();
    let (Some(top), Some(bottom), Some(left)) = (rows.first(), rows.last(), (0..wide).find(|x| (0..tall).any(|y| inked(*x, y) > 0.1))) else { return vec![0.0; size * size] };
    let step = (bottom + 1 - top) as f32 / size as f32;
    // The part of each pixel of the cat that lies between two lines.
    let parts = |from: f32, most: usize| (from as usize..most).take_while(move |i| (*i as f32) < from + step).map(move |i| (i, (i as f32 + 1.0).min(from + step) - (i as f32).max(from)));
    (0..size * size)
        .map(|i| {
            let (x, y) = (left as f32 + (i % size) as f32 * step, *top as f32 + (i / size) as f32 * step);
            parts(y, tall).flat_map(|(v, high)| parts(x, wide).map(move |(u, broad)| (u, v, high * broad))).map(|(u, v, part)| inked(u, v) * part).sum::<f32>() / (step * step)
        })
        .collect()
}

/// How much of each pixel these signs cover, written in the middle of the yellow spot of a picture of this size.
fn written(signs: &str, size: usize) -> Vec<f32> {
    let mut covered = vec![0.0; size * size];
    let side = size as i32;
    let tall = (size as f32 * if signs.len() > 1 { 0.46 } else { 0.6 }).round() as i32;
    let text: Vec<u16> = signs.encode_utf16().collect();
    let mut drawn = Vec::new();
    unsafe {
        let mut info: BITMAPINFO = std::mem::zeroed();
        info.bmiHeader = BITMAPINFOHEADER { biSize: size_of::<BITMAPINFOHEADER>() as u32, biWidth: side, biHeight: -side, biPlanes: 1, biBitCount: 32, ..std::mem::zeroed() };
        let mut bits = std::ptr::null_mut();
        let paper = CreateCompatibleDC(std::ptr::null_mut());
        let sheet = CreateDIBSection(paper, &info, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0);
        if !sheet.is_null() {
            let font = CreateFontW(-tall, 0, 0, 0, FW_BOLD as i32, 0, 0, 0, 0, 0, 0, ANTIALIASED_QUALITY as u32, 0, w!("Segoe UI") as PCWSTR);
            let before = (SelectObject(paper, sheet), SelectObject(paper, font));
            SetBkMode(paper, TRANSPARENT as i32);
            SetTextColor(paper, 0x00ff_ffff);
            let mut room = RECT { left: 0, top: 0, right: side, bottom: side };
            DrawTextW(paper, text.as_ptr(), text.len() as i32, &mut room, DT_CENTER | DT_VCENTER | DT_SINGLELINE | DT_NOCLIP);
            GdiFlush();
            drawn.extend(std::slice::from_raw_parts(bits.cast::<[u8; 4]>(), size * size).iter().map(|pixel| f32::from(pixel[1]) / 255.0));
            SelectObject(paper, before.0);
            SelectObject(paper, before.1);
            DeleteObject(font);
            DeleteObject(sheet);
        }
        DeleteDC(paper);
    }
    // A font leaves more room under a number than over it, so what was drawn is what is put in the middle.
    let inked: Vec<(usize, usize)> = drawn.iter().enumerate().filter(|(_, much)| **much > 0.1).map(|(i, _)| (i % size, i / size)).collect();
    let middle = |of: fn(&(usize, usize)) -> usize| Some((inked.iter().map(of).min()? + inked.iter().map(of).max()? + 1) as f32 / 2.0);
    let (Some(x), Some(y)) = (middle(|at| at.0), middle(|at| at.1)) else { return covered };
    let spot = size as f32 * 0.32;
    let (right, down) = ((size as f32 - spot - x).round() as isize, (spot - y).round() as isize);
    for (i, much) in drawn.into_iter().enumerate() {
        let (x, y) = ((i % size) as isize + right, (i / size) as isize + down);
        if (0..size as isize).contains(&x) && (0..size as isize).contains(&y) {
            covered[y as usize * size + x as usize] = much;
        }
    }
    covered
}

/// A picture as the clipboard has had them since before there were PNGs: without the head of a file, the lowest row first,
/// and blue before red.
fn bitmap(picture: &Image) -> Vec<u8> {
    let head = BITMAPINFOHEADER { biSize: 40, biWidth: picture.width() as i32, biHeight: picture.height() as i32, biPlanes: 1, biBitCount: 32, ..unsafe { std::mem::zeroed() } };
    let head = unsafe { std::slice::from_raw_parts((&raw const head).cast::<u8>(), 40) };
    let rows = picture.rgba().chunks_exact(picture.width() as usize * 4).rev();
    head.iter().copied().chain(rows.flat_map(|row| row.chunks_exact(4).flat_map(|pixel| [pixel[2], pixel[1], pixel[0], pixel[3]]))).collect()
}

/// Puts a PNG on the clipboard, as it is and as a bitmap: not everybody takes both. Returns whether it is there.
pub fn copy(strip: *mut std::ffi::c_void, photo: &[u8]) -> bool {
    const BITMAP: u32 = 8; // CF_DIB
    let Ok(picture) = Image::from_bytes(photo) else { return false };
    let bitmap = bitmap(&picture);
    // Somebody else may just be reading what is on it.
    if !(0..10).any(|nth| {
        std::thread::sleep(std::time::Duration::from_millis(if nth > 0 { 30 } else { 0 }));
        unsafe { OpenClipboard(strip) != 0 }
    }) {
        return false;
    }
    let put = |kind: u32, bytes: &[u8]| unsafe {
        let room = GlobalAlloc(GMEM_MOVEABLE, bytes.len());
        let at = if room.is_null() { room } else { GlobalLock(room) };
        if at.is_null() {
            return false;
        }
        std::ptr::copy_nonoverlapping(bytes.as_ptr(), at.cast(), bytes.len());
        GlobalUnlock(room);
        let taken = !SetClipboardData(kind, room).is_null(); // from here on it belongs to the system
        if !taken {
            GlobalFree(room);
        }
        taken
    };
    unsafe {
        EmptyClipboard();
        let done = [put(RegisterClipboardFormatW(w!("PNG")), photo), put(BITMAP, &bitmap)];
        CloseClipboard();
        done.contains(&true)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_bitmap_begins_with_the_lowest_row_and_with_blue() {
        let bitmap = bitmap(&Image::new(&[1, 2, 3, 255, 4, 5, 6, 255], 1, 2));
        assert_eq!((bitmap.len(), bitmap[0], bitmap[4], bitmap[8], bitmap[14]), (48, 40, 1, 2, 32));
        assert_eq!(bitmap[40..], [6, 5, 4, 255, 3, 2, 1, 255]);
    }

    /// Over ssh there are none.
    #[test]
    fn every_screen_has_a_name_that_stays() {
        let screens = screens();
        println!("{} screens", screens.len());
        for (i, (today, always, _)) in screens.iter().enumerate() {
            assert!(today.starts_with(r"\\.\") && always.starts_with(r"\\?\"), "{today} {always}");
            assert!(screens[..i].iter().all(|other| other.1 != *always), "{always} is there twice");
        }
        let mut full = Full::new();
        let first = full.look([0.0, 0.0]);
        println!("a window fills the first: {first}");
        assert!(!first || !full.over.is_null(), "something has to fill it");
        assert!([0.0, 2.0].contains(&lift([-5_000.0, 5_000.0])), "a spot on none of them is on the nearest one");
    }

    /// How much of the picture is of about this colour.
    fn share(picture: &Image, colour: [u8; 3]) -> f32 {
        let like = picture.rgba().chunks(4).filter(|pixel| pixel[3] > 200 && pixel.iter().zip(colour).all(|(is, wanted)| is.abs_diff(wanted) < 30)).count();
        like as f32 / (picture.width() * picture.height()) as f32
    }

    #[test]
    fn the_cat_in_the_taskbar_says_how_many_wait() {
        const YELLOW: [u8; 3] = [251, 199, 55];
        const BROWN: [u8; 3] = [41, 26, 10];
        for size in [16, 20, 24, 28, 32, 48] {
            for (light, ink) in [(false, [255; 3]), (true, [28; 3])] {
                let alone = picture(0, light, size);
                assert_eq!((alone.width(), alone.height(), alone.rgba().len()), (size as u32, size as u32, size * size * 4));
                assert!(share(&alone, ink) > 0.3, "{size}: the cat is there");
                assert_eq!(share(&alone, YELLOW), 0.0, "{size}: nobody waits");
                for waiting in 1..=10 {
                    let some = picture(waiting, light, size);
                    assert!(share(&some, YELLOW) > 0.1 && share(&some, BROWN) > 0.01, "{size}: {waiting}");
                    assert!(share(&some, ink) > 0.15, "{size}: the cat is still there");
                    assert_ne!(some.rgba(), picture(waiting % 10 + 1, light, size).rgba(), "{size}: {waiting} is another number");
                }
            }
        }
    }

    #[test]
    fn what_fills_the_screen_for_a_moment_does_not_count() {
        let (film, game, desk) = (1 as HWND, 2 as HWND, 3 as HWND);
        let mut screen = Full::new();
        assert!(!screen.saw(desk, false, false));
        assert!(!screen.saw(film, true, false), "it may be the picture that is taken of the screen");
        assert!(!screen.saw(desk, false, false) && !screen.saw(film, true, false), "and it is counted anew");
        assert!(screen.saw(film, true, false), "it is still there");
        assert!(screen.saw(desk, false, true), "the user went to another screen, and the film goes on");
        assert!(screen.saw(film, true, false));
        assert!(!screen.saw(game, true, false) && screen.saw(game, true, false), "another one");
        assert!(!screen.saw(desk, false, false), "the user is back in a window on this screen");
    }

    #[test]
    fn the_strip_is_no_window_among_the_others_however_its_styles_are_written() {
        use windows_sys::Win32::UI::Input::KeyboardAndMouse::GetActiveWindow;
        use windows_sys::Win32::UI::WindowsAndMessaging::{CreateWindowExW, DestroyWindow, SW_HIDE, SW_SHOW, WS_EX_LAYERED, WS_POPUP};
        let none = std::ptr::null_mut;
        unsafe {
            let strip = CreateWindowExW(WS_EX_APPWINDOW | WS_EX_NOACTIVATE, w!("STATIC"), w!(""), WS_POPUP, 0, 0, 0, 0, none(), none(), none(), std::ptr::null());
            assert!(!strip.is_null());
            let is = |which| GetWindowLongW(strip, which) as u32;
            settle(strip);
            for through in [0, WS_EX_TRANSPARENT | WS_EX_LAYERED, 0] {
                SetWindowLongW(strip, GWL_EXSTYLE, (WS_EX_APPWINDOW | WS_EX_NOACTIVATE | through) as i32); // as Tauri does
                let still = if through == 0 { 0 } else { WS_EX_NOACTIVATE }; // a click on a cat may take the keyboard
                assert_eq!(is(GWL_EXSTYLE) & (WS_EX_APPWINDOW | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT | WS_EX_LAYERED), WS_EX_TOOLWINDOW | still | through);
            }
            for _ in 0..2 {
                ShowWindow(strip, SW_SHOWNA); // `appear`
                SetWindowLongW(strip, GWL_STYLE, WS_POPUP as i32); // and then what Tauri does to show a window
                ShowWindow(strip, SW_SHOW);
                assert!(is(GWL_STYLE) & WS_VISIBLE != 0 && GetActiveWindow().is_null(), "it can be seen, and the keyboard is where it was");
                ShowWindow(strip, SW_HIDE);
                SetWindowLongW(strip, GWL_STYLE, WS_POPUP as i32);
                assert_eq!(is(GWL_STYLE) & WS_VISIBLE, 0, "it can be hidden");
            }
            DestroyWindow(strip);
        }
    }

    /// To look at them: PURRLORD_PICTURES=<folder> cargo test -p purrlord -- --ignored
    #[test]
    #[ignore]
    fn the_pictures() {
        let dir = std::path::PathBuf::from(std::env::var("PURRLORD_PICTURES").unwrap());
        for size in [16, 20, 24, 28, 32, 48] {
            for (light, waiting) in [false, true].into_iter().flat_map(|light| [0, 1, 3, 8, 10].map(|waiting| (light, waiting))) {
                std::fs::write(dir.join(format!("{size}-{}-{waiting}.rgba", if light { "light" } else { "dark" })), picture(waiting, light, size).rgba()).unwrap();
            }
        }
    }
}
