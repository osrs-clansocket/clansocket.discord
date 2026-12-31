use crate::adapters::guild::Server;
use crate::builders::removal_message::swept;
use crate::readers::guild::queried;
use crate::readers::kind::housed;
use crate::readers::message::gathered;
use crate::resolvers::instruction::of_noun;
use crate::types::argument::Words;
use crate::types::refusal::Refusal;
use crate::types::removal::{Sweep, Swept};

impl Server<'_> {
    pub(crate) fn purged(
        &mut self,
        noun: &str,
        place: &str,
        words: &Words,
        at_ms: u64,
    ) -> Result<Swept, Refusal> {
        let kinds = self.kinds;
        let kind = of_noun(kinds, noun).into_iter().next();
        let kind = kind.ok_or_else(|| Refusal::of(format!("no kind is a {noun}")))?;
        let sweep = Sweep::of(&queried(kinds, &kind.purge, words)?);
        let house = housed(&mut self.client, &self.guild, kind, Some(place))?;
        let asked = (&house, &sweep);
        let found = gathered(kinds, &mut self.client, kind, &self.guild, asked)?;
        Ok(swept(kind, place, &found, &sweep, at_ms))
    }
}
