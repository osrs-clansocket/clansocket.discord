use crate::converters::identity::{made_at, made_id, stamped};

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

#[test]
fn a_time_is_written_by_the_calendar() {
    let cases = [
        (0, "1970-01-01T00:00:00.000Z"),
        (DOCUMENTED_MS, "2016-04-30T11:18:25.796Z"),
        (1_609_459_199_000, "2020-12-31T23:59:59.000Z"),
        (1_709_251_199_999, "2024-02-29T23:59:59.999Z"),
        (1_709_251_200_000, "2024-03-01T00:00:00.000Z"),
        (4_107_542_400_000, "2100-03-01T00:00:00.000Z"),
    ];
    for (at_ms, expected) in cases {
        assert_eq!(stamped(at_ms), expected);
    }
}
