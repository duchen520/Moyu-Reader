#[cfg(feature = "desktop")]
fn main() {
    println!("cargo:rerun-if-changed=windows/app.manifest");
    let windows = tauri_build::WindowsAttributes::new();
    let windows = if tauri_build::is_dev() {
        windows
    } else {
        windows.app_manifest(include_str!("windows/app.manifest"))
    };
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows).app_manifest(
        tauri_build::AppManifest::new().commands(&[
            "source_fetch",
            "startup_setting",
            "backup_create",
            "backup_list",
            "backup_load",
            "update_download",
            "update_cancel",
            "update_install",
            "official_cover",
            "kokoro_status",
            "kokoro_import",
            "kokoro_uninstall",
            "kokoro_pick_directory",
            "kokoro_begin",
            "kokoro_stop",
            "kokoro_synthesize",
            "official_account",
            "official_start_login",
            "official_poll_login",
            "official_cancel_login",
            "official_logout",
            "official_bookshelf",
            "official_book",
            "official_chapter",
            "official_read_progress",
            "official_read_history",
            "official_sync_progress",
            "official_comments",
            "official_search",
            "official_ranking_categories",
            "official_rankings",
            "official_comment_details",
            "official_audio_catalog",
            "official_audio_episodes",
            "official_audio_play",
            "official_tts_play",
            "official_audio_alignment",
            "official_paragraph_counts",
            "official_paragraph_comments",
            "official_paragraph_replies",
        ]),
    ))
    .expect("failed to build app permissions");
}
#[cfg(not(feature = "desktop"))]
fn main() {}
