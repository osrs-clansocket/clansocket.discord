use crate::converters::identity::{made_at, made_id};

const DOCUMENTED: &str = "175928847299117063";
const DOCUMENTED_MS: u64 = 1_462_015_105_796;

#[test]
fn the_time_in_an_id_is_the_one_discord_documents() {
    assert_eq!(made_at(DOCUMENTED), Some(DOCUMENTED_MS));
    assert_eq!(made_at("x"), None);
    let first = made_id(DOCUMENTED_MS, 0);
    let second = made_id(DOCUMENTED_MS, 1);
    assert_ne!(first, second);
    assert_eq!(made_at(&first), Some(DOCUMENTED_MS));
    assert_eq!(made_at(&second), Some(DOCUMENTED_MS));
}
