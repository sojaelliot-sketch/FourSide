#!/bin/sh
# Daily off-server copy of the Fourside database. Run from cron as the volta user, e.g.
#   15 4 * * * /home/volta/volta-web/deploy/backup.sh
# The server already keeps rolling copies in data/backups; this sends one somewhere else too.
# Needs rclone set up with a remote called "offsite" (Cloudflare R2, Backblaze, Google Drive...).
set -e
cd "$(dirname "$0")/.."
STAMP=$(date -u +%Y-%m-%d)
mkdir -p /tmp/volta-backup
tar -czf "/tmp/volta-backup/volta-$STAMP.tar.gz" --exclude='data/backups' data
rclone copy "/tmp/volta-backup/volta-$STAMP.tar.gz" offsite:volta-backups/
rclone delete --min-age 30d offsite:volta-backups/
rm -f "/tmp/volta-backup/volta-$STAMP.tar.gz"
