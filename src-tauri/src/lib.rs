#[cfg(not(target_os = "android"))]
include!("desktop_backend.rs");

#[cfg(target_os = "android")]
mod android_backend;

#[cfg(target_os = "android")]
pub use android_backend::run;
