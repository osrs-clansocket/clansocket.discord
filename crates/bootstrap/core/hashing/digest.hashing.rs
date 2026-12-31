const ROUND: [u32; 64] = [
    0x428a_2f98,
    0x7137_4491,
    0xb5c0_fbcf,
    0xe9b5_dba5,
    0x3956_c25b,
    0x59f1_11f1,
    0x923f_82a4,
    0xab1c_5ed5,
    0xd807_aa98,
    0x1283_5b01,
    0x2431_85be,
    0x550c_7dc3,
    0x72be_5d74,
    0x80de_b1fe,
    0x9bdc_06a7,
    0xc19b_f174,
    0xe49b_69c1,
    0xefbe_4786,
    0x0fc1_9dc6,
    0x240c_a1cc,
    0x2de9_2c6f,
    0x4a74_84aa,
    0x5cb0_a9dc,
    0x76f9_88da,
    0x983e_5152,
    0xa831_c66d,
    0xb003_27c8,
    0xbf59_7fc7,
    0xc6e0_0bf3,
    0xd5a7_9147,
    0x06ca_6351,
    0x1429_2967,
    0x27b7_0a85,
    0x2e1b_2138,
    0x4d2c_6dfc,
    0x5338_0d13,
    0x650a_7354,
    0x766a_0abb,
    0x81c2_c92e,
    0x9272_2c85,
    0xa2bf_e8a1,
    0xa81a_664b,
    0xc24b_8b70,
    0xc76c_51a3,
    0xd192_e819,
    0xd699_0624,
    0xf40e_3585,
    0x106a_a070,
    0x19a4_c116,
    0x1e37_6c08,
    0x2748_774c,
    0x34b0_bcb5,
    0x391c_0cb3,
    0x4ed8_aa4a,
    0x5b9c_ca4f,
    0x682e_6ff3,
    0x748f_82ee,
    0x78a5_636f,
    0x84c8_7814,
    0x8cc7_0208,
    0x90be_fffa,
    0xa450_6ceb,
    0xbef9_a3f7,
    0xc671_78f2,
];
const INITIAL: [u32; 8] = [
    0x6a09_e667,
    0xbb67_ae85,
    0x3c6e_f372,
    0xa54f_f53a,
    0x510e_527f,
    0x9b05_688c,
    0x1f83_d9ab,
    0x5be0_cd19,
];
const BLOCK: usize = 64;
const WORD: usize = 4;
const LENGTH_BYTES: usize = 8;
const BITS_PER_BYTE: u64 = 8;
const PAD: u8 = 0x80;
const HEX: &[u8; 16] = b"0123456789abcdef";
const NIBBLE: u8 = 4;
const LOW_NIBBLE: u8 = 0x0f;

pub type Digest = [u8; 32];

fn schedule_of(block: &[u8; BLOCK]) -> [u32; 64] {
    let mut schedule = [0u32; 64];
    for (word, bytes) in schedule.iter_mut().zip(block.as_chunks::<WORD>().0) {
        *word = u32::from_be_bytes(*bytes);
    }
    for index in 16..64 {
        let early = schedule[index - 15];
        let late = schedule[index - 2];
        let mixed_early = early.rotate_right(7) ^ early.rotate_right(18) ^ (early >> 3);
        let mixed_late = late.rotate_right(17) ^ late.rotate_right(19) ^ (late >> 10);
        schedule[index] = schedule[index - 16]
            .wrapping_add(mixed_early)
            .wrapping_add(schedule[index - 7])
            .wrapping_add(mixed_late);
    }
    schedule
}

fn compress(state: &mut [u32; 8], block: &[u8; BLOCK]) {
    let [
        mut first,
        mut second,
        mut third,
        mut fourth,
        mut fifth,
        mut sixth,
        mut seventh,
        mut eighth,
    ] = *state;
    for (round, word) in ROUND.iter().zip(schedule_of(block)) {
        let mixed_fifth = fifth.rotate_right(6) ^ fifth.rotate_right(11) ^ fifth.rotate_right(25);
        let choice = (fifth & sixth) ^ (!fifth & seventh);
        let carried = eighth
            .wrapping_add(mixed_fifth)
            .wrapping_add(choice)
            .wrapping_add(*round)
            .wrapping_add(word);
        let mixed_first = first.rotate_right(2) ^ first.rotate_right(13) ^ first.rotate_right(22);
        let majority = (first & second) ^ (first & third) ^ (second & third);
        eighth = seventh;
        seventh = sixth;
        sixth = fifth;
        fifth = fourth.wrapping_add(carried);
        fourth = third;
        third = second;
        second = first;
        first = carried.wrapping_add(mixed_first.wrapping_add(majority));
    }
    let worked = [first, second, third, fourth, fifth, sixth, seventh, eighth];
    for (slot, value) in state.iter_mut().zip(worked) {
        *slot = slot.wrapping_add(value);
    }
}

#[must_use]
pub fn digest(bytes: &[u8]) -> Digest {
    let bits = (bytes.len() as u64).wrapping_mul(BITS_PER_BYTE);
    let (whole, rest) = bytes.as_chunks::<BLOCK>();
    let mut state = INITIAL;
    for block in whole {
        compress(&mut state, block);
    }
    let mut tail = rest.to_vec();
    tail.push(PAD);
    while tail.len() % BLOCK != BLOCK - LENGTH_BYTES {
        tail.push(0);
    }
    tail.extend_from_slice(&bits.to_be_bytes());
    for block in tail.as_chunks::<BLOCK>().0 {
        compress(&mut state, block);
    }
    let mut out: Digest = [0; 32];
    for (chunk, word) in out.as_chunks_mut::<WORD>().0.iter_mut().zip(state) {
        *chunk = word.to_be_bytes();
    }
    out
}

#[must_use]
pub fn hex(digest: &Digest) -> String {
    let mut text = String::with_capacity(digest.len() * 2);
    for byte in digest {
        text.push(char::from(HEX[usize::from(byte >> NIBBLE)]));
        text.push(char::from(HEX[usize::from(byte & LOW_NIBBLE)]));
    }
    text
}

#[cfg(test)]
mod tests {
    use super::{digest, hex};

    fn hashed(bytes: &[u8]) -> String {
        hex(&digest(bytes))
    }

    #[test]
    fn the_empty_message_matches_its_published_digest() {
        assert_eq!(
            hashed(b""),
            "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
        );
    }

    #[test]
    fn a_one_block_message_matches_its_published_digest() {
        assert_eq!(
            hashed(b"abc"),
            "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
        );
    }

    #[test]
    fn a_message_whose_padding_spills_into_a_second_block_matches_its_published_digest() {
        assert_eq!(
            hashed(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
    }

    #[test]
    fn a_million_repeated_bytes_match_their_published_digest() {
        assert_eq!(
            hashed(&vec![b'a'; 1_000_000]),
            "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0"
        );
    }

    #[test]
    fn one_changed_byte_changes_the_digest() {
        assert_ne!(hashed(b"abc"), hashed(b"abd"));
    }
}
