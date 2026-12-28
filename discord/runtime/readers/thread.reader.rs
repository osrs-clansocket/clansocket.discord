use serde_json::{Map, Value, json};

use crate::adapters::request::Client;
use crate::builders::request::looked;
use crate::readers::answer::{ID, PARENT, TYPE, given};
use crate::types::fault::Fault;
use crate::types::request::Closed;

const LIMIT: u64 = 50;
const ROWS: &str = "threads";
const MORE: &str = "has_more";

#[derive(Debug, Default)]
pub(crate) struct Shut {
    pub(crate) rows: Vec<Value>,
    pub(crate) unread: Vec<Value>,
    pub(crate) more: Vec<Value>,
}

pub(crate) fn shut(
    client: &mut Client,
    guild: &str,
    routes: &[Closed],
    parents: &[&Value],
    limit: Option<u64>,
) -> Result<Shut, Fault> {
    let limit = limit.unwrap_or(LIMIT);
    let mut found = Shut::default();
    for parent in parents {
        let id = parent.get(ID).cloned().unwrap_or_default();
        let code = parent.get(TYPE).and_then(Value::as_i64);
        let is_fit = |row: &&Closed| code.is_some_and(|code| row.under.contains(&code));
        for row in routes.iter().filter(is_fit) {
            let values = Map::from_iter([(PARENT.to_string(), id.clone())]);
            let mut request = looked(ROWS, &row.path, guild, &values)?;
            request.path = format!("{}?limit={limit}", request.path);
            let answer = match given(client, &request, &request.path) {
                Ok(answer) => answer,
                Err(fault) => {
                    let reason = fault.to_string();
                    let missed = json!({"parent": id, "type": row.says, "reason": reason});
                    found.unread.push(missed);
                    continue;
                }
            };
            let rows = answer.get(ROWS).and_then(Value::as_array);
            found.rows.extend(rows.into_iter().flatten().cloned());
            if answer.get(MORE) == Some(&json!(true)) {
                found.more.push(json!({"parent": id, "type": row.says}));
            }
        }
    }
    Ok(found)
}
