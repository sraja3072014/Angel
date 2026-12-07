#[tauri::command]
async fn send_n8n_whatsapp_webhook(
    webhook_url: String,
    recipient: String,
    message: String,
) -> Result<String, String> {
    let payload = serde_json::json!({
        "source": "ProjectAngel",
        "action": "send_whatsapp",
        "recipient": recipient.trim(),
        "message": message.trim(),
    });

    post_n8n_webhook(&webhook_url, payload).await?;
    Ok(format!(
        "WhatsApp message queued via n8n for {}",
        recipient.trim()
    ))
}

#[tauri::command]
async fn test_n8n_webhook(webhook_url: String) -> Result<String, String> {
    let payload = serde_json::json!({
        "source": "ProjectAngel",
        "action": "test_webhook",
    });

    post_n8n_webhook(&webhook_url, payload).await?;
    Ok("n8n Webhook connected successfully.".to_string())
}

#[tauri::command]
fn capture_screen_base64() -> Result<String, String> {
    Err("Screen capture is not available from the Android native backend.".to_string())
}

async fn post_n8n_webhook(
    webhook_url: &str,
    payload: serde_json::Value,
) -> Result<(), String> {
    let trimmed_url = webhook_url.trim();
    if !trimmed_url.starts_with("http://") && !trimmed_url.starts_with("https://") {
        return Err(
            "Invalid n8n Webhook URL. Please configure a valid http:// or https:// URL in Settings."
                .to_string(),
        );
    }

    let response = reqwest::Client::new()
        .post(trimmed_url)
        .json(&payload)
        .send()
        .await
        .map_err(|error| format!("n8n request failed: {error}"))?;

    if response.status().is_success() {
        Ok(())
    } else {
        Err(format!("n8n webhook returned HTTP {}", response.status()))
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            capture_screen_base64,
            send_n8n_whatsapp_webhook,
            test_n8n_webhook,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the Android application");
}
