# Daftar privacy policy

_Last updated: 8 December 2026_

Daftar is a notes and checklists app for Android and Windows. It is built to keep your notes yours. This page explains, in plain words, what the app does with your information.

## The short version

- Daftar has **no accounts, no ads, no analytics and no tracking.**
- Your notes are stored **on your device.**
- If you turn on sync, your notes go **only to a database server that you set up yourself** (for example a free Turso database). The app's developer cannot see them.
- Locked notes are **encrypted on your device** before they are saved or synced.

## What Daftar stores on your device

- Your notes, checklists, tags, colours and settings, in a database inside the app.
- If you set up sync: your server's address and access token, kept in your device's secure storage (Android Keystore, or Windows' built-in encryption on the PC).
- If you use locked notes with a fingerprint on Android: a key that unlocks them, kept in secure storage and released only after your fingerprint is checked. Daftar never sees your fingerprint; Android handles that.

## What leaves your device, and where it goes

**Sync (optional, off until you set it up).** When you enter your own database address and token, Daftar sends your notes to that server over an encrypted (HTTPS) connection, and reads changes back from it. The server belongs to you. Locked notes are sent already encrypted, so the server only ever holds scrambled text for them. Note titles are not encrypted.

**App updates (Android).** When it opens, the Android app checks Expo's update service (expo.dev) for small app updates. That check sends technical details only: the app version, the platform, the update channel and a random ID created for this install. It does not include your notes or anything that identifies you.

**Calendar (optional, Android).** If you allow calendar access, Daftar reads the calendars on your phone to show events beside your notes, and adds events you create to the calendar you pick. Those events are kept by your phone's calendar (for example Google Calendar), under that calendar's own privacy terms. Daftar does not send calendar data anywhere else.

**Backups and imports.** When you export a backup or import a file, the file goes only where you choose to save it or comes from where you choose to open it. Locked notes stay encrypted inside backups.

Nothing else is sent. Daftar does not collect usage statistics, crash reports, contacts, location, or advertising IDs, and does not sell or share any data.

## Permissions the Android app asks for

- **Internet:** for sync with your own server and for app update checks.
- **Calendar (read and write):** only if you use the calendar features.
- **Fingerprint (biometrics):** to unlock locked notes without typing your passphrase.
- **Vibrate, run at start-up, background work:** so home-screen widgets stay up to date and taps give a small vibration.

## Deleting your data

- Delete notes in the app, then empty the trash.
- Uninstalling Daftar removes everything it stored on that device.
- Data on your sync server is under your control: delete it in your database provider's dashboard.

## Children

Daftar is a general notes app and is not aimed at children. It does not knowingly collect information from anyone.

## Changes

If this policy changes, the new version will be posted here with a new date.

## Questions

Open an issue at [github.com/jacob0786/daftar/issues](https://github.com/jacob0786/daftar/issues).
