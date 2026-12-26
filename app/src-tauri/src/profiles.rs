//! The cats that live with the user: who they are is kept by the strip's page (family.js), as it keeps where they sit. This
//! side only passes on what that says about them to their window, and what is to be changed there to the strip.

use crate::{settings, Shared, STRIP_NAME};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::sync::{Arc, Mutex};
use tauri::{AppHandle, Emitter, State};

/// The window of theirs.
pub const NAME: &str = "profiles";

#[derive(Default)]
pub struct Profiles {
    /// What the strip said last: who lives here and how they are. Nothing before it has said anything.
    news: Mutex<Value>,
    /// The one that the window is to show, until it has asked for that.
    about: Mutex<Option<String>>,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Household {
    news: Value,
    about: Option<String>,
}

impl Profiles {
    /// What a window that asks is told, and it is told only once whom to show.
    fn told(&self) -> Household {
        Household { news: self.news.lock().unwrap().clone(), about: self.about.lock().unwrap().take() }
    }
}

/// Something is to be another way: `what` of the one with this `id`. The strip knows what may be asked.
#[derive(Serialize, Deserialize, Clone)]
pub struct Change {
    #[serde(default)]
    id: String,
    what: String,
    #[serde(default)]
    to: String,
}

/// The strip says who lives here.
#[tauri::command]
pub fn family(app: AppHandle, shared: State<Arc<Shared>>, news: Value) {
    *shared.profiles.news.lock().unwrap() = news.clone();
    let _ = app.emit_to(NAME, "family", news);
}

/// The window asks who lives here, and whom it is to show.
#[tauri::command]
pub fn household(shared: State<Arc<Shared>>) -> Household {
    shared.profiles.told()
}

/// The window asks for a change.
#[tauri::command]
pub fn amend(app: AppHandle, change: Change) {
    let _ = app.emit_to(STRIP_NAME, "amend", change);
}

/// In the menu of a cat its profile was asked for.
#[tauri::command]
pub fn profile(app: AppHandle, shared: State<Arc<Shared>>, id: String) {
    *shared.profiles.about.lock().unwrap() = Some(id);
    settings::open(&app, NAME);
    let _ = app.emit_to(NAME, "about", ()); // one that is open already asks again
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_window_hears_once_whom_to_show() {
        let profiles = Profiles::default();
        assert_eq!(profiles.told(), Household { news: Value::Null, about: None }, "nobody has said anything");
        *profiles.news.lock().unwrap() = serde_json::json!({ "cats": [{ "id": "c1" }], "full": false });
        *profiles.about.lock().unwrap() = Some("c1".into());
        let told = profiles.told();
        assert_eq!((told.about.as_deref(), &told.news["cats"][0]["id"]), (Some("c1"), &Value::from("c1")));
        assert_eq!(profiles.told().about, None);
    }

    #[test]
    fn a_change_needs_no_more_than_what_it_is() {
        let change: Change = serde_json::from_str(r#"{"what":"add"}"#).unwrap();
        assert_eq!(serde_json::to_value(change).unwrap(), serde_json::json!({ "id": "", "what": "add", "to": "" }));
    }

    #[test]
    fn the_window_may_ask_and_listen() {
        let may: Value = serde_json::from_str(include_str!("../capabilities/default.json")).unwrap();
        assert!(may["windows"].as_array().unwrap().contains(&Value::from(NAME)));
    }
}
