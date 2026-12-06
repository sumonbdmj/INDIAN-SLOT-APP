#!/bin/bash
# Copies the extension's files (unchanged) into the app. Run from the app folder after a new extension version: tools/make_assets.sh /path/to/extension
SRC="${1:-../IS47}"; A=app/src/main/assets
rm -rf $A; mkdir -p $A/ext/icons; cp tools/shim.js $A/shim.js
for f in manifest.json config.js storage.js voice.js device.js license.js pdftools.js profiles.js dom.js otp.js login.js upload.js booking.js panel.js content.js dgepay.js netwatch.js early.js background.js panel.html panel.css; do cp "$SRC/$f" $A/ext/$f; done
cp "$SRC"/icons/* $A/ext/icons/
