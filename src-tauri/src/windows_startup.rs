use std::{
    ffi::OsString,
    os::windows::{ffi::OsStringExt, process::CommandExt},
    path::PathBuf,
    process::Command,
};

use base64::{engine::general_purpose::STANDARD, Engine};

pub(crate) fn powershell() -> Result<Command, String> {
    #[link(name = "kernel32")]
    extern "system" {
        fn GetSystemDirectoryW(buffer: *mut u16, size: u32) -> u32;
    }
    let mut buffer = [0; 32768];
    let length = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if length == 0 || length >= buffer.len() {
        return Err("找不到 Windows 系统目录。".into());
    }

    let system = PathBuf::from(OsString::from_wide(&buffer[..length]));
    let windows_powershell = system.join("WindowsPowerShell").join("v1.0");
    let mut command = Command::new(windows_powershell.join("powershell.exe"));
    command
        .current_dir(&system)
        .env("PSModulePath", windows_powershell.join("Modules"))
        .args(["-NoLogo", "-NoProfile", "-NonInteractive"])
        .creation_flags(0x08000000); // CREATE_NO_WINDOW
    Ok(command)
}

pub(crate) fn configure(operation: &str) -> Result<&'static str, String> {
    if !matches!(operation, "status" | "enable" | "disable" | "remove-installation") {
        return Err("启动设置操作无效。".into());
    }
    let exe = std::env::current_exe().map_err(|e| format!("无法确定程序位置：{e}"))?;
    // The embedded command keeps the same behavior as the Settings toggle and
    // doesn't invoke a downloaded or user-editable PowerShell script.
    let script = include_str!("../windows/startup.ps1");
    let utf16: Vec<u8> = script.encode_utf16().flat_map(u16::to_le_bytes).collect();
    let output = powershell()?
        .args(["-EncodedCommand", &STANDARD.encode(utf16)])
        .env("MOYU_STARTUP_EXE", exe)
        .env("MOYU_STARTUP_OPERATION", operation)
        .output()
        .map_err(|e| format!("无法启动 Windows 任务计划配置：{e}"))?;

    if !output.status.success() {
        let diagnostic = String::from_utf8_lossy(&output.stderr);
        return Err(format!("开机启动配置失败。{}", diagnostic.lines().next().unwrap_or("")));
    }
    match String::from_utf8_lossy(&output.stdout).trim() {
        "enabled" => Ok("enabled"),
        "disabled" => Ok("disabled"),
        "unavailable" => Ok("unavailable"),
        "" if operation == "remove-installation" => Ok("disabled"),
        _ => Err("Windows 任务计划程序返回了无效状态。".into()),
    }
}

pub fn handle_installer_argument() {
    let args: Vec<_> = std::env::args_os().skip(1).collect();
    if args.len() == 2 && args[0] == "--installer-startup" {
        let result = match args[1].to_str() {
            Some("enable") => configure("enable"),
            Some("remove") => configure("remove-installation"),
            _ => Err("无效的安装器启动设置。".into()),
        };
        std::process::exit(if result.is_ok() { 0 } else { 1 });
    }
}

pub struct WindowsInstance(*mut std::ffi::c_void);

#[link(name = "kernel32")]
extern "system" {
    fn CreateMutexW(attributes: *const std::ffi::c_void, initial_owner: i32, name: *const u16) -> *mut std::ffi::c_void;
    fn GetLastError() -> u32;
    fn CloseHandle(handle: *mut std::ffi::c_void) -> i32;
}

impl Drop for WindowsInstance {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { CloseHandle(self.0) };
        }
    }
}

pub fn claim_windows_instance() -> Option<WindowsInstance> {
    #[link(name = "user32")]
    extern "system" {
        fn FindWindowW(class: *const u16, title: *const u16) -> *mut std::ffi::c_void;
        fn IsIconic(window: *mut std::ffi::c_void) -> i32;
        fn ShowWindow(window: *mut std::ffi::c_void, command: i32) -> i32;
        fn SetForegroundWindow(window: *mut std::ffi::c_void) -> i32;
    }
    let name: Vec<u16> = "Local\\dev.tomatoreader.desktop".encode_utf16().chain([0]).collect();
    let instance = WindowsInstance(unsafe { CreateMutexW(std::ptr::null(), 0, name.as_ptr()) });
    if unsafe { GetLastError() } != 183 { // ERROR_ALREADY_EXISTS
        return Some(instance);
    }
    let title: Vec<u16> = "墨屿".encode_utf16().chain([0]).collect();
    unsafe {
        let window = FindWindowW(std::ptr::null(), title.as_ptr());
        if !window.is_null() {
            if IsIconic(window) != 0 {
                ShowWindow(window, 9); // SW_RESTORE
            }
            SetForegroundWindow(window);
        }
    }
    None
}
