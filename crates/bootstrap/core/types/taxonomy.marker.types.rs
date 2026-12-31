use crate::types::taxonomy::Taxonomy;

impl Taxonomy {
    #[must_use]
    pub fn marker_of(&self, name: &str) -> Option<&str> {
        let parts: Vec<&str> = name.split(self.grammar.separator).collect();
        if parts.len() < 3 {
            return None;
        }
        let marker = parts.get(parts.len() - 2)?;
        self.markers
            .iter()
            .find(|declared| declared == marker)
            .map(String::as_str)
    }

    #[must_use]
    pub fn folder_of_marker(&self, marker: &str) -> Option<&str> {
        self.marker_folders
            .iter()
            .find(|bound| bound.marker == marker)
            .map(|bound| bound.folder.as_str())
    }

    #[must_use]
    pub fn marker_of_folder(&self, folder: &str) -> Option<&str> {
        self.marker_folders
            .iter()
            .find(|bound| bound.folder == folder)
            .map(|bound| bound.marker.as_str())
    }

    #[must_use]
    pub fn is_generation(&self, folder: &str) -> bool {
        self.generation.iter().any(|declared| declared == folder)
    }

    #[must_use]
    pub fn marks_test(&self, marker: &str) -> bool {
        self.test_markers
            .iter()
            .chain(&self.fixture_markers)
            .any(|declared| declared == marker)
    }
}
