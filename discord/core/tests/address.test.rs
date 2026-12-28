use crate::converters::address::{encoded, word_of};

#[test]
fn a_word_of_an_address_comes_back_as_it_was_written() {
    for text in ["role:edit", "a b&c=d?e#f%2F+", "é \"<x>\"", "100% done"] {
        let address = format!("/entries?guild=1&q={}&open=2", encoded(text));
        assert_eq!(word_of(&address, "q").as_deref(), Some(text));
        assert_eq!(word_of(&address, "open").as_deref(), Some("2"));
    }
}

#[test]
fn a_form_and_a_broken_address_are_read() {
    assert_eq!(word_of("/?q=two+words", "q").as_deref(), Some("two words"));
    assert_eq!(word_of("/?q=50%", "q").as_deref(), Some("50%"));
    assert_eq!(word_of("/?q=%zz%4", "q").as_deref(), Some("%zz%4"));
    assert_eq!(word_of("/?q=", "q"), None);
    assert_eq!(word_of("/?guild=1", "q"), None);
    assert_eq!(word_of("/", "q"), None);
}
