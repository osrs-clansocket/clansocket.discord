use std::collections::BTreeSet;

use crate::lexers::rust::scan;
use crate::types::token::Token;

const PATH_JOINER: &str = "::";
const GROUP_OPEN: char = '{';
const GROUP_CLOSE: char = '}';
const ITEM_SEPARATOR: char = ',';
const LINE_END: char = '\n';
const BLANK: char = ' ';
const TEST_GATE: &str = "#[cfg(test)]";
const MODULE_OPEN: &str = "mod ";
const MODULE_CLOSE: &str = "}";

fn is_identifier(letter: char) -> bool {
    letter.is_alphanumeric() || letter == '_'
}

fn identifier(text: &str) -> &str {
    &text[..text.len() - text.trim_start_matches(is_identifier).len()]
}

fn grouped(group: &str) -> Vec<&str> {
    let (mut depth, mut start) = (0_usize, 0_usize);
    let mut items = Vec::new();
    for (index, letter) in group.char_indices() {
        match letter {
            GROUP_OPEN => depth += 1,
            GROUP_CLOSE if depth > 0 => depth -= 1,
            GROUP_CLOSE => {
                items.push(&group[start..index]);
                break;
            }
            ITEM_SEPARATOR if depth == 0 => {
                items.push(&group[start..index]);
                start = index + letter.len_utf8();
            }
            _ => {}
        }
    }
    items
}

#[must_use]
pub fn code_only(text: &str) -> String {
    let mut letters: Vec<char> = text.chars().collect();
    for token in scan(text) {
        let (start, end) = match token {
            Token::Literal { start, end, .. } | Token::Comment { start, end, .. } => (start, end),
            Token::Word { .. } => continue,
        };
        for letter in letters
            .iter_mut()
            .take(end)
            .skip(start)
            .filter(|letter| **letter != LINE_END)
        {
            *letter = BLANK;
        }
    }
    letters.into_iter().collect()
}

#[must_use]
pub fn split_tests(text: &str) -> (String, String) {
    let mut library = String::new();
    let mut tests = String::new();
    let mut lines = text.lines().peekable();
    let mut inside = false;
    while let Some(line) = lines.next() {
        if !inside
            && line == TEST_GATE
            && lines
                .peek()
                .is_some_and(|next| next.starts_with(MODULE_OPEN) && next.ends_with(GROUP_OPEN))
        {
            inside = true;
        }
        let (target, other) = if inside {
            (&mut tests, &mut library)
        } else {
            (&mut library, &mut tests)
        };
        target.push_str(line);
        target.push(LINE_END);
        other.push(LINE_END);
        if inside && line == MODULE_CLOSE {
            inside = false;
        }
    }
    (library, tests)
}

#[must_use]
pub fn named_modules(text: &str) -> BTreeSet<(&str, &str)> {
    let mut named = BTreeSet::new();
    for (index, joiner) in text.match_indices(PATH_JOINER) {
        let before = &text[..index];
        let folder = &before[before.trim_end_matches(is_identifier).len()..];
        let rest = &text[index + joiner.len()..];
        match rest.strip_prefix(GROUP_OPEN) {
            Some(group) => named.extend(
                grouped(group)
                    .into_iter()
                    .map(|item| (folder, identifier(item.trim_start()))),
            ),
            None => {
                named.insert((folder, identifier(rest)));
            }
        }
    }
    named
}

#[cfg(test)]
mod tests {
    use super::{code_only, named_modules, split_tests};

    #[test]
    fn a_path_in_a_literal_or_a_comment_names_no_module() {
        let text = "let quoted = \"use crate::readers::json;\";\n// use crate::readers::module;\n";
        let code = code_only(text);
        assert!(!named_modules(&code).contains(&("readers", "json")));
        assert!(!named_modules(&code).contains(&("readers", "module")));
        assert!(
            named_modules(&code_only("use crate::readers::json;\n")).contains(&("readers", "json"))
        );
    }

    #[test]
    fn an_inline_test_module_is_split_from_the_library() {
        let text = "use crate::readers::json;\n\n#[cfg(test)]\nmod tests {\n    use crate::readers::module;\n}\n";
        let (library, tests) = split_tests(text);
        assert!(named_modules(&library).contains(&("readers", "json")));
        assert!(!named_modules(&library).contains(&("readers", "module")));
        assert!(named_modules(&tests).contains(&("readers", "module")));
        assert!(!named_modules(&tests).contains(&("readers", "json")));
        assert_eq!(library.lines().count(), text.lines().count());
        assert_eq!(tests.lines().count(), text.lines().count());
    }
}
