use serde_json::json;

use crate::converters::image::{encoded, is_encoded, told};

const PNG: &[u8] = b"\x89PNG\r\n\x1A\n";

#[test]
fn a_picture_is_known_by_its_first_bytes() {
    let png = |more: &[u8]| encoded(&[PNG, more].concat());
    let cases = [
        (png(b""), Some("data:image/png;base64,iVBORw0KGgo=")),
        (png(b"\0"), Some("data:image/png;base64,iVBORw0KGgoA")),
        (png(b"\0\0"), Some("data:image/png;base64,iVBORw0KGgoAAA==")),
        (encoded(b"GIF89a"), Some("data:image/gif;base64,R0lGODlh")),
        (
            encoded(b"\xFF\xD8\xFF"),
            Some("data:image/jpeg;base64,/9j/"),
        ),
        (encoded(b"RIFF....WEBP"), None),
        (encoded(b""), None),
    ];
    for (made, expected) in cases {
        assert_eq!(made.as_deref(), expected);
        assert!(made.is_none_or(|word| is_encoded(&word)));
    }
    assert!(!is_encoded("data:image/bmp;base64,AAAA"));
    assert!(!is_encoded("data:image/png;base64,"));
}

#[test]
fn a_plan_names_a_picture_by_its_size() {
    let word = encoded(&[PNG, b"\0\0"].concat()).unwrap_or_default();
    let shown = told(&json!([{"icon": word, "name": "data:text", "place": 2}]));
    assert_eq!(
        shown,
        json!([{"icon": "a png picture of 10 bytes", "name": "data:text", "place": 2}])
    );
}
