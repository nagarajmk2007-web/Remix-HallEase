#include "common.h"
#include "security.h"

#include <ctype.h>
#include <fcntl.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

/* =========================================================================
 * Common String & Buffer Helpers
 * ========================================================================= */

void he_strlcpy(char *dst, const char *src, size_t dst_size) {
    if (!dst || dst_size == 0) return;
    if (!src) {
        dst[0] = '\0';
        return;
    }
    size_t len = strlen(src);
    if (len >= dst_size) len = dst_size - 1;
    memcpy(dst, src, len);
    dst[len] = '\0';
}

void he_trim(char *s) {
    if (!s) return;
    size_t len = strlen(s);
    while (len > 0 && isspace((unsigned char)s[len - 1])) {
        s[--len] = '\0';
    }
    char *start = s;
    while (*start && isspace((unsigned char)*start)) {
        start++;
    }
    if (start != s) {
        memmove(s, start, strlen(start) + 1);
    }
}

void he_strbuf_init(HeStrBuf *sb, size_t initial_cap) {
    sb->cap = initial_cap > 64 ? initial_cap : 256;
    sb->data = (char *)malloc(sb->cap);
    if (sb->data) {
        sb->data[0] = '\0';
    }
    sb->len = 0;
}

void he_strbuf_free(HeStrBuf *sb) {
    if (sb->data) {
        free(sb->data);
        sb->data = NULL;
    }
    sb->len = 0;
    sb->cap = 0;
}

static void he_strbuf_ensure(HeStrBuf *sb, size_t extra) {
    if (!sb->data) return;
    if (sb->len + extra + 1 <= sb->cap) return;
    size_t new_cap = sb->cap * 2;
    while (new_cap < sb->len + extra + 1) {
        new_cap *= 2;
    }
    char *new_data = (char *)realloc(sb->data, new_cap);
    if (new_data) {
        sb->data = new_data;
        sb->cap = new_cap;
    }
}

void he_strbuf_append(HeStrBuf *sb, const char *str) {
    if (!str || !sb->data) return;
    size_t slen = strlen(str);
    he_strbuf_ensure(sb, slen);
    if (sb->len + slen + 1 <= sb->cap) {
        memcpy(sb->data + sb->len, str, slen + 1);
        sb->len += slen;
    }
}

void he_strbuf_appendf(HeStrBuf *sb, const char *fmt, ...) {
    if (!sb->data) return;
    va_list args, args_copy;
    va_start(args, fmt);
    va_copy(args_copy, args);
    int needed = vsnprintf(NULL, 0, fmt, args);
    va_end(args);
    if (needed < 0) {
        va_end(args_copy);
        return;
    }
    he_strbuf_ensure(sb, (size_t)needed);
    if (sb->len + (size_t)needed + 1 <= sb->cap) {
        vsnprintf(sb->data + sb->len, (size_t)needed + 1, fmt, args_copy);
        sb->len += (size_t)needed;
    }
    va_end(args_copy);
}

void he_strbuf_append_json_str(HeStrBuf *sb, const char *str) {
    he_strbuf_append(sb, "\"");
    if (str) {
        for (const unsigned char *p = (const unsigned char *)str; *p; p++) {
            switch (*p) {
                case '"':  he_strbuf_append(sb, "\\\""); break;
                case '\\': he_strbuf_append(sb, "\\\\"); break;
                case '\b': he_strbuf_append(sb, "\\b"); break;
                case '\f': he_strbuf_append(sb, "\\f"); break;
                case '\n': he_strbuf_append(sb, "\\n"); break;
                case '\r': he_strbuf_append(sb, "\\r"); break;
                case '\t': he_strbuf_append(sb, "\\t"); break;
                default:
                    if (*p < 0x20) {
                        he_strbuf_appendf(sb, "\\u%04x", *p);
                    } else {
                        char ch[2] = { (char)*p, '\0' };
                        he_strbuf_append(sb, ch);
                    }
                    break;
            }
        }
    }
    he_strbuf_append(sb, "\"");
}

/* =========================================================================
 * Pure C SHA-256, HMAC-SHA256 & PBKDF2-HMAC-SHA256 Implementation
 * ========================================================================= */

typedef struct {
    uint32_t state[8];
    uint64_t bitlen;
    uint8_t data[64];
    size_t datalen;
} HeSha256Ctx;

static const uint32_t k_sha256[64] = {
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
    0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
    0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
    0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
    0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
    0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
    0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
    0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
};

