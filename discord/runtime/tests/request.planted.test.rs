use std::error::Error;
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde_json::json;
use tiny_http::{Header, Response, Server};

use crate::adapters::request::Client;
use crate::types::request::{Method, Reply, Request};

pub(crate) type Failure = Box<dyn Error + Send + Sync>;
pub(crate) type Answer = (u16, &'static str, &'static [&'static str]);

pub(crate) const TOKEN: &str = "planted";
const UNASKED: Duration = Duration::from_secs(5);

pub(crate) fn planted(answers: Vec<Answer>) -> Result<(String, JoinHandle<Vec<String>>), Failure> {
    let server = Server::http("127.0.0.1:0")?;
    let address = server.server_addr().to_ip().ok_or("no address")?;
    let heard = thread::spawn(move || {
        let mut heard = Vec::new();
        for (status, body, headers) in answers {
            let Ok(Some(mut request)) = server.recv_timeout(UNASKED) else {
                break;
            };
            let mut text = String::new();
            let _ = request.as_reader().read_to_string(&mut text);
            let named = |name: &'static str| {
                let mut headers = request.headers().iter();
                let found = headers.find(|header| header.field.equiv(name));
                found.map(|header| header.value.to_string())
            };
            let words = [
                Some(request.method().to_string()),
                Some(request.url().to_string()),
                named("authorization"),
                named("x-audit-log-reason"),
                Some(text),
            ];
            let words: Vec<String> = words.into_iter().flatten().collect();
            heard.push(words.join(" "));
            let mut response = Response::from_string(body).with_status_code(status);
            for header in headers {
                if let Ok(header) = header.parse::<Header>() {
                    response.add_header(header);
                }
            }
            let _ = request.respond(response);
        }
        heard
    });
    Ok((format!("http://{address}"), heard))
}

fn asked(method: Method, body: Option<serde_json::Value>) -> Request {
    Request {
        method,
        path: "/channels/1".to_string(),
        body,
    }
}

#[test]
fn a_call_carries_its_token_reason_and_body_and_waits_out_a_limit() -> Result<(), Failure> {
    let (address, heard) = planted(vec![
        (429, r#"{"retry_after":0.05}"#, &[]),
        (200, r#"{"id":"1"}"#, &[]),
        (204, "", &[]),
    ])?;
    let mut client = Client::at(&address, TOKEN);
    let edit = asked(Method::Patch, Some(json!({"name": "x"})));
    assert_eq!(
        client.send(&edit, Some("tidy")),
        Reply::Given(json!({"id": "1"}))
    );
    let delete = asked(Method::Delete, None);
    assert_eq!(client.send(&delete, None), Reply::Given(json!(null)));
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    let edit = r#"PATCH /channels/1 Bot planted tidy {"name":"x"}"#;
    assert_eq!(heard, [edit, edit, "DELETE /channels/1 Bot planted "]);
    Ok(())
}

#[test]
fn a_spent_limit_holds_the_next_call_back() -> Result<(), Failure> {
    let spent: &[&str] = &["X-RateLimit-Remaining: 0", "X-RateLimit-Reset-After: 0.2"];
    let (address, heard) = planted(vec![(200, "{}", spent), (200, "{}", &[])])?;
    let mut client = Client::at(&address, TOKEN);
    let read = asked(Method::Get, None);
    client.send(&read, None);
    let from = Instant::now();
    client.send(&read, None);
    assert!(from.elapsed() >= Duration::from_millis(150));
    assert!(heard.join().is_ok_and(|heard| heard.len() == 2));
    Ok(())
}

#[test]
fn a_long_limit_is_handed_back() -> Result<(), Failure> {
    let (address, _heard) = planted(vec![(429, r#"{"retry_after":3600}"#, &[])])?;
    let reply = Client::at(&address, TOKEN).send(&asked(Method::Get, None), None);
    assert_eq!(reply, Reply::Limited(Duration::from_hours(1)));
    Ok(())
}

#[test]
fn an_unreached_service_is_told_from_an_unanswered_call() -> Result<(), Failure> {
    let server = std::net::TcpListener::bind("127.0.0.1:0")?;
    let address = format!("http://{}", server.local_addr()?);
    let closing = thread::spawn(move || server.accept().map(drop));
    let create = asked(Method::Post, Some(json!({"name": "x"})));
    let mut client = Client::at(&address, TOKEN);
    assert!(matches!(client.send(&create, None), Reply::Unsure(_)));
    closing.join().map_err(|_| "the planted service ended")??;
    assert!(matches!(client.send(&create, None), Reply::Refused(_)));
    Ok(())
}
