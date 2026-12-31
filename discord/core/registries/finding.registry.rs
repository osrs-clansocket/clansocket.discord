use crate::rules::finding::{dangerous, divergent, inflated, lowered, posted};
use crate::rules::finding_guild::{
    collided, doubled, orphaned, stale, unfed, uninvited, unmoderated, untopical, unused,
};
use crate::types::finding::{Check, Finds};

const PLACES: &[&str] = &["guild", "roles", "channels", "categories"];
const ROLES: &[&str] = &["guild", "roles"];
const HOOKS: &[&str] = &["webhooks"];
const HOOKED: &[&str] = &["channels", "categories", "webhooks"];

const fn check(name: &'static str, needs: &'static [&'static str], finds: Finds) -> Check {
    Check { name, needs, finds }
}

pub(crate) const CHECKS: [Check; 14] = [
    check("dangerous-everyone-perms", PLACES, Finds::Always(dangerous)),
    check("role-inflation", ROLES, Finds::Always(inflated)),
    check(
        "cat-child-view-divergence",
        PLACES,
        Finds::Always(divergent),
    ),
    check("bot-hierarchy", ROLES, Finds::Asked(lowered)),
    check("stale-overwrites", PLACES, Finds::Always(stale)),
    check("orphan-webhooks", HOOKED, Finds::Always(orphaned)),
    check("duplicate-webhooks", HOOKS, Finds::Always(doubled)),
    check("slug-collisions", PLACES, Finds::Always(collided)),
    check("missing-topics", &["channels"], Finds::Always(untopical)),
    check("unused-roles", PLACES, Finds::Always(unused)),
    check("unused-invites", &["invites"], Finds::Asked(uninvited)),
    check("missing-automod", &["automod"], Finds::Always(unmoderated)),
    check("feed-channels-missing-webhook", HOOKED, Finds::Asked(unfed)),
    check("announcement-open-posting", PLACES, Finds::Always(posted)),
];
