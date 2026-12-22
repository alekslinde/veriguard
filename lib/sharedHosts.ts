// SPDX-FileCopyrightText: 2026 Aleksandr Linde
// SPDX-License-Identifier: AGPL-3.0-or-later

// Hosts that serve files for anyone who signs up.
//
// URLhaus lists malicious URLs, and the blocklist keeps only their hostnames.
// That is right for a host an attacker owns and wrong for one they borrowed:
// one bad file on github.com would put every link to github.com on the list.
// For these hosts the name says nothing about the file, so they are left out
// and the rest of the rules judge the link.
//
// Exact names only. A per-customer subdomain — evil.github.io, a named storage
// bucket — belongs to whoever registered it, and stays listed.
const SHARED_HOSTS: ReadonlySet<string> = new Set([
  "github.com", "www.github.com", "raw.githubusercontent.com", "gist.githubusercontent.com",
  "objects.githubusercontent.com", "release-assets.githubusercontent.com",
  "user-images.githubusercontent.com", "codeload.github.com", "gist.github.com",
  "gitlab.com", "bitbucket.org", "codeberg.org", "sourceforge.net", "downloads.sourceforge.net",
  "google.com", "www.google.com", "drive.google.com", "docs.google.com", "sites.google.com",
  "drive.usercontent.google.com", "storage.googleapis.com", "firebasestorage.googleapis.com",
  "dropbox.com", "www.dropbox.com", "dl.dropboxusercontent.com",
  "onedrive.live.com", "1drv.ms", "s3.amazonaws.com",
  "www.box.com", "app.box.com", "www.mediafire.com", "mediafire.com", "mega.nz", "wetransfer.com",
  "cdn.discordapp.com", "media.discordapp.net", "discord.com", "t.me", "telegra.ph",
  "archive.org", "web.archive.org", "pastebin.com", "www.icloud.com", "www.notion.so",
  "cdn.jsdelivr.net", "unpkg.com", "registry.npmjs.org", "files.pythonhosted.org",
]);

/** Whether a hostname is shared by many unrelated owners, so says nothing about one link. */
export function isSharedHost(hostname: string): boolean {
  return SHARED_HOSTS.has(hostname.toLowerCase());
}