#define ROTR32(a,b) (((a) >> (b)) | ((a) << (32 - (b))))
#define CH(x,y,z)   (((x) & (y)) ^ (~(x) & (z)))
#define MAJ(x,y,z)  (((x) & (y)) ^ ((x) & (z)) ^ ((y) & (z)))
#define EP0(x)      (ROTR32(x,2) ^ ROTR32(x,13) ^ ROTR32(x,22))
#define EP1(x)      (ROTR32(x,6) ^ ROTR32(x,11) ^ ROTR32(x,25))
#define SIG0(x)     (ROTR32(x,7) ^ ROTR32(x,18) ^ ((x) >> 3))
#define SIG1(x)     (ROTR32(x,17) ^ ROTR32(x,19) ^ ((x) >> 10))

static void sha256_transform(HeSha256Ctx *ctx, const uint8_t data[]) {
    uint32_t m[64], a, b, c, d, e, f, g, h, t1, t2;
    for (int i = 0, j = 0; i < 16; ++i, j += 4) {
        m[i] = ((uint32_t)data[j] << 24) | ((uint32_t)data[j + 1] << 16) |
               ((uint32_t)data[j + 2] << 8) | ((uint32_t)data[j + 3]);
    }
    for (int i = 16; i < 64; ++i) {
        m[i] = SIG1(m[i - 2]) + m[i - 7] + SIG0(m[i - 15]) + m[i - 16];
    }
    a = ctx->state[0]; b = ctx->state[1]; c = ctx->state[2]; d = ctx->state[3];
    e = ctx->state[4]; f = ctx->state[5]; g = ctx->state[6]; h = ctx->state[7];
    for (int i = 0; i < 64; ++i) {
        t1 = h + EP1(e) + CH(e, f, g) + k_sha256[i] + m[i];
        t2 = EP0(a) + MAJ(a, b, c);
        h = g; g = f; f = e; e = d + t1;
        d = c; c = b; b = a; a = t1 + t2;
    }
    ctx->state[0] += a; ctx->state[1] += b; ctx->state[2] += c; ctx->state[3] += d;
    ctx->state[4] += e; ctx->state[5] += f; ctx->state[6] += g; ctx->state[7] += h;
}

static void sha256_init(HeSha256Ctx *ctx) {
    ctx->datalen = 0;
    ctx->bitlen = 0;
    ctx->state[0] = 0x6a09e667; ctx->state[1] = 0xbb67ae85;
    ctx->state[2] = 0x3c6ef372; ctx->state[3] = 0xa54ff53a;
    ctx->state[4] = 0x510e527f; ctx->state[5] = 0x9b05688c;
    ctx->state[6] = 0x1f83d9ab; ctx->state[7] = 0x5be0cd19;
}

static void sha256_update(HeSha256Ctx *ctx, const uint8_t *data, size_t len) {
    for (size_t i = 0; i < len; ++i) {
        ctx->data[ctx->datalen++] = data[i];
        if (ctx->datalen == 64) {
            sha256_transform(ctx, ctx->data);
            ctx->bitlen += 512;
            ctx->datalen = 0;
        }
    }
}

static void sha256_final(HeSha256Ctx *ctx, uint8_t hash[32]) {
    size_t i = ctx->datalen;
    if (ctx->datalen < 56) {
        ctx->data[i++] = 0x80;
        while (i < 56) ctx->data[i++] = 0x00;
    } else {
        ctx->data[i++] = 0x80;
        while (i < 64) ctx->data[i++] = 0x00;
        sha256_transform(ctx, ctx->data);
        memset(ctx->data, 0, 56);
    }
    ctx->bitlen += ctx->datalen * 8;
    ctx->data[63] = (uint8_t)(ctx->bitlen);
    ctx->data[62] = (uint8_t)(ctx->bitlen >> 8);
    ctx->data[61] = (uint8_t)(ctx->bitlen >> 16);
    ctx->data[60] = (uint8_t)(ctx->bitlen >> 24);
    ctx->data[59] = (uint8_t)(ctx->bitlen >> 32);
    ctx->data[58] = (uint8_t)(ctx->bitlen >> 40);
    ctx->data[57] = (uint8_t)(ctx->bitlen >> 48);
    ctx->data[56] = (uint8_t)(ctx->bitlen >> 56);
    sha256_transform(ctx, ctx->data);
    for (int j = 0; j < 8; ++j) {
        hash[j * 4 + 0] = (uint8_t)((ctx->state[j] >> 24) & 0xff);
        hash[j * 4 + 1] = (uint8_t)((ctx->state[j] >> 16) & 0xff);
        hash[j * 4 + 2] = (uint8_t)((ctx->state[j] >> 8) & 0xff);
        hash[j * 4 + 3] = (uint8_t)(ctx->state[j] & 0xff);
    }
}

