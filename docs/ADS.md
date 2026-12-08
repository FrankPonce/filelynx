# Ads

## Perch Ads (live)

The workspace sidebar shows a Perch Ads space (235×120, the full sidebar width, no card): `perchads.workspaceSidebar` in
[`ads.config.json`](../ads.config.json). Perch's embed sets no cookies and does not track, so no
consent message is needed. The workspace build allows exactly `www.perchads.com` (script and API)
and `*.perchads.com` (ad images) in its CSP. Remove the id to turn it off. `perchads.workspaceHome` takes a second space (a 728×60 banner, a slim sticky bar) for the foot of Home; empty, Home keeps its house promotion. A Perch space takes the
sidebar even when AdSense is on.

Perch spaces can *auto-accept* ads (an advertiser's ad goes live within minutes, unreviewed). Turn on
manual review in the Perch dashboard to approve each ad before it shows.

# Google AdSense

Ads run on **filelynx.app** (an inline slot on guide pages) and in the **workspace sidebar**.
Everything is built but **off** until AdSense approves the site. One file controls it:
[`ads.config.json`](../ads.config.json).

## Already live

- `<meta name="google-adsense-account" content="ca-pub-6209562676644579">` on every public page.
- `https://filelynx.app/ads.txt`.

Neither loads any Google code, so no consent message is needed yet.

## Switching on (after approval)

1. **AdSense → Privacy & messaging → European regulations**: create the consent message for
   filelynx.app (covers work.filelynx.app). Choose *Consent* and *Manage options* (and *Do not
   consent* so both choices are one click). Dark colours to match: background `#0a0a0a`,
   text `#ffffff`, buttons outlined white. Publish it. Our CSS adds the acrylic glass on top
   (`.fc-consent-root` rules in `apps/web/src/styles/site.css` and `apps/workspace/src/styles.css`).
2. **AdSense → Ads → By ad unit**: create two *Display* units, e.g. “Site inline” (responsive)
   and “Workspace sidebar” (square). Copy each `data-ad-slot` id.
3. In `ads.config.json`: set `"provider": "adsense"` and paste the ids into `slots.siteInline`
   and `slots.workspaceSidebar`.
4. `pnpm verify`, then deploy both apps. The builds add Google's script, widen each origin's CSP
   for Google's domains only (`scripts/ads.mjs`), and switch the privacy notice, claims and
   “Privacy and cookie settings” links to their ads-on wording.
5. Open both sites from an EU connection in a private window: the consent message appears,
   ads load after a choice, and “Privacy and cookie settings” reopens it.

## Switching off

Set `"provider": "off"`, rebuild, deploy. Headers return to strict same-origin.
