const LEAD: usize = 3;
const BASE: u32 = 16;

fn is_plain(byte: u8) -> bool {
    byte.is_ascii_alphanumeric() || b"-._~".contains(&byte)
}

pub(crate) fn encoded(text: &str) -> String {
    let bytes = text.bytes().map(|byte| {
        if is_plain(byte) {
            char::from(byte).to_string()
        } else {
            format!("%{byte:02X}")
        }
    });
    bytes.collect()
}

fn hidden(rest: &str) -> Option<u8> {
    let digits = rest.strip_prefix('%')?.get(..LEAD - 1)?;
    let is_hex = digits.bytes().all(|digit| digit.is_ascii_hexdigit());
    is_hex.then(|| u8::from_str_radix(digits, BASE).ok())?
}

fn decoded(word: &str) -> String {
    let mut bytes = Vec::new();
    let mut at = 0;
    while let Some(byte) = word.as_bytes().get(at) {
        if let Some(byte) = word.get(at..).and_then(hidden) {
            bytes.push(byte);
            at += LEAD;
            continue;
        }
        bytes.push(if *byte == b'+' { b' ' } else { *byte });
        at += 1;
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

pub(crate) fn word_of(address: &str, name: &str) -> Option<String> {
    let (_, words) = address.split_once('?')?;
    let mut words = words.split('&').filter_map(|word| word.split_once('='));
    let (_, word) = words.find(|(key, _)| *key == name)?;
    Some(decoded(word)).filter(|word| !word.is_empty())
}