static void hmac_sha256(const uint8_t *key, size_t key_len,
                        const uint8_t *msg, size_t msg_len,
                        uint8_t out[32]) {
    uint8_t k_pad[64];
    uint8_t tk[32];
    if (key_len > 64) {
        HeSha256Ctx tctx;
        sha256_init(&tctx);
        sha256_update(&tctx, key, key_len);
        sha256_final(&tctx, tk);
        key = tk;
        key_len = 32;
    }

    memset(k_pad, 0x36, 64);
    for (size_t i = 0; i < key_len; ++i) k_pad[i] ^= key[i];

    HeSha256Ctx ctx;
    sha256_init(&ctx);
    sha256_update(&ctx, k_pad, 64);
    sha256_update(&ctx, msg, msg_len);
    uint8_t inner[32];
    sha256_final(&ctx, inner);

    memset(k_pad, 0x5c, 64);
    for (size_t i = 0; i < key_len; ++i) k_pad[i] ^= key[i];

    sha256_init(&ctx);
    sha256_update(&ctx, k_pad, 64);
    sha256_update(&ctx, inner, 32);
    sha256_final(&ctx, out);
}

static void pbkdf2_hmac_sha256(const char *password, size_t pass_len,
                               const uint8_t *salt, size_t salt_len,
                               int iterations, uint8_t out[32]) {
    uint8_t *salt_block = (uint8_t *)malloc(salt_len + 4);
    if (!salt_block) return;
    memcpy(salt_block, salt, salt_len);
    salt_block[salt_len + 0] = 0;
    salt_block[salt_len + 1] = 0;
    salt_block[salt_len + 2] = 0;
    salt_block[salt_len + 3] = 1; /* block index 1 */

    uint8_t u[32], t[32];
    hmac_sha256((const uint8_t *)password, pass_len, salt_block, salt_len + 4, u);
    memcpy(t, u, 32);

    for (int i = 1; i < iterations; ++i) {
        hmac_sha256((const uint8_t *)password, pass_len, u, 32, u);
        for (int j = 0; j < 32; ++j) {
            t[j] ^= u[j];
        }
    }
    memcpy(out, t, 32);
    free(salt_block);
}

static bool read_random_bytes(uint8_t *buf, size_t len) {
    int fd = open("/dev/urandom", O_RDONLY);
    if (fd < 0) return false;
    size_t total = 0;
    while (total < len) {
        ssize_t n = read(fd, buf + total, len - total);
        if (n <= 0) {
            close(fd);
            return false;
        }
        total += (size_t)n;
    }
    close(fd);
    return true;
}

static void bytes_to_hex(const uint8_t *bytes, size_t len, char *hex) {
    static const char digits[] = "0123456789abcdef";
    for (size_t i = 0; i < len; ++i) {
        hex[i * 2]     = digits[(bytes[i] >> 4) & 0xf];
        hex[i * 2 + 1] = digits[bytes[i] & 0xf];
    }
    hex[len * 2] = '\0';
}

static bool hex_to_bytes(const char *hex, uint8_t *bytes, size_t expected_len) {
    if (!hex || strlen(hex) != expected_len * 2) return false;
    for (size_t i = 0; i < expected_len; ++i) {
        char hi = hex[i * 2];
        char lo = hex[i * 2 + 1];
        if (!isxdigit((unsigned char)hi) || !isxdigit((unsigned char)lo)) return false;
        unsigned int v = 0;
        sscanf(hex + i * 2, "%2x", &v);
        bytes[i] = (uint8_t)v;
    }
    return true;
}

bool he_hash_password(const char *password, char *out_hash, size_t out_size) {
    if (!password || !out_hash || out_size < 120) return false;
    uint8_t salt[16];
    if (!read_random_bytes(salt, sizeof(salt))) return false;

    const int iterations = 10000;
    uint8_t dk[32];
    pbkdf2_hmac_sha256(password, strlen(password), salt, sizeof(salt), iterations, dk);

    char salt_hex[33], dk_hex[65];
    bytes_to_hex(salt, sizeof(salt), salt_hex);
    bytes_to_hex(dk, sizeof(dk), dk_hex);

    int written = snprintf(out_hash, out_size, "pbkdf2_sha256$%d$%s$%s", iterations, salt_hex, dk_hex);
    return written > 0 && (size_t)written < out_size;
}

