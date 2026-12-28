use serde_json::{Value, json};

const LEAST: usize = 17;
const MOST: usize = 20;
const SEPARATOR: char = ',';
const EPOCH_MS: u64 = 1_420_070_400_000;
const BELOW_TIME: u32 = 22;
const SECOND_MS: u64 = 1000;
const DAY: u64 = 86_400;
const BEFORE_EPOCH: u64 = 719_468;
const ERA: u64 = 146_097;

pub(crate) fn is_digits(word: &str) -> bool {
    !word.is_empty() && word.bytes().all(|byte| byte.is_ascii_digit())
}

pub(crate) fn identity(word: &str) -> Option<Value> {
    let is_id = is_digits(word) && (LEAST..=MOST).contains(&word.len());
    is_id.then(|| json!(word))
}

pub(crate) fn identities(word: &str, most: usize) -> Option<Value> {
    let words = word.split(SEPARATOR).map(str::trim);
    let ids: Option<Vec<Value>> = words
        .filter(|word| !word.is_empty())
        .map(identity)
        .collect();
    ids.filter(|ids| ids.len() <= most).map(Value::Array)
}

pub(crate) fn made_at(id: &str) -> Option<u64> {
    let id: u64 = id.parse().ok()?;
    Some((id >> BELOW_TIME) + EPOCH_MS)
}

pub(crate) fn stamped(at_ms: u64) -> String {
    let seconds = at_ms / SECOND_MS;
    let (days, clock) = (seconds / DAY + BEFORE_EPOCH, seconds % DAY);
    let (era, rest) = (days / ERA, days % ERA);
    let years = (rest - rest / 1460 + rest / 36_524 - rest / 146_096) / 365;
    let day_of_year = rest - (365 * years + years / 4 - years / 100);
    let from_march = (5 * day_of_year + 2) / 153;
    let day = day_of_year - (153 * from_march + 2) / 5 + 1;
    let month = if from_march < 10 {
        from_march + 3
    } else {
        from_march - 9
    };
    let year = years + era * 400 + u64::from(month <= 2);
    let (hour, minute, second) = (clock / 3600, clock / 60 % 60, clock % 60);
    let fraction = at_ms % SECOND_MS;
    format!("{year:04}-{month:02}-{day:02}T{hour:02}:{minute:02}:{second:02}.{fraction:03}Z")
}

pub(crate) fn read_stamp(text: &str) -> Option<u64> {
    let part = |from: usize, to: usize| text.get(from..to)?.parse::<u64>().ok();
    let (year, month, day) = (part(0, 4)?, part(5, 7)?, part(8, 10)?);
    let year = year.checked_sub(u64::from(month <= 2))?;
    let from_march = if month > 2 {
        month - 3
    } else {
        month.checked_add(9)?
    };
    let (era, years) = (year / 400, year % 400);
    let day_of_year = (153 * from_march + 2) / 5 + day.checked_sub(1)?;
    let of_era = years * 365 + years / 4 - years / 100 + day_of_year;
    let days = (era * ERA + of_era).checked_sub(BEFORE_EPOCH)?;
    let clock = part(11, 13)? * 3600 + part(14, 16)? * 60 + part(17, 19)?;
    let at_ms = (days * DAY + clock) * SECOND_MS + part(20, 23)?;
    (stamped(at_ms) == text).then_some(at_ms)
}

pub(crate) fn made_id(at_ms: u64, count: u64) -> String {
    let since = at_ms.saturating_sub(EPOCH_MS);
    ((since << BELOW_TIME) | count).to_string()
}
