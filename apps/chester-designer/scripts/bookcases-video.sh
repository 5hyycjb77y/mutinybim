#!/bin/zsh
# Assemble the bookcase animation frames (from bookcases-driver.js) into MP4s and phone GIFs.
#   zsh apps/chester-designer/scripts/bookcases-video.sh <frames dir> <out dir>
# Per option: <key>-inside/ and <key>-plan/ side by side, 12 fps (H.264, yuv420p, ~5.4 s) + a 640-wide GIF of the inside
# view; plus a reel of all four options (inside view, every other frame, ~13 s).
set -e
bcname() { case $1 in A2) print A-v2;; V3A) print A-v3a;; V3B) print A-v3b;; *) print $1;; esac }
F=${1:?frames dir}; O=${2:?out dir}; FF=/opt/homebrew/bin/ffmpeg
mkdir -p $O
for k in ${=BC_KEYS:-1 A B C}; do  # BC_KEYS=A2 for proof v2 (files named bookcases-option-A-v2*)
  [[ -d $F/$k-inside && -d $F/$k-plan ]] || { echo "skip $k (no frames)"; continue; }
  $FF -loglevel error -y -framerate 12 -i $F/$k-inside/f%03d.jpg -framerate 12 -i $F/$k-plan/f%03d.jpg \
    -filter_complex "[0][1]hstack=inputs=2,scale=1920:-2:out_range=tv,format=yuv420p" -c:v libx264 -pix_fmt yuv420p -crf 20 -movflags +faststart $O/bookcases-option-$(bcname $k).mp4
  $FF -loglevel error -y -framerate 10 -i $F/$k-inside/f%03d.jpg \
    -vf "scale=640:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" -loop 0 $O/bookcases-option-$(bcname $k).gif
  echo "$O/bookcases-option-$(bcname $k).mp4 + .gif"
done
# The reel: every other inside frame of each option, in order 1, A, B, C (skipped when BC_KEYS is set).
[[ -n $BC_KEYS ]] && exit 0
R=$(mktemp -d); n=0
for k in 1 A B C; do for f in $F/$k-inside/f*.jpg(N); do i=${${f:t:r}#f}; (( 10#$i % 2 == 0 )) || continue; cp $f $R/r$(printf %04d $n).jpg; n=$((n+1)); done; done
if (( n > 0 )); then
  $FF -loglevel error -y -framerate 10 -i $R/r%04d.jpg -vf "scale=1280:-2:out_range=tv,format=yuv420p" -c:v libx264 -pix_fmt yuv420p -crf 21 -movflags +faststart $O/bookcases-all-options.mp4
  $FF -loglevel error -y -framerate 10 -i $R/r%04d.jpg -vf "scale=480:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" -loop 0 $O/bookcases-all-options.gif
  echo "$O/bookcases-all-options.mp4 + .gif ($n frames)"
fi
rm -rf $R
