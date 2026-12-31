use std::path::{Path, PathBuf};
use std::{fs, io};

const ESRCH: i32 = 3;

pub fn present<T>(read: io::Result<T>) -> io::Result<Option<T>> {
    durability::present(read)
}

pub fn running<T>(read: io::Result<T>) -> io::Result<Option<T>> {
    match present(read) {
        Err(error) if error.raw_os_error() == Some(ESRCH) => Ok(None),
        other => other,
    }
}

pub fn text(path: &str) -> Result<String, String> {
    fs::read_to_string(path).map_err(|error| format!("{path}: {error}"))
}

#[must_use]
pub fn real(path: &Path) -> PathBuf {
    path.canonicalize().unwrap_or_else(|_| path.to_path_buf())
}

#[must_use]
pub fn same(left: &Path, right: &Path) -> bool {
    match (left.canonicalize(), right.canonicalize()) {
        (Ok(left), Ok(right)) => left == right,
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use std::io;
    use std::path::Component;

    use super::{ESRCH, present, real, running, same};
    use crate::writers::scratch::Scratch;

    #[test]
    fn a_path_on_disk_is_its_real_path_and_a_missing_one_stays_as_given() {
        let scratch = Scratch::made("file-real").unwrap_or_else(|error| panic!("{error}"));
        let root = scratch.root();
        let name = root.file_name().unwrap_or_default();
        let through = root.join(Component::ParentDir).join(name);
        assert_ne!(through, real(&through));
        assert_eq!(real(&through), real(root));
        let missing = through.join(file!());
        assert_eq!(real(&missing), missing);
        assert!(same(&through, root));
        assert!(!same(root, &root.join(Component::ParentDir)));
        assert!(!same(&missing, &missing));
    }

    fn failed(kind: io::ErrorKind) -> io::Result<u8> {
        Err(io::Error::from(kind))
    }

    #[test]
    fn not_found_is_absent_and_every_other_error_stays_an_error() {
        assert_eq!(present(Ok(1)).ok(), Some(Some(1)));
        assert_eq!(present(failed(io::ErrorKind::NotFound)).ok(), Some(None));
        assert!(present(failed(io::ErrorKind::PermissionDenied)).is_err());
        assert!(present(Err::<u8, _>(io::Error::from_raw_os_error(ESRCH))).is_err());
    }

    #[test]
    fn a_process_that_exited_is_absent_and_a_denied_read_stays_an_error() {
        assert_eq!(
            running(Err::<u8, _>(io::Error::from_raw_os_error(ESRCH))).ok(),
            Some(None)
        );
        assert_eq!(running(failed(io::ErrorKind::NotFound)).ok(), Some(None));
        assert!(running(failed(io::ErrorKind::PermissionDenied)).is_err());
    }
}
