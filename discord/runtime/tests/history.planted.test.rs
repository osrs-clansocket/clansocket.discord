use std::fs;
use std::io::{Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::os::unix::fs::PermissionsExt;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::thread;

use bootstrap::Scratch;
use serde_json::json;
use tiny_http::Server;

use crate::endpoints::history::{Part, serve};
use crate::tests::mutation_answer::told;
use crate::tests::request_planted::Failure;
use crate::types::history_guild::Seen;

const OWN: &str = "100000000000000001";
const OTHER: &str = "100000000000000002";
const KEPT: &str = "100000000000000003";
const LINE: &str = r#"{"ts":"2026-10-12T23:55:00.000Z","verb":"role:edit","plan":{},"inverse":null}"#;

fn asked(address: SocketAddr, line: &str, host: &str) -> Result<String, Failure> {
    let mut stream = TcpStream::connect(address)?;
    write!(stream, "{line} HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n")?;
    let mut text = String::new();
    stream.read_to_string(&mut text)?;
    Ok(text)
}

fn page(part: Part, seen: &Seen) -> Result<String, String> {
    if seen.search == "broken" {
        return Err("the journal is unread".to_string());
    }
    Ok(format!("{part:?} {:?} {} {:?}", seen.guild, seen.search, seen.open))
}

#[test]
fn the_page_answers_its_own_host_alone_and_ends_on_its_stop() -> Result<(), Failure> {
    let server = Server::http("127.0.0.1:0")?;
    let address = server.server_addr().to_ip().ok_or("no address")?;
    let stop = Arc::new(AtomicBool::new(false));
    let end = Arc::clone(&stop);
    let serving = thread::spawn(move || serve(&server, "clan.test", &end, page));
    let cases = [
        ("GET /", "localhost:7400", "200", "Frame None  None"),
        ("GET /entries?guild=7&q=a+b&open=3", "127.0.0.1", "200", "Entries Some(\"7\") a b Some(3)"),
        ("GET /", "[::1]:7400", "200", "Frame"),
        ("GET /", "Clan.test:7400", "200", "Frame"),
        ("GET /", "attacker.test:7400", "403", "another host"),
        ("GET /", "127.0.0.1.attacker.test", "403", "another host"),
        ("POST /", "localhost", "405", "GET alone"),
        ("GET /api/data", "localhost", "404", "no such page"),
        ("GET /entries?q=broken", "localhost", "500", "the journal is unread"),
    ];
    for (line, host, status, body) in cases {
        let answer = asked(address, line, host)?;
        assert!(answer.starts_with(&format!("HTTP/1.1 {status} ")), "{line} {host}: {answer}");
        assert!(answer.contains(body), "{line} {host}: {answer}");
        assert!(answer.contains("Content-Security-Policy: default-src 'none'"), "{answer}");
        let is_renewed = answer.contains("Refresh: 2");
        assert_eq!(is_renewed, line.contains("/entries"), "{line}");
    }
    stop.store(true, Ordering::Relaxed);
    serving.join().map_err(|_| "the page ended")??;
    Ok(())
}

#[test]
fn a_saved_page_is_closed_and_holds_every_server_with_a_journal() -> Result<(), Failure> {
    let scratch = Scratch::made("discord-page-saved")?;
    let file = |name: String, text: &str| fs::write(scratch.root().join(name), text);
    file(format!("mutations.{OTHER}.jsonl"), &format!("{LINE}\n"))?;
    file(format!(".csd-refs.{KEPT}.json"), r#"{"roles":{"staff":"42"}}"#)?;
    file("mutations.example.jsonl".to_string(), "none")?;
    let path = scratch.root().join("page.html");
    let name = path.to_string_lossy().to_string();
    let words = ["inspector:snapshot", "--out", &name];
    let denied = r#"{"code":50001,"message":"Missing Access"}"#;
    let answers = vec![
        (200, r#"{"id":"1","name":"Clan"}"#, &[][..]),
        (403, denied, &[]),
        (403, denied, &[]),
    ];
    let (answer, heard) = told(&scratch, 1, &words, answers)?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(heard[0], format!("GET /guilds/{OWN}"));
    let guilds = json!([
        {"guildId": OWN, "guildName": "Clan", "shown": 0, "total": 0},
        {"guildId": OTHER, "guildName": null, "shown": 1, "total": 1},
        {"guildId": KEPT, "guildName": null, "shown": 0, "total": 0},
    ]);
    assert_eq!(answer["guilds"], guilds);
    assert_eq!(fs::metadata(&path)?.permissions().mode() & 0o777, 0o600);
    let page = fs::read_to_string(&path)?;
    assert!(page.contains("<strong>role:edit</strong>"));
    assert!(page.contains("<dt>staff</dt><dd>42</dd>"));
    let words = [&words[..], &["--skipLive", "--guilds", OTHER]].concat();
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    let answer = answer.map_err(|refusal| refusal.message)?;
    assert_eq!(answer["guilds"].as_array().map(Vec::len), Some(2));
    assert!(!scratch.root().join(OTHER).exists());
    let words = [&words[..3], &["--skipLive", "--guilds", "../x"]].concat();
    let (answer, _) = told(&scratch, 1, &words, Vec::new())?;
    assert!(answer.is_err_and(|refusal| refusal.message.contains("ids of digits")));
    Ok(())
}
