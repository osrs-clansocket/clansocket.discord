use crate::types::rust::is_word_char;
use crate::types::source::Cursor;
use crate::types::token::Token;

fn is_word_start(candidate: char) -> bool {
    candidate.is_alphabetic() || candidate == '_'
}

#[must_use]
pub fn scan(source: &str) -> Vec<Token> {
    let mut cursor = Cursor::new(source);
    let mut tokens = Vec::new();
    while let Some(current) = cursor.at(0) {
        let line = cursor.line;
        let start = cursor.index;
        match (current, cursor.at(1)) {
            ('/', Some('/')) => {
                cursor.skip_line();
                tokens.push(Token::Comment {
                    line,
                    start,
                    end: cursor.index,
                });
            }
            ('/', Some('*')) => {
                cursor.skip_block();
                tokens.push(Token::Comment {
                    line,
                    start,
                    end: cursor.index,
                });
            }
            ('#', Some('[' | '!')) if cursor.doc_attribute() => {
                cursor.skip_attribute();
                tokens.push(Token::Comment {
                    line,
                    start,
                    end: cursor.index,
                });
            }
            ('"', _) => {
                let text = cursor.quoted();
                tokens.push(Token::Literal {
                    line,
                    start,
                    end: cursor.index,
                    text,
                });
            }
            ('r', Some('"' | '#')) if !cursor.follows_identifier() => {
                if let Some(text) = cursor.raw() {
                    tokens.push(Token::Literal {
                        line,
                        start,
                        end: cursor.index,
                        text,
                    });
                } else {
                    cursor.advance();
                }
            }
            ('b', _) if !cursor.follows_identifier() && cursor.byte_prefix() => {
                cursor.advance();
            }
            ('\'', _) => cursor.quote(),
            (letter, _) if is_word_start(letter) && !cursor.follows_identifier() => {
                let text = cursor.word(is_word_char);
                tokens.push(Token::Word { line, start, text });
            }
            _ => {
                cursor.advance();
            }
        }
    }
    tokens
}
