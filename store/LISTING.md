# Store listings for Daftar

Text and answers to paste into Google Play Console and Microsoft Partner Center.
Privacy policy link for both: https://github.com/jacob0786/daftar/blob/main/PRIVACY.md

## Shared text

**App name:** Daftar

**Short description** (Play allows 80 characters; this is 75):
Private notes and checklists with locked notes, a calendar and Hijri dates.

**Full description:**

Daftar is a calm, private notebook for your notes and checklists. No account, no ads, no tracking. Your notes stay on your device, and if you want them on more than one device, Daftar syncs through a free database that you own.

NOTES AND CHECKLISTS
• Notes and checklists laid out like a timetable, each with a date and a colour band
• Drag to reorder checklist items, and see each list's progress at a glance
• Nine colours you can name, plus tags, pinning, archive and trash
• Optional formatting: headings, bold, lists, quotes and highlight

LOCKED NOTES
• Lock any note with a passphrase. It is encrypted with AES-256 on your device before it is saved or synced
• Unlock with your fingerprint day to day (Android)
• Locked notes lock themselves again after a minute away

CALENDAR AND DATES
• A month calendar of your dated notes
• Add events with reminders to your phone's calendar
• Hijri dates alongside the usual ones, adjustable to match your local moon sighting

ARABIC AND ENGLISH
• Arabic and English side by side, with right-to-left text handled per note and per line

SYNC THAT STAYS YOURS
• Sync between your phone and PC through your own free Turso database, or any libSQL server
• If a note changes on two devices while apart, Daftar keeps both versions, so no work is lost

MORE
• Home screen widgets for pinned notes and single lists (Android)
• Light and dark themes, colour themes, text size, row height and list styles
• Export everything to one backup file and restore it anywhere
• Import your notes from ColorNote

Daftar is open source: github.com/jacob0786/daftar

## Google Play Console

**Category:** Productivity
**Tags:** Notes, To-do list, Calendar
**Contact email:** required. Use an address you're happy to show publicly.
**Website:** https://github.com/jacob0786/daftar

**Graphics** (in `store/play/`):
- App icon: `icon-512.png` (512 × 512)
- Feature graphic: `feature-graphic.png` (1024 × 500)
- Phone screenshots: still to take, at 1080 × 2160 (Play rejects anything taller than 2:1)

**App access:** All functionality is available without special access (no login).
**Ads:** No ads.
**Target audience:** 18 and over (a general notes app, not made for children).
**Content rating questionnaire:** Category "Utility, productivity, communication or other". Answer **No** to everything: no violence, sexual content, profanity, drugs, gambling, no sharing of user content with other people, no location sharing, no digital purchases.
**News app:** No. **Government app:** No. **Health app:** No. **Financial features:** None.

**Data safety** (suggested answers, on the careful side):
- Does your app collect or share any of the required user data types? **Yes**
- Is all user data encrypted in transit? **Yes**
- Do you provide a way for users to request that their data is deleted? **Yes** (they delete notes in the app, or the data on their own server)
- Data types collected:
  - **App activity → Other user-generated content** (notes, only when the user turns on sync to their own server). Collected, not shared. **Optional.** Purpose: App functionality.
  - **Device or other IDs** (the update check sends a random install ID, with the app version, to Expo's update service). Collected, not shared. Required. Purpose: App functionality.
- Nothing is shared with third parties.

**Foreground service** (if Play Console asks): the app itself starts none. The declaration comes from Android's WorkManager library, which keeps home-screen widgets up to date. Choose "data sync" only if a type is required, and say "Short background work to refresh home-screen widgets."

**Permissions questions:** The calendar permission needs no special form. If asked why it's used: "To show the user's calendar events beside their notes and to add events the user creates."

**Releases:** Upload `daftar.aab` to the **Closed testing** track first (12 testers for 14 days are needed before production on a new personal account).

## Microsoft Partner Center

**Listing language:** English (United Kingdom). The package says en-GB, so the listing must be in that language.
**Category:** Productivity
**Privacy policy URL:** as above
**Website:** https://github.com/jacob0786/daftar
**Support contact:** https://github.com/jacob0786/daftar/issues
**Screenshots:** in `store/screenshots/desktop/` (at least one is required)
**Store logos:** optional. The package already carries its tiles.
**Age rating questionnaire:** Answer **No** to every content question. The app has no user interaction with others, no location sharing and no purchases.
**Pricing:** Free. **Markets:** all.
**Package:** `desktop/release/Daftar <version>.appx`, built with `.\scripts\build-desktop.ps1 -Store`.
**Restricted capability (runFullTrust), if asked why:** "Daftar is a desktop (Electron) app packaged as MSIX. It needs full trust to run as a normal Windows desktop program. It does not use elevated rights."
**Notes for certification** (optional box): "Works fully offline. Sync is optional and uses the user's own libSQL/Turso database; no account is needed to test."
