CC      := gcc
CFLAGS  := -std=c11 -O2 -D_POSIX_C_SOURCE=200809L -DMG_MAX_RECV_SIZE=67108864UL -Ibackend/include -Ibackend/vendor
WARN    := -Wall -Wextra -Werror
VWARN   := -Wno-unused-parameter -Wno-sign-compare
LDFLAGS := -lpthread -ldl -lm

APP_SRCS := backend/src/security.c \
            backend/src/db.c \
            backend/src/users.c \
            backend/src/halls.c \
            backend/src/bookings.c \
            backend/src/maintenance.c \
            backend/src/admin.c \
            backend/src/owners.c \
            backend/src/reviews.c

APP_OBJS := $(patsubst backend/src/%.c,build/%.o,$(APP_SRCS))
MAIN_OBJ := build/main.o
VENDOR_OBJS := build/sqlite3.o build/mongoose.o

TARGET := build/hallease_server
TEST_BIN := build/test_suite

.PHONY: all clean lint test

all: $(TARGET)

build:
	@mkdir -p build data/uploads/halls

build/sqlite3.o: backend/vendor/sqlite3.c | build
	$(CC) -O0 -DSQLITE_THREADSAFE=1 -c $< -o $@

build/mongoose.o: backend/vendor/mongoose.c | build
	$(CC) -std=gnu11 -O1 -DMG_MAX_RECV_SIZE=67108864UL -Ibackend/include -Ibackend/vendor $(VWARN) -c $< -o $@

HEADERS := $(wildcard backend/include/*.h)

build/%.o: backend/src/%.c $(HEADERS) | build
	$(CC) $(CFLAGS) $(WARN) -c $< -o $@

$(TARGET): $(APP_OBJS) $(MAIN_OBJ) $(VENDOR_OBJS)
	$(CC) $^ -o $@ $(LDFLAGS)

$(TEST_BIN): $(APP_OBJS) build/sqlite3.o tests/test_suite.c $(HEADERS) | build
	$(CC) $(CFLAGS) $(WARN) tests/test_suite.c $(APP_OBJS) build/sqlite3.o -o $@ $(LDFLAGS)

test: $(TEST_BIN)
	./$(TEST_BIN)

lint:
	$(CC) $(CFLAGS) $(WARN) -fsyntax-only $(APP_SRCS) backend/src/main.c tests/test_suite.c

clean:
	rm -rf build/*.o $(TARGET) $(TEST_BIN)
