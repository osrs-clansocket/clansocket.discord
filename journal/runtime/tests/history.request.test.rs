use super::Source;

fn source(program: &str) -> Source {
    Source {
        program: program.to_owned(),
        guilds: Some("7,8".to_owned()),
        limit: Some(20),
    }
}

#[test]
fn the_tool_is_asked_for_its_journal_alone() {
    let words = |is_bare| source("csdiscord").words(is_bare).join(" ");
    assert_eq!(words(false), "inspector:read --limit 20 --guilds 7,8");
    assert_eq!(
        words(true),
        "inspector:read --skipLive --limit 20 --guilds 7,8"
    );
}

#[test]
fn a_tool_that_is_missing_or_fails_is_named() {
    for program in ["/absent/csdiscord", "false", "echo"] {
        let told = source(program).read(true);
        assert!(
            told.as_ref().is_err_and(|reason| {
                reason
                    .strip_prefix(&format!("{program}: "))
                    .is_some_and(|said| !said.is_empty())
            }),
            "{told:?}"
        );
    }
}
