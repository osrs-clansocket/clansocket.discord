use serde_json::Value;

const STEM: &str = "clansocket";
const LINE: &str = "\r\n";
const DISPOSITION: &str = "Content-Disposition: form-data; name=";
const JSON: &str = "Content-Type: application/json";
const BYTES: &str = "Content-Type: application/octet-stream";

fn is_in(bytes: &[u8], word: &str) -> bool {
    let word = word.as_bytes();
    bytes.windows(word.len()).any(|window| window == word)
}

fn border(body: &str, files: &[(String, Vec<u8>)]) -> String {
    let is_free = |word: &String| {
        !body.contains(word.as_str()) && !files.iter().any(|(_, bytes)| is_in(bytes, word))
    };
    let mut words = (0_u32..).map(|count| format!("{STEM}{count}"));
    words.find(is_free).unwrap_or_default()
}

fn plain(name: &str) -> String {
    let names = name.chars().map(|letter| match letter {
        '"' => "%22".to_string(),
        '\r' => "%0D".to_string(),
        '\n' => "%0A".to_string(),
        letter => letter.to_string(),
    });
    names.collect()
}

pub(crate) fn parted(body: &Value, files: &[(String, Vec<u8>)]) -> (String, Vec<u8>) {
    let body = body.to_string();
    let border = border(&body, files);
    let open = format!("--{border}{LINE}{DISPOSITION}");
    let head = format!("{open}\"payload_json\"{LINE}{JSON}{LINE}{LINE}{body}{LINE}");
    let mut bytes = head.into_bytes();
    for (at, (name, content)) in files.iter().enumerate() {
        let name = plain(name);
        let head = format!("{open}\"files[{at}]\"; filename=\"{name}\"{LINE}{BYTES}{LINE}{LINE}");
        bytes.extend_from_slice(head.as_bytes());
        bytes.extend_from_slice(content);
        bytes.extend_from_slice(LINE.as_bytes());
    }
    bytes.extend_from_slice(format!("--{border}--{LINE}").as_bytes());
    (border, bytes)
}
