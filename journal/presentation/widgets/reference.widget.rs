use gtk4::prelude::*;
use gtk4::{Box, Grid, Label, Orientation};

const GAP: i32 = 12;
const NONE: &str = "No id is kept for this server";

fn text(text: &str, class: &str) -> Label {
    let label = Label::builder().label(text).xalign(0.0).build();
    label.add_css_class(class);
    label
}

fn kind_part(kind: &str, rows: &[(String, String)]) -> Box {
    let part = Box::new(Orientation::Vertical, GAP / 2);
    let grid = Grid::builder().column_spacing(GAP).build();
    for (at, (name, id)) in (0_i32..).zip(rows) {
        grid.attach(&text(name, "caption"), 0, at, 1, 1);
        let id = text(id, "numeric");
        id.set_selectable(true);
        grid.attach(&id, 1, at, 1, 1);
    }
    part.append(&text(&format!("{kind} ({})", rows.len()), "heading"));
    part.append(&grid);
    part
}

pub fn reference_list(kinds: &[(String, Vec<(String, String)>)]) -> Box {
    let list = Box::new(Orientation::Vertical, GAP);
    for edge in [
        Box::set_margin_top,
        Box::set_margin_bottom,
        Box::set_margin_start,
        Box::set_margin_end,
    ] {
        edge(&list, GAP);
    }
    for (kind, rows) in kinds {
        list.append(&kind_part(kind, rows));
    }
    if kinds.is_empty() {
        list.append(&text(NONE, "dim-label"));
    }
    list
}
