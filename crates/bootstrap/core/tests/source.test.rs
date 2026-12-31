use crate::types::source::Cursor;

fn after(source: &str, step: impl FnOnce(&mut Cursor)) -> (usize, usize) {
    let mut cursor = Cursor::new(source);
    step(&mut cursor);
    (cursor.index, cursor.line)
}

#[test]
fn a_line_feed_passed_counts_one_line_and_the_end_passes_nothing() {
    let mut cursor = Cursor::new("a\nb");
    let passed: Vec<Option<char>> = (0..5).map(|_| cursor.advance()).collect();
    assert_eq!(passed, [Some('a'), Some('\n'), Some('b'), None, None]);
    assert_eq!((cursor.index, cursor.line), (3, 2));
}

#[test]
fn a_quoted_text_ends_at_its_own_quote_and_an_escaped_one_only_where_escapes_hold() {
    let source = r"'a\'b' c";
    assert_eq!(
        after(source, |cursor| cursor.skip_quoted(true, true)),
        (6, 1)
    );
    assert_eq!(
        after(source, |cursor| cursor.skip_quoted(false, true)),
        (4, 1)
    );
    let other = r#"'a"b' c"#;
    assert_eq!(
        after(other, |cursor| cursor.skip_quoted(true, true)),
        (5, 1)
    );
}

#[test]
fn an_unclosed_text_ends_with_its_line_or_with_the_source() {
    let source = "'a\nb";
    assert_eq!(
        after(source, |cursor| cursor.skip_quoted(true, false)),
        (3, 2)
    );
    assert_eq!(
        after(source, |cursor| cursor.skip_quoted(true, true)),
        (4, 2)
    );
    assert_eq!(
        after("'a\\", |cursor| cursor.skip_quoted(true, true)),
        (3, 1)
    );
}

#[test]
fn a_text_in_three_quotes_holds_single_ones_and_line_feeds() {
    let source = "'''a'\n''' b";
    assert_eq!(after(source, |cursor| cursor.skip_triple(true)), (9, 2));
    let escaped = r"'''\'''''";
    assert_eq!(after(escaped, |cursor| cursor.skip_triple(true)), (8, 1));
    assert_eq!(after(escaped, |cursor| cursor.skip_triple(false)), (7, 1));
}

#[test]
fn a_marker_is_passed_whole_and_an_absent_one_ends_at_the_source() {
    assert_eq!(after("a\n-->", |cursor| cursor.skip_past("-->")), (5, 2));
    assert_eq!(after("a--> b", |cursor| cursor.skip_past("-->")), (4, 1));
    assert_eq!(after("a\n--", |cursor| cursor.skip_past("-->")), (4, 2));
}

#[test]
fn a_word_holds_the_letters_its_reader_admits_and_a_line_ends_ahead_of_its_feed() {
    let mut cursor = Cursor::new("ab-c d\ne");
    assert_eq!(cursor.before(), None);
    assert_eq!(cursor.word(char::is_alphanumeric), "ab");
    assert_eq!(cursor.before(), Some('b'));
    assert_eq!(cursor.word(|letter| letter != ' '), "-c");
    cursor.skip_line();
    assert_eq!((cursor.index, cursor.line), (6, 1));
}
