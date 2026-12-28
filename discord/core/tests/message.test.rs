use serde_json::json;

use crate::builders::message::parted;

#[test]
fn a_body_with_files_has_one_part_for_each() {
    let body = json!({"content": "x"});
    let files = [
        ("a \"b\"\r\n.txt".to_string(), b"one".to_vec()),
        ("c.bin".to_string(), vec![0, 255]),
    ];
    let (border, bytes) = parted(&body, &files);
    let mut expected = format!(
        "--{border}\r\nContent-Disposition: form-data; name=\"payload_json\"\r\nContent-Type: application/json\r\n\r\n{body}\r\n\
         --{border}\r\nContent-Disposition: form-data; name=\"files[0]\"; filename=\"a %22b%22%0D%0A.txt\"\r\n\
         Content-Type: application/octet-stream\r\n\r\none\r\n\
         --{border}\r\nContent-Disposition: form-data; name=\"files[1]\"; filename=\"c.bin\"\r\n\
         Content-Type: application/octet-stream\r\n\r\n"
    )
    .into_bytes();
    expected.extend_from_slice(&[0, 255]);
    expected.extend_from_slice(format!("\r\n--{border}--\r\n").as_bytes());
    assert_eq!(bytes, expected);
}

#[test]
fn the_border_stands_in_no_part() {
    let (first, _) = parted(&json!({}), &[]);
    let body = json!({"content": first});
    let (second, _) = parted(&body, &[]);
    assert_ne!(first, second);
    let files = [("x".to_string(), second.clone().into_bytes())];
    let (third, _) = parted(&body, &files);
    assert!(third != first && third != second);
}
