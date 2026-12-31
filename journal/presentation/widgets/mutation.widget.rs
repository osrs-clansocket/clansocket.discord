use gtk4::prelude::*;
use gtk4::{Align, Box, Expander, Label, Orientation};

use crate::history_rule::{body, class_of};
use crate::history_types::Change;

const GAP: i32 = 12;

fn line(text: &str, classes: &[&str]) -> Label {
    let label = Label::builder()
        .label(text)
        .xalign(0.0)
        .css_classes(classes.to_vec())
        .build();
    label.set_valign(Align::Start);
    label
}

fn passage(text: &str, classes: &[&str]) -> Label {
    let label = line(text, classes);
    label.set_wrap(true);
    label
}

fn head(change: &Change) -> Box {
    let head = Box::new(Orientation::Horizontal, GAP);
    let says = Box::new(Orientation::Vertical, 0);
    says.set_hexpand(true);
    says.append(&passage(&change.says, &["dim-label"]));
    if let Some(reason) = &change.reason {
        says.append(&passage(reason, &["accent"]));
    }
    head.append(&line(&change.command, &["heading"]));
    head.append(&line(&change.standing, &[class_of(change.tone)]));
    head.append(&says);
    head.append(&line(&change.at, &["dim-label", "numeric"]));
    head
}

fn detail(change: &Change) -> Label {
    let detail = passage(&body(&change.body), &["monospace"]);
    detail.set_selectable(true);
    detail.set_halign(Align::Fill);
    detail.set_margin_top(GAP);
    detail
}

pub fn mutation_row(
    change: &Change,
    is_open: bool,
    turned: impl Fn(u64, bool) + 'static,
) -> Expander {
    let row = Expander::builder()
        .label_widget(&head(change))
        .margin_top(GAP / 2)
        .margin_bottom(GAP / 2)
        .margin_start(GAP)
        .margin_end(GAP)
        .build();
    let held = change.clone();
    row.connect_expanded_notify(move |row| {
        if row.is_expanded() && row.child().is_none() {
            row.set_child(Some(&detail(&held)));
        }
        turned(held.at_ms, row.is_expanded());
    });
    row.set_expanded(is_open);
    row
}
