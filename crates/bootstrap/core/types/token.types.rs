#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Token {
    Comment {
        line: usize,
        start: usize,
        end: usize,
    },
    Literal {
        line: usize,
        start: usize,
        end: usize,
        text: String,
    },
    Word {
        line: usize,
        start: usize,
        text: String,
    },
}
