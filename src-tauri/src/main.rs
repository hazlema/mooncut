#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod server;

use server::Server;
use std::{
    fs,
    path::{Path, PathBuf},
    sync::Mutex,
};
use tauri::{
    webview::{Color, DownloadEvent, NewWindowResponse},
    Manager, RunEvent, WebviewUrl, WebviewWindowBuilder,
};

fn download_path(folder: &Path, suggested: &Path) -> Option<PathBuf> {
    let file = suggested.file_name()?;
    let extension = suggested.extension()?.to_str()?;
    if !matches!(
        extension,
        "webm" | "mooncut" | "png" | "json" | "svg" | "glsl"
    ) {
        return None;
    }
    fs::create_dir_all(folder).ok()?;
    let mut dest = folder.join(file);
    let stem = suggested.file_stem()?.to_string_lossy();
    let mut n = 1;
    loop {
        match dest.symlink_metadata() {
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Some(dest),
            Err(_) => return None,
            Ok(_) => {
                dest = folder.join(format!("{stem} ({n}).{extension}"));
                n += 1;
            }
        }
    }
}

fn setup(app: &mut tauri::App) -> Result<(), Box<dyn std::error::Error>> {
    let (server, launch) = match Server::start(&app.path().app_local_data_dir()?) {
        Ok(pair) => pair,
        Err(reason) => {
            WebviewWindowBuilder::new(app, "startup", WebviewUrl::App("index.html".into()))
                .title("MoonCut")
                .initialization_script(format!("window.startupError='{reason}'"))
                .inner_size(470., 285.)
                .center()
                .build()?;
            return Ok(());
        }
    };
    let downloads = app
        .path()
        .download_dir()
        .or_else(|_| app.path().home_dir().map(|home| home.join("Downloads")))?;
    let origin = launch.origin();
    app.manage(Mutex::new(Some(server)));
    WebviewWindowBuilder::new(app, "main", WebviewUrl::External(launch.clone()))
        .title("MoonCut")
        .initialization_script("window.mooncutDesktop = true")
        .inner_size(1440., 900.)
        .min_inner_size(760., 520.)
        .prevent_overflow()
        .center()
        .background_color(Color(20, 20, 23, 255))
        .disable_drag_drop_handler()
        // WebKit asks for a navigation decision before handing local Blob
        // downloads to the OS. The editor never needs an external page.
        .on_navigation(move |target| {
            target == &launch || (target.scheme() == "blob" && target.origin() == launch.origin())
        })
        .on_new_window(|_, _| NewWindowResponse::Deny)
        .on_document_title_changed(|window, title| {
            let _ = window.set_title(&title);
        })
        .on_download(move |view, event| {
            match event {
                DownloadEvent::Requested { url, destination } => {
                    if url.scheme() != "blob" || url.origin() != origin {
                        return false;
                    }
                    let Some(path) = download_path(&downloads, destination) else {
                        let _ = view.eval("toast('Could not save this file to Downloads.')");
                        return false;
                    };
                    *destination = path;
                }
                DownloadEvent::Finished { success, .. } => {
                    let _ = view.eval(if success {
                        "toast('Saved to Downloads.')"
                    } else {
                        "toast('The download failed. Check your Downloads folder.')"
                    });
                }
                _ => {}
            }
            true
        })
        .build()?;
    Ok(())
}

fn main() {
    // A portable zip has no installer to provision WebView2. Without it
    // even the normal HTML startup error page cannot be displayed.
    #[cfg(windows)]
    if tauri::webview_version().is_err() {
        use windows_sys::{
            w,
            Win32::UI::WindowsAndMessaging::{MessageBoxW, MB_ICONERROR, MB_OK},
        };
        // SAFETY: Both strings are static UTF-16 literals. No owner window exists yet.
        unsafe {
            MessageBoxW(
                std::ptr::null_mut(),
                w!("MoonCut needs the Microsoft Edge WebView2 Runtime.\n\nInstall or repair the Evergreen Runtime at\nhttps://developer.microsoft.com/microsoft-edge/webview2/\nthen reopen MoonCut."),
                w!("MoonCut"),
                MB_ICONERROR | MB_OK,
            );
        }
        std::process::exit(1);
    }
    let app = tauri::Builder::default()
        .setup(setup)
        .build(tauri::generate_context!())
        .expect("Unable to start MoonCut");
    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            if let Some(state) = handle.try_state::<Mutex<Option<Server>>>() {
                state.lock().unwrap().take();
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn downloads_use_a_local_name_and_keep_existing_files() {
        let folder = std::env::temp_dir().join(format!("mooncut-download-{}", std::process::id()));
        fs::create_dir(&folder).unwrap();
        let name = Path::new("../other/take.webm");
        assert_eq!(download_path(&folder, name), Some(folder.join("take.webm")));
        fs::write(folder.join("take.webm"), b"original").unwrap();
        assert_eq!(
            download_path(&folder, name),
            Some(folder.join("take (1).webm"))
        );
        assert_eq!(download_path(&folder, Path::new("launch.desktop")), None);
        assert_eq!(
            download_path(&folder, Path::new("sample.voice.json")),
            Some(folder.join("sample.voice.json"))
        );
        fs::remove_file(folder.join("take.webm")).unwrap();
        fs::remove_dir(folder).unwrap();
    }
}
