const DASH: char = '-';

pub(crate) fn slug(name: &str) -> String {
    let mut made = String::new();
    for letter in name.chars() {
        if letter.is_ascii_alphanumeric() {
            made.push(letter.to_ascii_lowercase());
        } else if !made.is_empty() && !made.ends_with(DASH) {
            made.push(DASH);
        }
    }
    made.trim_end_matches(DASH).to_string()
}
