use std::cell::{Cell, RefCell};
use std::collections::BTreeSet;
use std::rc::Rc;
use std::time::Duration;

use gtk4::prelude::*;
use gtk4::{
    Application, ApplicationWindow, Box, DropDown, HeaderBar, Label, ListBox, Orientation, Paned,
    ScrolledWindow, SearchEntry, SelectionMode, StringList, gio, glib,
};

use crate::history_reader::Source;
use crate::history_rule::{is_found, kept, label, named};
use crate::history_types::Server;
use crate::mutation_widget::mutation_row;
use crate::reference_widget::reference_list;

const TITLE: &str = "Discord Journal";
const RENEWAL: Duration = Duration::from_secs(2);
const SIZE: (i32, i32) = (1100, 760);
const SIDE: i32 = 300;
const GAP: i32 = 8;

struct View {
    servers: RefCell<Vec<Server>>,
    opened: RefCell<BTreeSet<u64>>,
    is_reading: Cell<bool>,
    chosen: DropDown,
    search: SearchEntry,
    ids: ScrolledWindow,
    changes: ListBox,
    count: Label,
    fault: Label,
}

impl View {
    fn new(servers: Vec<Server>) -> Self {
        let search = SearchEntry::builder()
            .placeholder_text("Command, change or reason")
            .build();
        let changes = ListBox::builder()
            .selection_mode(SelectionMode::None)
            .css_classes(["rich-list"])
            .build();
        Self {
            servers: RefCell::new(servers),
            opened: RefCell::default(),
            is_reading: Cell::new(false),
            chosen: DropDown::builder().build(),
            search,
            ids: ScrolledWindow::new(),
            changes,
            count: Label::builder()
                .css_classes(["dim-label"])
                .margin_top(GAP)
                .margin_bottom(GAP)
                .build(),
            fault: Label::builder().css_classes(["error"]).wrap(true).build(),
        }
    }

    fn name_servers(&self) {
        let names: Vec<String> = self.servers.borrow().iter().map(label).collect();
        let names: Vec<&str> = names.iter().map(String::as_str).collect();
        let chosen = self.chosen.selected();
        self.chosen.set_model(Some(&StringList::new(&names)));
        let is_kept = usize::try_from(chosen).is_ok_and(|chosen| chosen < names.len());
        self.chosen.set_selected(if is_kept { chosen } else { 0 });
    }

    fn draw(self: &Rc<Self>) {
        let servers = self.servers.borrow();
        let at = usize::try_from(self.chosen.selected());
        self.changes.remove_all();
        let Some(server) = at.ok().and_then(|at| servers.get(at)) else {
            return;
        };
        let search = self.search.text();
        let mut shown = 0_usize;
        for change in &server.changes {
            if is_found(change, &search) {
                shown += 1;
                let is_open = self.opened.borrow().contains(&change.at_ms);
                let view = Rc::clone(self);
                self.changes
                    .append(&mutation_row(change, is_open, move |at_ms, is_on| {
                        view.turn(at_ms, is_on);
                    }));
            }
        }
        self.count
            .set_text(&format!("{shown} of {} changes", server.total));
        self.ids.set_child(Some(&reference_list(&kept(server))));
    }

    fn turn(&self, at_ms: u64, is_open: bool) {
        let mut opened = self.opened.borrow_mut();
        if is_open {
            opened.insert(at_ms);
        } else {
            opened.remove(&at_ms);
        }
    }

    fn take(self: &Rc<Self>, read: Result<Vec<Server>, String>) {
        self.is_reading.set(false);
        self.fault
            .set_text(&read.as_ref().err().cloned().unwrap_or_default());
        self.fault.set_visible(read.is_err());
        let Ok(read) = read else {
            return;
        };
        let read = named(read, &self.servers.borrow());
        if read == *self.servers.borrow() {
            return;
        }
        *self.servers.borrow_mut() = read;
        self.name_servers();
        self.draw();
    }

    fn renew(self: &Rc<Self>, source: &Source, is_bare: bool) {
        if self.is_reading.replace(true) {
            return;
        }
        let (view, source) = (Rc::clone(self), source.clone());
        glib::spawn_future_local(async move {
            let read = gio::spawn_blocking(move || source.read(is_bare)).await;
            view.take(read.unwrap_or_else(|_| Err("the reading ended early".to_owned())));
        });
    }

    fn window(&self, application: &Application) -> ApplicationWindow {
        let bar = HeaderBar::new();
        bar.pack_start(&self.chosen);
        bar.pack_end(&self.search);
        let timeline = Box::new(Orientation::Vertical, 0);
        let list = ScrolledWindow::builder()
            .child(&self.changes)
            .vexpand(true)
            .build();
        timeline.append(&self.fault);
        timeline.append(&self.count);
        timeline.append(&list);
        let content = Paned::builder()
            .start_child(&self.ids)
            .end_child(&timeline)
            .position(SIDE)
            .shrink_start_child(false)
            .build();
        ApplicationWindow::builder()
            .application(application)
            .title(TITLE)
            .default_width(SIZE.0)
            .default_height(SIZE.1)
            .titlebar(&bar)
            .child(&content)
            .build()
    }
}

pub fn open(application: &Application, source: &Source, servers: Vec<Server>, is_bare: bool) {
    let view = Rc::new(View::new(servers));
    view.fault.set_visible(false);
    view.name_servers();
    view.draw();
    let drawn = Rc::clone(&view);
    view.search.connect_search_changed(move |_| drawn.draw());
    let drawn = Rc::clone(&view);
    view.chosen.connect_selected_notify(move |_| drawn.draw());
    let window = view.window(application);
    view.search.set_key_capture_widget(Some(&window));
    GtkWindowExt::set_focus(&window, Some(&view.search));
    window.present();
    if !is_bare {
        view.renew(source, false);
    }
    let source = source.clone();
    let open = window.downgrade();
    glib::timeout_add_local(RENEWAL, move || {
        if open.upgrade().is_none() {
            return glib::ControlFlow::Break;
        }
        view.renew(&source, true);
        glib::ControlFlow::Continue
    });
}
