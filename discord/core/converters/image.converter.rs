use serde_json::Value;

const SCHEME: &str = "data:image/";
const ENCODED: &str = ";base64,";
const TYPES: [(&str, &[u8]); 3] = [
    ("gif", b"GIF8"),
    ("jpeg", b"\xFF\xD8\xFF"),
    ("png", b"\x89PNG\r\n\x1A\n"),
];
const DIGITS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
const FILLER: char = '=';
const GROUP: usize = 3;
const BYTE_BITS: usize = 8;
const DIGIT_BITS: usize = 6;
const DIGIT: usize = 63;

fn split(word: &str) -> Option<(&str, &str)> {
    word.strip_prefix(SCHEME)?.split_once(ENCODED)
}

pub(crate) fn is_encoded(word: &str) -> bool {
    split(word).is_some_and(|(kind, content)| {
        TYPES.iter().any(|(name, _)| *name == kind) && !content.is_empty()
    })
}

fn digits(bytes: &[u8]) -> String {
    let mut made = String::new();
    for group in bytes.chunks(GROUP) {
        let bits = (0..GROUP).fold(0, |bits, at| {
            (bits << BYTE_BITS) | group.get(at).map_or(0, |byte| usize::from(*byte))
        });
        for at in 0..=GROUP {
            let place = (bits >> (DIGIT_BITS * (GROUP - at))) & DIGIT;
            made.push(if at <= group.len() {
                char::from(DIGITS[place])
            } else {
                FILLER
            });
        }
    }
    made
}

pub(crate) fn encoded(bytes: &[u8]) -> Option<String> {
    let mut types = TYPES.iter();
    let (kind, _) = types.find(|(_, mark)| bytes.starts_with(mark))?;
    Some(format!("{SCHEME}{kind}{ENCODED}{}", digits(bytes)))
}

fn brief(word: &str) -> Option<String> {
    let (kind, content) = split(word)?;
    let filled = content.chars().filter(|digit| *digit != FILLER).count();
    let bytes = filled * DIGIT_BITS / BYTE_BITS;
    Some(format!("a {kind} picture of {bytes} bytes"))
}

pub(crate) fn told(value: &Value) -> Value {
    match value {
        Value::String(word) => Value::String(brief(word).unwrap_or_else(|| word.clone())),
        Value::Array(rows) => rows.iter().map(told).collect(),
        Value::Object(rows) => {
            let rows = rows.iter();
            Value::Object(rows.map(|(key, row)| (key.clone(), told(row))).collect())
        }
        Value::Null | Value::Bool(_) | Value::Number(_) => value.clone(),
    }
}
