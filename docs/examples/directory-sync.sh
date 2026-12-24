#!/usr/bin/env bash
# A stand-in sync command. It reads teams from a made-up directory and hands them to slideworks-directory-sync, which
# makes SlideWorks match. Change the address and the jq filter to suit your own directory. See docs/directory-sync.md.
#
# The made-up directory answers:
#   {"teams": [{"key": "t-1", "title": "Design", "members": [{"email": "sam@example.com"}]}]}
#
# Options given to this script, such as --force, are passed on to the sync.
set -euo pipefail

# Fetched whole before anything else runs, so a failed request never reaches the sync.
teams=$(curl -fsS --max-time 120 https://directory.example/teams)

jq '{groups: [.teams[] | {id: .key, name: .title, emails: [.members[].email]}]}' <<<"$teams" \
  | slideworks-directory-sync "$@"
