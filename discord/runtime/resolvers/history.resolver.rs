use crate::adapters::guild::Server;
use crate::converters::history::renamed;
use crate::grammars::argument::read;
use crate::types::argument::Order;
use crate::types::mutation_history::Proposal;
use crate::types::refusal::Refusal;
use durability::stamped;

const SEPARATOR: &str = "; ";
const NOTHING: &str = "nothing to undo";

impl Server<'_> {
    pub(crate) fn formerly(
        &mut self,
        order: &Order,
        at_ms: u64,
        mut passed: Vec<u64>,
    ) -> Result<Proposal, Refusal> {
        for row in self.formerly_open()?.iter().rev() {
            let Some((name, words)) = &row.inverse else {
                passed.push(row.at_ms);
                continue;
            };
            let refused = |reason: String| {
                let (command, time) = (&row.command, stamped(row.at_ms));
                Refusal::of(format!("the former {command} of {time}: {reason}"))
            };
            let words = renamed(&self.kinds.former, &row.command, name, words);
            let inner = read(self.kinds, &words);
            let inner = inner.map_err(|faults| refused(faults.join(SEPARATOR)))?;
            let proposal = self.proposed(&inner, at_ms);
            let Some(mut proposal) = proposal.map_err(|refusal| refused(refusal.message))? else {
                passed.push(row.at_ms);
                continue;
            };
            proposal.entry.command.clone_from(&order.name);
            proposal.entry.reason.clone_from(&order.reason);
            proposal.entry.undoes = Some(row.at_ms);
            proposal.passed = passed;
            return Ok(proposal);
        }
        if passed.is_empty() {
            return Err(Refusal::of(NOTHING));
        }
        Err(Refusal::of(format!(
            "{NOTHING}: the changes {passed:?} have no inverse"
        )))
    }
}
