#ifndef HALLEASE_SECURITY_H
#define HALLEASE_SECURITY_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

/* Secure password hashing using PBKDF2-HMAC-SHA256 with random 16-byte salt */
bool he_hash_password(const char *password, char *out_hash, size_t out_size);
bool he_verify_password(const char *password, const char *stored_hash);

/* Cryptographically random hex token generation via /dev/urandom */
bool he_generate_token(char *out_hex, size_t num_bytes);
bool he_generate_code(const char *prefix, char *out_code, size_t out_size);

/* Input validation helpers */
bool he_validate_email(const char *email);
bool he_validate_date(const char *date_str); /* YYYY-MM-DD */
bool he_validate_time(const char *time_str); /* HH:MM */
bool he_validate_nonempty(const char *s, size_t min_len, size_t max_len);
int he_time_to_minutes(const char *time_str);

#endif /* HALLEASE_SECURITY_H */
