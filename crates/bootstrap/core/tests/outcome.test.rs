pub(crate) fn done<T, E: std::fmt::Display>(result: Result<T, E>) -> T {
    result.unwrap_or_else(|error| panic!("{error}"))
}

#[test]
fn a_value_is_given_back() {
    assert_eq!(done(Ok::<usize, String>(3)), 3);
}

#[test]
#[should_panic(expected = "planted")]
fn an_error_ends_the_test_with_its_text() {
    done(Err::<usize, &str>("planted"));
}
