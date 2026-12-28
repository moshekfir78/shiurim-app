#!/bin/sh
# Daily update on GitHub Actions: all importers (each failure is tolerated), then build.py.
# Spotify shows collected with a browser (spotify_avraham.py) are static data and are not re-run.
cd "$(dirname "$0")"
run() { echo "::group::$*"; timeout "${T:-1800}" "$@" || echo "::warning::failed: $*"; echo "::endgroup::"; }
run python3 importers/haravhendler.py update --content
run python3 importers/podcast.py
run python3 importers/kby.py
run python3 importers/spotify.py
T=3600 run python3 importers/etzion.py
T=3600 run python3 importers/ostlv.py
T=5400 run python3 importers/youtube.py
T=2400 run python3 importers/elsamet.py
run python3 importers/shalomrosenberg.py
T=2400 run python3 importers/ybm.py samet spiegelman medan
T=3600 run python3 importers/hatanakh.py
T=3600 run python3 importers/siach.py
T=3600 run python3 importers/bac.py   # בית אבי חי study series (YouTube playlists)
T=3600 run python3 importers/institutions.py   # 8 Jewish-study institutions (YouTube playlists)
T=3600 run python3 importers/texts.py      # written shiurim (articles / VBM text / PDFs) for the same rabbis
run python3 importers/yelonmoreh.py   # yelonmoreh.co.il audio of R' David Amitai
run python3 importers/sketches.py
python3 build.py
