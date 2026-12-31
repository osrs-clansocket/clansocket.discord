use crate::types::source::Cursor;

const DOC_ATTRIBUTE: &str = "doc";

#[must_use]
pub fn is_word_char(candidate: char) -> bool {
    candidate.is_alphanumeric() || candidate == '_'
}

impl Cursor {
    #[must_use]
    pub fn follows_identifier(&self) -> bool {
        self.before().is_some_and(is_word_char)
    }

    #[must_use]
    pub fn byte_prefix(&self) -> bool {
        matches!(
            (self.at(1), self.at(2)),
            (Some('"'), _) | (Some('r'), Some('"' | '#'))
        )
    }

    pub fn skip_block(&mut self) {
        self.index += 2;
        let mut depth = 1_usize;
        while depth > 0 {
            match (self.at(0), self.at(1)) {
                (Some('/'), Some('*')) => {
                    depth += 1;
                    self.index += 2;
                }
                (Some('*'), Some('/')) => {
                    depth -= 1;
                    self.index += 2;
                }
                (Some(_), _) => {
                    self.advance();
                }
                (None, _) => return,
            }
        }
    }

    pub fn quoted(&mut self) -> String {
        self.advance();
        let mut text = String::new();
        while let Some(current) = self.advance() {
            match current {
                '\\' => {
                    text.push(current);
                    if let Some(escaped) = self.advance() {
                        text.push(escaped);
                    }
                }
                '"' => return text,
                _ => text.push(current),
            }
        }
        text
    }

    pub fn raw(&mut self) -> Option<String> {
        let mut hashes = 0_usize;
        while self.at(1 + hashes) == Some('#') {
            hashes += 1;
        }
        if self.at(1 + hashes) != Some('"') {
            return None;
        }
        self.index += 2 + hashes;
        let mut text = String::new();
        while let Some(current) = self.advance() {
            if current == '"' && (0..hashes).all(|offset| self.at(offset) == Some('#')) {
                self.index += hashes;
                return Some(text);
            }
            text.push(current);
        }
        Some(text)
    }

    #[must_use]
    pub fn doc_attribute(&self) -> bool {
        let mut offset = 1;
        if self.at(offset) == Some('!') {
            offset += 1;
        }
        if self.at(offset) != Some('[') {
            return false;
        }
        offset += 1;
        for letter in DOC_ATTRIBUTE.chars() {
            if self.at(offset) != Some(letter) {
                return false;
            }
            offset += 1;
        }
        while self.at(offset).is_some_and(char::is_whitespace) {
            offset += 1;
        }
        self.at(offset) == Some('=')
    }

    pub fn skip_attribute(&mut self) {
        while let Some(current) = self.at(0) {
            match (current, self.at(1)) {
                ('"', _) => {
                    self.quoted();
                }
                ('r', Some('"' | '#')) if !self.follows_identifier() => {
                    if self.raw().is_none() {
                        self.advance();
                    }
                }
                (']', _) => {
                    self.advance();
                    return;
                }
                _ => {
                    self.advance();
                }
            }
        }
    }

    pub fn quote(&mut self) {
        if self.at(1) == Some('\\') {
            self.index += 3;
            while let Some(current) = self.advance() {
                if current == '\'' {
                    return;
                }
            }
        } else if self.at(2) == Some('\'') {
            self.index += 3;
        } else {
            self.index += 1;
        }
    }
}
