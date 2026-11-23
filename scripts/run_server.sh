#!/bin/sh
set -e
make all
./node_modules/.bin/vite build
exec ./build/hallease_server --webroot dist "$@"
