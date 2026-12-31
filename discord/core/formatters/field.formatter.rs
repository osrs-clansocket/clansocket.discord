use crate::types::field::{Field, Form, Rights};

const SEPARATOR: &str = ", ";

fn listed<'held>(words: impl Iterator<Item = &'held String>) -> String {
    let words: Vec<&str> = words.map(String::as_str).collect();
    words.join(SEPARATOR)
}

fn named(fields: &[Field]) -> String {
    listed(fields.iter().map(|field| &field.name))
}

pub(crate) fn expected(form: &Form, rights: &Rights) -> String {
    match form {
        Form::Text {
            least,
            most,
            banned,
        } => {
            let count = format!("a text of {least} to {most} characters");
            if banned.is_empty() {
                count
            } else {
                format!("{count} without the words {}", listed(banned.iter()))
            }
        }
        Form::Number { least, most } => format!("a whole number from {least} to {most}"),
        Form::Switch | Form::Bit(_) => "true or false".to_string(),
        Form::Identities { most } => format!("at most {most} ids with commas between them"),
        Form::Content { most } => format!("a text of 1 to {most} characters"),
        Form::Colours => "a colour as #RRGGBB".to_string(),
        Form::Identity => "an id of 17 to 20 digits".to_string(),
        Form::Picture => "the path or https address of a gif, jpeg or png picture".to_string(),
        Form::Choice(words) => format!("one of {}", listed(words.keys())),
        Form::Word(words) => format!("one of {}", listed(words.iter())),
        Form::Permissions => format!("rights out of {}", listed(rights.keys())),
        Form::Embeds { most, characters } => {
            format!("a JSON embed or a list of at most {most}, with {characters} characters in all")
        }
        Form::Rows { most } => format!("a JSON object or a list of at most {most}"),
        Form::Files { most } => format!("at most {most} paths with commas between them"),
        Form::Mentions => "none, or users, roles and everyone with commas between them".to_string(),
        Form::Record { alone, fields } => {
            let parts = named(fields);
            if *alone {
                format!("a JSON object with one of {parts}")
            } else {
                format!("a JSON object with {parts}")
            }
        }
        Form::Records {
            most, by, fields, ..
        } => {
            let parts = named(fields);
            format!("a JSON list of at most {most} objects with {parts}, each {by} once")
        }
    }
}