bool he_verify_password(const char *password, const char *stored_hash) {
    if (!password || !stored_hash) return false;
    char copy[HE_MAX_HASH];
    he_strlcpy(copy, stored_hash, sizeof(copy));

    char *algo = strtok(copy, "$");
    char *iter_str = strtok(NULL, "$");
    char *salt_hex = strtok(NULL, "$");
    char *dk_hex = strtok(NULL, "$");
    if (!algo || !iter_str || !salt_hex || !dk_hex) return false;
    if (strcmp(algo, "pbkdf2_sha256") != 0) return false;

    int iterations = atoi(iter_str);
    if (iterations < 1000 || iterations > 500000) return false;

    uint8_t salt[16], expected[32], actual[32];
    if (!hex_to_bytes(salt_hex, salt, sizeof(salt))) return false;
    if (!hex_to_bytes(dk_hex, expected, sizeof(expected))) return false;

    pbkdf2_hmac_sha256(password, strlen(password), salt, sizeof(salt), iterations, actual);

    /* Constant-time comparison */
    uint8_t diff = 0;
    for (size_t i = 0; i < sizeof(expected); ++i) {
        diff |= (uint8_t)(expected[i] ^ actual[i]);
    }
    return diff == 0;
}

bool he_generate_token(char *out_hex, size_t num_bytes) {
    if (!out_hex || num_bytes == 0 || num_bytes > 64) return false;
    uint8_t buf[64];
    if (!read_random_bytes(buf, num_bytes)) return false;
    bytes_to_hex(buf, num_bytes, out_hex);
    return true;
}

bool he_generate_code(const char *prefix, char *out_code, size_t out_size) {
    uint8_t rnd[4];
    if (!read_random_bytes(rnd, sizeof(rnd))) return false;
    uint32_t val = ((uint32_t)rnd[0] << 24) | ((uint32_t)rnd[1] << 16) |
                   ((uint32_t)rnd[2] << 8) | (uint32_t)rnd[3];
    snprintf(out_code, out_size, "%s-%06u", prefix, val % 900000U + 100000U);
    return true;
}

/* =========================================================================
 * Strict Input Validation Helpers
 * ========================================================================= */

bool he_validate_nonempty(const char *s, size_t min_len, size_t max_len) {
    if (!s) return false;
    size_t len = strlen(s);
    if (len < min_len || len > max_len) return false;
    bool has_non_space = false;
    for (size_t i = 0; i < len; ++i) {
        if (!isspace((unsigned char)s[i])) {
            has_non_space = true;
            break;
        }
    }
    return has_non_space;
}

bool he_validate_email(const char *email) {
    if (!email) return false;
    size_t len = strlen(email);
    if (len < 5 || len > 120) return false;
    const char *at = strchr(email, '@');
    if (!at || at == email) return false;
    if (strchr(at + 1, '@') != NULL) return false;
    const char *dot = strchr(at + 1, '.');
    if (!dot || dot == at + 1 || *(dot + 1) == '\0') return false;
    for (size_t i = 0; i < len; ++i) {
        unsigned char c = (unsigned char)email[i];
        if (isspace(c) || c < 0x20) return false;
    }
    return true;
}

static bool is_leap_year(int year) {
    return (year % 4 == 0 && year % 100 != 0) || (year % 400 == 0);
}

bool he_validate_date(const char *date_str) {
    if (!date_str || strlen(date_str) != 10) return false;
    for (int i = 0; i < 10; ++i) {
        if (i == 4 || i == 7) {
            if (date_str[i] != '-') return false;
        } else {
            if (!isdigit((unsigned char)date_str[i])) return false;
        }
    }
    int y = atoi(date_str);
    int m = atoi(date_str + 5);
    int d = atoi(date_str + 8);
    if (y < 2020 || y > 2100 || m < 1 || m > 12 || d < 1) return false;
    static const int mdays[12] = {31,28,31,30,31,30,31,31,30,31,30,31};
    int max_d = mdays[m - 1];
    if (m == 2 && is_leap_year(y)) max_d = 29;
    return d <= max_d;
}

bool he_validate_time(const char *time_str) {
    if (!time_str || strlen(time_str) != 5) return false;
    if (!isdigit((unsigned char)time_str[0]) || !isdigit((unsigned char)time_str[1]) ||
        time_str[2] != ':' ||
        !isdigit((unsigned char)time_str[3]) || !isdigit((unsigned char)time_str[4])) {
        return false;
    }
    int hh = atoi(time_str);
    int mm = atoi(time_str + 3);
    return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

int he_time_to_minutes(const char *time_str) {
    if (!he_validate_time(time_str)) return -1;
    int hh = atoi(time_str);
    int mm = atoi(time_str + 3);
    return hh * 60 + mm;
}
