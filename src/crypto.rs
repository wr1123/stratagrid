use std::sync::OnceLock;

use base64::{
    engine::general_purpose::{STANDARD, STANDARD_NO_PAD, URL_SAFE_NO_PAD},
    Engine,
};
use rand::RngCore;
use scrypt::{scrypt, Params};
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

static DUMMY_HASH: OnceLock<String> = OnceLock::new();

fn b64_decode_flex(input: &str) -> Option<Vec<u8>> {
    STANDARD
        .decode(input)
        .or_else(|_| STANDARD_NO_PAD.decode(input))
        .ok()
}

pub fn dummy_hash() -> &'static str {
    DUMMY_HASH.get_or_init(|| hash_password("dummy")).as_str()
}

/// Genera un token URL-safe equivalente a secrets.token_urlsafe(n_bytes).
pub fn random_token(n_bytes: usize) -> String {
    let mut buf = vec![0u8; n_bytes];
    rand::rngs::OsRng.fill_bytes(&mut buf);
    URL_SAFE_NO_PAD.encode(buf)
}

/// Genera un hash compatible 1:1 con app/auth.py:
/// scrypt$16384$8$1$<b64(salt)>$<b64(dk)>
pub fn hash_password(password: &str) -> String {
    let n: u32 = 16384;
    let r: u32 = 8;
    let p: u32 = 1;
    let log_n = n.trailing_zeros() as u8;

    let mut salt = [0u8; 16];
    rand::rngs::OsRng.fill_bytes(&mut salt);

    let params = Params::new(log_n, r, p, 32).expect("parámetros scrypt válidos");
    let mut dk = [0u8; 32];
    scrypt(password.as_bytes(), &salt, &params, &mut dk).expect("cálculo scrypt");

    format!(
        "scrypt${n}${r}${p}${}${}",
        STANDARD.encode(salt),
        STANDARD.encode(dk)
    )
}

/// Verifica contraseñas generadas tanto por Python (v1.x) como por Rust (v2.x).
pub fn verify_password(password: &str, stored: &str) -> bool {
    let parts: Vec<&str> = stored.split('$').collect();
    if parts.len() != 6 || parts[0] != "scrypt" {
        return false;
    }

    let Ok(n) = parts[1].parse::<u32>() else { return false };
    let Ok(r) = parts[2].parse::<u32>() else { return false };
    let Ok(p) = parts[3].parse::<u32>() else { return false };
    if n == 0 || !n.is_power_of_two() {
        return false;
    }
    let log_n = n.trailing_zeros() as u8;

    let Some(salt) = b64_decode_flex(parts[4]) else { return false };
    let Some(expected) = b64_decode_flex(parts[5]) else { return false };

    let Ok(params) = Params::new(log_n, r, p, expected.len()) else { return false };
    let mut calc = vec![0u8; expected.len()];
    if scrypt(password.as_bytes(), &salt, &params, &mut calc).is_err() {
        return false;
    }

    bool::from(calc.as_slice().ct_eq(expected.as_slice()))
}

pub fn token_hash(token: &str) -> String {
    let mut hasher = Sha256::new();
    hasher.update(token.as_bytes());
    hex::encode(hasher.finalize())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn roundtrip_scrypt_v1_format() {
        let h = hash_password("Secr3to!2026");
        assert!(h.starts_with("scrypt$16384$8$1$"));
        assert!(verify_password("Secr3to!2026", &h));
        assert!(!verify_password("incorrecta", &h));
    }
}
