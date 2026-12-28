use std::io::Cursor;
use std::net::IpAddr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use tiny_http::{Header, Method, Request, Response, Server};

use crate::converters::address::word_of;
use crate::types::history_guild::Seen;

const PATIENCE: Duration = Duration::from_millis(250);
const HOST: &str = "Host";
const LOCAL: &str = "localhost";
const FRAME: [&str; 2] = ["/", "/index.html"];
const ENTRIES: &str = "/entries";
const REFRESH: (&str, &str) = ("Refresh", "2");
const HEADERS: [(&str, &str); 4] = [
    (
        "Content-Security-Policy",
        "default-src 'none'; style-src 'unsafe-inline'; frame-src 'self'; form-action 'self'; frame-ancestors 'self'; base-uri 'none'",
    ),
    ("Cache-Control", "no-store"),
    ("X-Content-Type-Options", "nosniff"),
    ("Referrer-Policy", "no-referrer"),
];

type Answer = Response<Cursor<Vec<u8>>>;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Part {
    Frame,
    Entries,
}

fn with(answer: Answer, (name, value): (&str, &str)) -> Answer {
    match Header::from_bytes(name, value) {
        Ok(header) => answer.with_header(header),
        Err(()) => answer,
    }
}

fn is_own(request: &Request, bound: &str) -> bool {
    let mut headers = request.headers().iter();
    let Some(header) = headers.find(|header| header.field.equiv(HOST)) else {
        return false;
    };
    let named = header.value.as_str();
    let is_port = |port: &str| port.bytes().all(|digit| digit.is_ascii_digit());
    let host = match named.rsplit_once(':') {
        Some((host, port)) if is_port(port) => host,
        _ => named,
    };
    let bare = host.trim_start_matches('[').trim_end_matches(']');
    host.eq_ignore_ascii_case(LOCAL)
        || host.eq_ignore_ascii_case(bound)
        || bare.parse::<IpAddr>().is_ok()
}

fn told(status: u16, text: &str) -> Answer {
    let answer = Response::from_string(text).with_status_code(status);
    with(answer, ("Content-Type", "text/plain; charset=utf-8"))
}

fn answered(
    request: &Request,
    bound: &str,
    page: &impl Fn(Part, &Seen) -> Result<String, String>,
) -> Answer {
    if !is_own(request, bound) {
        return told(403, "the request names another host");
    }
    if *request.method() != Method::Get {
        return told(405, "the page takes GET alone");
    }
    let address = request.url();
    let path = address.split_once('?').map_or(address, |(path, _)| path);
    let part = match path {
        ENTRIES => Part::Entries,
        path if FRAME.contains(&path) => Part::Frame,
        _ => return told(404, "no such page"),
    };
    let seen = Seen {
        guild: word_of(address, "guild"),
        search: word_of(address, "q").unwrap_or_default(),
        open: word_of(address, "open").and_then(|at| at.parse().ok()),
    };
    let answer = match page(part, &seen) {
        Ok(text) => with(
            Response::from_string(text),
            ("Content-Type", "text/html; charset=utf-8"),
        ),
        Err(reason) => told(500, &reason),
    };
    if part == Part::Entries {
        with(answer, REFRESH)
    } else {
        answer
    }
}

pub(crate) fn serve(
    server: &Server,
    bound: &str,
    stop: &AtomicBool,
    page: impl Fn(Part, &Seen) -> Result<String, String>,
) -> Result<(), String> {
    while !stop.load(Ordering::Relaxed) {
        let request = server.recv_timeout(PATIENCE);
        let Some(request) = request.map_err(|error| error.to_string())? else {
            continue;
        };
        let answer = answered(&request, bound, &page);
        let answer = HEADERS.into_iter().fold(answer, with);
        let _ = request.respond(answer);
    }
    Ok(())
}
