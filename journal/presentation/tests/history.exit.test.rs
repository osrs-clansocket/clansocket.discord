use invocation::Exit;

use super::main;

#[test]
fn a_start_without_the_tool_it_reads_is_refused_ahead_of_a_window() {
    assert_eq!(main(), Exit::Refused);
}
