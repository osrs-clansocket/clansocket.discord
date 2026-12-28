use durability::stamped;
use serde_json::{Map, Value, json};

use crate::adapters::guild::Server;
use crate::builders::notice::audited as notice_of;
use crate::coordinators::guild::{OUT, joined, lines, wanted, written};
use crate::readers::file::filed;
use crate::readers::section::captured;
use crate::resolvers::finding::{audited, counted, hinted};
use crate::types::refusal::Refusal;
use crate::writers::notice::posted;

const AUDITED: &str = "guild,roles,categories,channels,webhooks,invites,automod";

impl Server<'_> {
    pub(crate) fn audit(
        &mut self,
        values: &Map<String, Value>,
        at_ms: u64,
        applies: bool,
    ) -> Result<Value, Refusal> {
        let word = |key: &str| values.get(key).and_then(Value::as_str);
        let file = match word("config") {
            Some(path) => filed(path)?,
            None => Value::Null,
        };
        let hints = hinted(&file, &self.kept()?, word("bot"));
        let kinds = self.kinds;
        let wanted = wanted(kinds, Some(AUDITED))?;
        let capture = captured(kinds, &mut self.client, &self.guild, &wanted, &Map::new());
        let report = audited(&capture, &hints);
        let counts = counted(&report.findings);
        let severity = values.get("severity");
        let findings = report.findings.iter().map(|finding| json!(finding));
        let is_asked = |row: &Value| severity.is_none() || row.get("severity") == severity;
        let findings: Vec<Value> = findings.filter(is_asked).collect();
        let mut answer = json!({
            "auditedAt": stamped(at_ms),
            "guildId": self.guild,
            "counts": counts,
            "findings": findings,
            "checks": report.checks,
        });
        let is_asked = values.get("post") == Some(&json!(true));
        let is_sent = is_asked && applies;
        let mut undone = Vec::new();
        if is_asked {
            let notice = notice_of(&report, &self.notices.brand, at_ms);
            answer["dryRun"] = json!(!is_sent);
            if is_sent {
                answer["audit"] = posted(&mut self.client, &self.notices, &notice);
                let reason = answer["audit"]["reason"].as_str();
                undone.extend(reason.map(|reason| format!("the report was not posted: {reason}")));
            } else {
                answer["plan"] = notice;
            }
        }
        if let Some(path) = word(OUT) {
            match written(path, &lines(&answer)) {
                Ok(told) => answer = joined(answer, told),
                Err(refusal) if !is_sent => return Err(refusal),
                Err(refusal) => undone.push(refusal.message),
            }
        }
        if undone.is_empty() {
            return Ok(answer);
        }
        Err(Refusal::parted(undone.join("; "), answer))
    }
}
