#!/usr/bin/env bash
# Sounds whose every moment can be calculated: a steady tone that changes its pitch exactly halfway.
set -euo pipefail
out="$1"; mkdir -p "$out"
tone() { # name codec-args rate channels seconds first second
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i "aevalsrc='0.3*sin(2*PI*$5*t)*lt(t,$4/2)+0.3*sin(2*PI*$6*t)*gte(t,$4/2)':s=$2:d=$4" -ac "$3" ${@:7} "$out/$1"
}
tone a.mp3 44100 2 180 440 660 -c:a libmp3lame -b:a 192k
tone b.m4a 48000 2 200 880 1100 -c:a aac -b:a 192k
tone c.wav 22050 1 60 1320 1540 -c:a pcm_s16le
tone d.flac 44100 2 60 550 770 -c:a flac
tone e.wav 44100 2 0.4 2000 2000 -c:a pcm_s16le
tone f.wav 44100 2 10 300 500 -c:a pcm_s16le
tone long1.mp3 44100 2 240 440 660 -c:a libmp3lame -b:a 192k
tone long2.mp3 44100 2 240 880 1100 -c:a libmp3lame -b:a 192k
tone long3.m4a 44100 2 240 550 770 -c:a aac -b:a 192k
ls -l "$out"
