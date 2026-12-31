pub struct Cursor {
    pub chars: Vec<char>,
    pub index: usize,
    pub line: usize,
}

impl Cursor {
    #[must_use]
    pub fn new(source: &str) -> Self {
        Self {
            chars: source.chars().collect(),
            index: 0,
            line: 1,
        }
    }

    #[must_use]
    pub fn at(&self, offset: usize) -> Option<char> {
        self.chars.get(self.index + offset).copied()
    }

    #[must_use]
    pub fn before(&self) -> Option<char> {
        let previous = self.index.checked_sub(1)?;
        self.chars.get(previous).copied()
    }

    pub fn advance(&mut self) -> Option<char> {
        let current = self.at(0)?;
        if current == '\n' {
            self.line += 1;
        }
        self.index += 1;
        Some(current)
    }

    #[must_use]
    pub fn starts(&self, marker: &str) -> bool {
        let mut letters = marker.chars().enumerate();
        letters.all(|(offset, letter)| self.at(offset) == Some(letter))
    }

    #[must_use]
    pub fn triple(&self, quote: char) -> bool {
        (0..3).all(|offset| self.at(offset) == Some(quote))
    }

    pub fn word(&mut self, admits: impl Fn(char) -> bool) -> String {
        let start = self.index;
        self.skip(admits);
        self.chars[start..self.index].iter().collect()
    }

    pub fn skip(&mut self, admits: impl Fn(char) -> bool) {
        while self.at(0).is_some_and(&admits) {
            self.advance();
        }
    }

    pub fn skip_line(&mut self) {
        self.skip(|current| current != '\n');
    }

    pub fn skip_past(&mut self, marker: &str) {
        while self.at(0).is_some() && !self.starts(marker) {
            self.advance();
        }
        for _ in marker.chars() {
            self.advance();
        }
    }

    pub fn skip_quoted(&mut self, escapes: bool, spans: bool) {
        let close = self.advance();
        while let Some(current) = self.advance() {
            if escapes && current == '\\' {
                self.advance();
            } else if Some(current) == close || (!spans && current == '\n') {
                return;
            }
        }
    }

    pub fn skip_triple(&mut self, escapes: bool) {
        let Some(quote) = self.at(0) else {
            return;
        };
        self.index += 3;
        while self.at(0).is_some() {
            if self.triple(quote) {
                self.index += 3;
                return;
            }
            if escapes && self.at(0) == Some('\\') {
                self.advance();
            }
            self.advance();
        }
    }
}
