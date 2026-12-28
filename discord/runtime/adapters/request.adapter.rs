use std::io::ErrorKind;
use std::thread;
use std::time::{Duration, Instant};

use ureq::http::Request as Asked;
use ureq::http::header::{AUTHORIZATION, CONTENT_TYPE, HeaderMap};
use ureq::tls::{TlsConfig, TlsProvider};
use ureq::{Agent, Error, Timeout};

use crate::resolvers::request::{answered, rest};
use crate::types::request::{Method, Reply, Request};

const BASE: &str = "https://discord.com/api/v10";
const AGENT: &str = concat!(
    "DiscordBot (https://clansocket.com, ",
    env!("CARGO_PKG_VERSION"),
    ")"
);
const JSON: &str = "application/json";
const REASON: &str = "x-audit-log-reason";
const REMAINING: &str = "x-ratelimit-remaining";
const AFTER: &str = "x-ratelimit-reset-after";
const REQUEST: Duration = Duration::from_secs(30);
const LONGEST: Duration = Duration::from_mins(1);
const ATTEMPTS: usize = 5;
const ANSWER_BYTES: u64 = 16 * 1024 * 1024;

pub struct Client {
    agent: Agent,
    base: String,
    bearer: String,
    free: Option<Instant>,
}

fn verb(method: Method) -> &'static str {
    match method {
        Method::Get => "GET",
        Method::Post => "POST",
        Method::Put => "PUT",
        Method::Patch => "PATCH",
        Method::Delete => "DELETE",
    }
}

fn is_unsent(error: &Error) -> bool {
    match error {
        Error::HostNotFound
        | Error::ConnectionFailed
        | Error::BadUri(_)
        | Error::Http(_)
        | Error::Timeout(Timeout::Resolve | Timeout::Connect) => true,
        Error::Io(error) => error.kind() == ErrorKind::ConnectionRefused,
        _ => false,
    }
}

fn failed(error: &Error) -> Reply {
    if is_unsent(error) {
        Reply::Refused(format!("Discord was not reached: {error}"))
    } else {
        Reply::Unsure(format!("the call ended without an answer: {error}"))
    }
}

impl Client {
    #[must_use]
    pub fn new(token: &str) -> Self {
        Self::at(BASE, token)
    }

    pub(crate) fn at(base: &str, token: &str) -> Self {
        let agent = Agent::config_builder()
            .timeout_global(Some(REQUEST))
            .http_status_as_error(false)
            .max_redirects(0)
            .user_agent(AGENT)
            .tls_config(TlsConfig::builder().provider(TlsProvider::Rustls).build())
            .build()
            .new_agent();
        Self {
            agent,
            base: base.to_string(),
            bearer: format!("Bot {token}"),
            free: None,
        }
    }

    fn noted(&mut self, headers: &HeaderMap) {
        let word = |name| headers.get(name).and_then(|value| value.to_str().ok());
        let wait = rest(word(REMAINING), word(AFTER));
        self.free = wait.map(|wait| Instant::now() + wait.min(LONGEST));
    }

    fn once(&mut self, request: &Request, reason: Option<&str>) -> Reply {
        if let Some(free) = self.free.take() {
            thread::sleep(free.saturating_duration_since(Instant::now()));
        }
        let mut asked = Asked::builder()
            .method(verb(request.method))
            .uri(format!("{}{}", self.base, request.path))
            .header(AUTHORIZATION, &self.bearer);
        if let Some(reason) = reason {
            asked = asked.header(REASON, reason);
        }
        let answer = match &request.body {
            Some(body) => asked
                .header(CONTENT_TYPE, JSON)
                .body(body.to_string())
                .map_err(Error::Http)
                .and_then(|asked| self.agent.run(asked)),
            None => asked
                .body(())
                .map_err(Error::Http)
                .and_then(|asked| self.agent.run(asked)),
        };
        let mut answer = match answer {
            Ok(answer) => answer,
            Err(error) => return failed(&error),
        };
        self.noted(answer.headers());
        let status = answer.status().as_u16();
        let body = answer.body_mut().with_config().limit(ANSWER_BYTES);
        body.read_to_string().map_or_else(
            |error| Reply::Unsure(format!("the answer ended early: {error}")),
            |text| answered(status, &text),
        )
    }

    pub fn send(&mut self, request: &Request, reason: Option<&str>) -> Reply {
        let mut reply = self.once(request, reason);
        for _ in 1..ATTEMPTS {
            let Reply::Limited(wait) = reply else {
                break;
            };
            if wait > LONGEST {
                break;
            }
            thread::sleep(wait);
            reply = self.once(request, reason);
        }
        reply
    }
}
