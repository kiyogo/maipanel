use axum::{
    extract::{
        ws::{Message, WebSocket, WebSocketUpgrade},
        Path,
    },
    response::Response,
};
use futures_util::{SinkExt, StreamExt};
use std::path::PathBuf;
use std::time::Duration;
use tokio::process::Command;

pub async fn terminal_ws_handler(
    ws: WebSocketUpgrade,
    Path(server_id): Path<String>,
) -> Response {
    ws.on_upgrade(move |socket| handle_terminal_socket(socket, server_id))
}

fn format_prompt(server_id: &str, cwd: &std::path::Path) -> String {
    let dir_display = cwd.to_string_lossy();
    format!("root@{}:{}$ ", server_id.to_lowercase(), dir_display)
}

async fn handle_terminal_socket(socket: WebSocket, server_id: String) {
    let (mut sender, mut receiver) = socket.split();
    let mut cwd = std::env::current_dir().unwrap_or_else(|_| PathBuf::from("/tmp"));

    let welcome = format!(
        "\r\n\x1b[32m=== Connected to Terminal: {} (Kpanel Rust Backend) ===\x1b[0m\r\n{}",
        server_id,
        format_prompt(&server_id, &cwd)
    );

    if sender.send(Message::Text(welcome)).await.is_err() {
        return;
    }

    while let Some(Ok(msg)) = receiver.next().await {
        match msg {
            Message::Text(text) => {
                let trimmed = text.trim();
                let prompt = format_prompt(&server_id, &cwd);

                let reply = if trimmed.is_empty() {
                    format!("\r\n{}", prompt)
                } else if trimmed == "clear" {
                    format!("\x1b[2J\x1b[H{}", prompt)
                } else if trimmed == "exit" || trimmed == "logout" {
                    let _ = sender
                        .send(Message::Text("\r\nSession closed.\r\n".to_string()))
                        .await;
                    let _ = sender.send(Message::Close(None)).await;
                    break;
                } else if trimmed == "help" {
                    format!(
                        "\r\nKpanel Live Shell — executes real shell commands on host.\r\nBuilt-ins: help, cd <dir>, clear, exit\r\nExamples: pwd, ls -la, uname -a, uptime, df -h, free -m, whoami, echo hello\r\n{}",
                        prompt
                    )
                } else if trimmed == "cd" || trimmed.starts_with("cd ") {
                    let target = trimmed.strip_prefix("cd").unwrap_or("").trim();
                    let next_dir = if target.is_empty() || target == "~" {
                        std::env::var("HOME")
                            .map(PathBuf::from)
                            .unwrap_or_else(|_| PathBuf::from("/tmp"))
                    } else {
                        let p = PathBuf::from(target);
                        if p.is_absolute() {
                            p
                        } else {
                            cwd.join(p)
                        }
                    };
                    match std::fs::canonicalize(&next_dir) {
                        Ok(canon) if canon.is_dir() => {
                            cwd = canon;
                            format!("\r\n{}", format_prompt(&server_id, &cwd))
                        }
                        _ => format!(
                            "\r\nbash: cd: {}: No such file or directory\r\n{}",
                            target, prompt
                        ),
                    }
                } else {
                    let cmd_future = Command::new("sh")
                        .arg("-c")
                        .arg(trimmed)
                        .current_dir(&cwd)
                        .output();

                    match tokio::time::timeout(Duration::from_secs(10), cmd_future).await {
                        Ok(Ok(output)) => {
                            let stdout = String::from_utf8_lossy(&output.stdout);
                            let stderr = String::from_utf8_lossy(&output.stderr);
                            let mut combined = String::new();
                            if !stdout.is_empty() {
                                combined.push_str(&stdout);
                            }
                            if !stderr.is_empty() {
                                if !combined.is_empty() && !combined.ends_with('\n') {
                                    combined.push('\n');
                                }
                                combined.push_str(&stderr);
                            }
                            let formatted = combined.trim_end_matches('\n').replace('\n', "\r\n");
                            if formatted.is_empty() {
                                format!("\r\n{}", prompt)
                            } else {
                                format!("\r\n{}\r\n{}", formatted, prompt)
                            }
                        }
                        Ok(Err(e)) => {
                            format!("\r\nFailed to execute command: {}\r\n{}", e, prompt)
                        }
                        Err(_) => {
                            format!("\r\nCommand timed out after 10s.\r\n{}", prompt)
                        }
                    }
                };

                if sender.send(Message::Text(reply)).await.is_err() {
                    break;
                }
            }
            Message::Ping(payload) => {
                if sender.send(Message::Pong(payload)).await.is_err() {
                    break;
                }
            }
            Message::Close(_) => {
                let _ = sender.send(Message::Close(None)).await;
                break;
            }
            _ => {}
        }
    }
}
