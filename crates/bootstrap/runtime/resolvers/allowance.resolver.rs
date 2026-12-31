use crate::resolvers::path::Paths;

impl Paths {
    #[must_use]
    pub fn unsafe_allowed(&self) -> &[String] {
        &self.declaration.unsafe_allowed
    }

    #[must_use]
    pub fn process_starters(&self) -> &[String] {
        &self.declaration.process_starters
    }

    #[must_use]
    pub fn write_owners(&self) -> &[String] {
        &self.declaration.write_owners
    }

    #[must_use]
    pub fn byte_writers(&self) -> &[String] {
        &self.declaration.byte_writers
    }

    #[must_use]
    pub fn environment_readers(&self) -> &[String] {
        &self.declaration.environment_readers
    }

    #[must_use]
    pub fn path_texts(&self) -> &[String] {
        &self.declaration.path_texts
    }

    #[must_use]
    pub fn annotations_allowed(&self) -> &[String] {
        &self.declaration.annotations_allowed
    }
}
