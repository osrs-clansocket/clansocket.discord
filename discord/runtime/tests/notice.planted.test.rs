use std::fs;
use std::path::Path;

use bootstrap::Scratch;
use serde_json::json;

use crate::adapters::request::Client;
use crate::readers::notice::read;
use crate::tests::request_planted::{Failure, TOKEN, planted};
use crate::types::notice::{Brand, Notices};
use crate::writers::notice::posted;

const SHIPPED: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/core/declarations");

#[test]
fn a_notice_goes_to_its_channel_and_its_failure_is_told() -> Result<(), Failure> {
    let denied = r#"{"code":50013,"message":"Missing Permissions"}"#;
    let (address, heard) = planted(vec![(200, "{}", &[]), (403, denied, &[])])?;
    let mut client = Client::at(&address, TOKEN);
    let notices = Notices {
        channel: Some("7".to_string()),
        brand: Brand::default(),
    };
    let embed = json!({"title": "x"});
    assert_eq!(
        posted(&mut client, &notices, &embed),
        json!({"posted": true})
    );
    let refused = posted(&mut client, &notices, &embed);
    assert_eq!(refused["posted"], json!(false));
    assert!(
        refused["reason"]
            .to_string()
            .contains("Missing Permissions")
    );
    let unset = posted(&mut client, &Notices::default(), &embed);
    assert_eq!(unset["posted"], json!(false));
    let heard = heard.join().map_err(|_| "the planted service ended")?;
    assert_eq!(heard.len(), 2);
    assert!(heard[0].starts_with("POST /channels/7/messages"));
    assert!(
        heard[0].contains(r#""allowed_mentions":{"parse":[]}"#),
        "{}",
        heard[0]
    );
    Ok(())
}

#[test]
fn a_brand_is_found_beside_the_program_or_at_its_path() -> Result<(), Failure> {
    let shipped = read(Path::new(SHIPPED), None)?;
    assert_eq!(shipped.name.as_deref(), Some("ClanSocket"));
    assert_eq!(shipped.colors.len(), 5);
    let scratch = Scratch::made("discord-brand")?;
    assert_eq!(read(scratch.root(), None)?, Brand::default());
    let path = scratch.root().join("own.json");
    fs::write(&path, r#"{"colors":{"info":3}}"#)?;
    let own = read(scratch.root(), Some(&path.to_string_lossy()))?;
    assert_eq!(own.colors.get("info"), Some(&3));
    for wrong in [r#"{"colors":{"info":"red"}}"#, r#"{"brnad":{"name":"x"}}"#] {
        fs::write(&path, wrong)?;
        let read = read(scratch.root(), Some(&path.to_string_lossy()));
        assert!(read.is_err(), "{wrong}");
    }
    Ok(())
}
