use crate::types::argument::{Ask, Order};
use crate::types::mutation_history::Proposal;
use crate::types::refusal::Refusal;

const COMMA: &str = ",";
const DELETES: &str = "deletes";
const UNPREVIEWED: &str = "the preview names another change. Its --entry is";
const BORDERS: [&str; 2] = ["oldest", "newest"];
const UNBOUND: &str = "the deletion has no undo. Its preview names";
const UNNAMED: &str = "--deletes leaves out";

pub(crate) fn previewed(order: &Order, proposal: &Proposal) -> Result<(), Refusal> {
    if let (Ask::Undo { entry: named }, Some(undoes)) = (&order.ask, proposal.entry.undoes)
        && *named != Some(undoes)
    {
        return Err(Refusal::of(format!("{UNPREVIEWED} {undoes}")));
    }
    let named: Vec<&str> = match &order.ask {
        Ask::Delete { within, .. } => within.named.iter().map(String::as_str).collect(),
        Ask::Compare { words } => {
            let word = words.get(DELETES).map_or("", String::as_str);
            word.split(COMMA).map(str::trim).collect()
        }
        _ => Vec::new(),
    };
    if let (Ask::Purge { words }, Some((oldest, newest))) = (&order.ask, &proposal.ends)
        && !BORDERS.iter().all(|word| words.contains_key(*word))
    {
        return Err(Refusal::of(format!(
            "{UNBOUND} --oldest {oldest} --newest {newest}"
        )));
    }
    let left = proposal.deletes.iter();
    let left = left.filter(|(id, _)| !named.contains(&id.as_str()));
    let left: Vec<String> = left.map(|(id, name)| format!("{name} ({id})")).collect();
    if left.is_empty() {
        return Ok(());
    }
    Err(Refusal::of(format!("{UNNAMED} {}", left.join(", "))))
}
