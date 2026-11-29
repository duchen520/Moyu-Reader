#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    #[cfg(windows)]
    let _instance = {
        tomato_reader_lib::handle_installer_argument();
        let Some(instance) = tomato_reader_lib::claim_windows_instance() else { return };
        instance
    };
    tomato_reader_lib::run()
}
