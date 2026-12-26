#!/usr/bin/env bash
# Yerel doğrulama: örnek veriyle derleme + admin formu testi (gerçek veritabanına dokunmaz)
set -e
cd "$(dirname "$0")/.."
SEO_DATA_FILE=test/seed.json node build-seo.js
python3 test/test_admin_seo.py
python3 test/test_storefront_price.py
python3 test/test_about_video.py
rm -rf dist seo-report.json
