use std::collections::BTreeMap;
use std::error::Error;
use std::io::{self, BufRead, BufReader, ErrorKind, Read, Write};
use std::net::{TcpListener, TcpStream};
use std::thread::{self, JoinHandle};
use std::time::{Duration, Instant};

use serde_json::json;

use crate::adapters::request::Client;
use crate::types::request::{Method, Reply, Request};

pub(crate) type Failure = Box<dyn Error + Send + Sync>;
pub(crate) type Answer = (u16, &'static str, &'static [&'static str]);

pub(crate) const TOKEN: &str = "planted";
const UNASKED: Duration = Duration::from_secs(5);
const LOOK: Duration = Duration::from_millis(2);

fn called(server: &TcpListener) -> io::Result<TcpStream> {
    let until = Instant::now() + UNASKED;
    loop {
        match server.accept() {
            Err(error) if error.kind() == ErrorKind::WouldBlock && Instant::now() < until => {
                thread::sleep(LOOK);
            }
            found => return found.map(|(stream, _)| stream),
        }
    }
}

fn answered(stream: TcpStream, (status, body, headers): Answer) -> io::Result<String> {
    stream.set_nonblocking(false)?;
    stream.set_read_timeout(Some(UNASKED))?;
    let mut reader = BufReader::new(stream);
    let mut opening = String::new();
    reader.read_line(&mut opening)?;
    let mut told = BTreeMap::new();
    loop {
        let mut line = String::new();
        reader.read_line(&mut line)?;
        let Some((name, value)) = line.trim().split_once(':') else {
            break;
        };
        told.insert(name.to_ascii_lowercase(), value.trim().to_string());
    }
    let length = told
        .get("content-length")
        .and_then(|count| count.parse().ok());
    let mut bytes = vec![0; length.unwrap_or(0)];
    reader.read_exact(&mut bytes)?;
    let mut words: Vec<String> = opening.split(' ').take(2).map(str::to_string).collect();
    words.extend(
        ["authorization", "x-audit-log-reason"]
            .iter()
            .filter_map(|name| told.remove(*name)),
    );
    words.push(String::from_utf8(bytes).unwrap_or_default());
    let length = format!("Content-Length: {}", body.len());
    let mut lines = vec![format!("HTTP/1.1 {status} Planted"), length];
    lines.push("Connection: close".to_string());
    lines.extend(headers.iter().map(ToString::to_string));
    let answer = format!("{}\r\n\r\n{body}", lines.join("\r\n"));
    reader.into_inner().write_all(answer.as_bytes())?;
    Ok(words.join(" "))
}

pub(crate) fn planted(answers: Vec<Answer>) -> Result<(String, JoinHandle<Vec<String>>), Failure> {
    let server = TcpListener::bind("127.0.0.1:0")?;
    server.set_nonblocking(true)?;
    let address = server.local_addr()?;
    let heard = thread::spawn(move || {
        let calls = answers.into_iter().map_while(|answer| {
            let stream = called(&server).ok()?;
            answered(stream, answer).ok()
        });
        calls.collect()
    });
    Ok((format!("http://{address}"), heard))
}

fn asked(method: Method, body: Option<serde_json::Value>) -> Request {
    Request::bare(method, "/channels/1".to_string(), body)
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
    let server = TcpListener::bind("127.0.0.1:0")?;
    let address = format!("http://{}", server.local_addr()?);
    let closing = thread::spawn(move || server.accept().map(drop));
    let create = asked(Method::Post, Some(json!({"name": "x"})));
    let mut client = Client::at(&address, TOKEN);
    assert!(matches!(client.send(&create, None), Reply::Unsure(_)));
    closing.join().map_err(|_| "the planted service ended")??;
    assert!(matches!(client.send(&create, None), Reply::Refused(_)));
    Ok(())
}
