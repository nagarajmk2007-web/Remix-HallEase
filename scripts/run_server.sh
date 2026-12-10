#!/bin/sh
set -e

if [ ! -x build/hallease_server ] || [ -n "$(find backend/src backend/include -type f -newer build/hallease_server 2>/dev/null)" ]; then
  make -j4 all
fi

if [ ! -f dist/index.html ] || [ -n "$(find src index.html vite.config.ts -type f -newer dist/index.html 2>/dev/null)" ]; then
  ./node_modules/.bin/vite build
fi

exec ./build/hallease_server --webroot dist "$@"
