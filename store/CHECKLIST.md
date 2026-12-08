# Publishing checklist

Everything Claude could prepare is in this folder. These are the steps only you can do in your
store accounts. The text to paste is in [LISTING.md](LISTING.md).

## Google Play

**1. Signing key: get this right first, it can't be changed later.**
When you create your first release, Play asks about the *app signing key*.
- Choose **Use a different key** → **Export and upload a key from Java keystore**.
- Download the PEPK tool and run the command Play shows, in a terminal on your PC. Use:
  - keystore: `%USERPROFILE%\Claude\Personal\daftar-signing\daftar-release.jks`
  - alias: `daftar`
  - Type the passwords yourself when it asks. They're in `%USERPROFILE%\.gradle\gradle.properties`.
- Upload the zip it makes.
- When it asks for an upload key, use the same keystore.

Why this matters: the Play version and the GitHub version then stay one app, so you can move between them
without uninstalling. If Google makes a new key instead, moving to the Play version means uninstalling,
and that deletes the notes stored on the phone.

**2. Create the app.** Name **Daftar**, default language **English (United Kingdom)**, App, Free.

**3. Store listing.**
- Paste the short and full description from LISTING.md.
- Upload `store/play/icon-512.png` and `store/play/feature-graphic.png`.
- Phone screenshots (at least 2) are **still to do**: the PC was too low on memory to run the Android emulator.
  Ask Claude to take them on the emulator, with made-up notes, after closing other apps.
  Don't use your own phone, because it shows your real notes.

**4. App content.** Work through each item using the answers in LISTING.md:
- privacy policy link
- app access
- ads
- content rating
- target audience
- data safety
- the news, government, health and financial questions

**5. Contact email.** Play shows it publicly. Use any address you're happy to show (a separate one is fine).

**6. Closed test (required for new personal accounts).**
- Testing → Closed testing → create a track.
- Add at least **12 testers** by email (a Google Group or an email list).
- Upload `daftar.aab` and roll it out.
- Testers open the opt-in link, install Daftar, and keep it for **14 days**.
- After that, Play lets you apply for production.

## Microsoft Store

**1. Reserve the name.** Partner Center → Apps and games → New product → **MSIX or PWA app** → reserve **Daftar**.

**2. Copy the identity.** Open Product management → **Product identity**.
- Copy `desktop\store-identity.example.json` to `desktop\store-identity.json`.
- Fill in the three values from that page: Package/Identity/Name, Package/Identity/Publisher (starts `CN=`), and Publisher display name.
- This file stays on your PC and is never uploaded to GitHub.

**3. Build the package.** Run this, or ask Claude to:

```powershell
.\scripts\build-desktop.ps1 -Store
```

It makes `desktop\release\Daftar <version>.appx`.

**4. Fill in the submission**, using LISTING.md:
- pricing: free
- properties: category Productivity, privacy policy link
- age ratings
- packages: upload the .appx
- store listing: **English (United Kingdom)**, with the description and the pictures from `store/screenshots/desktop/`

Partner Center will ask why the app needs **runFullTrust**. The answer is in LISTING.md.

**5. Submit for certification.** It usually takes a few days.

**6. Before installing the Store version on this PC:**
1. In Daftar, Settings → **Export all notes**.
2. Uninstall the current Daftar.
3. Install from the Store. Sync brings your notes back, or restore the backup.
