# Bar Hanabi links and discovery

## Public metadata

The active public origin defaults to `https://bar-hanabi.onrender.com`. Set `HANABI_PUBLIC_ORIGIN` to an HTTPS origin without a path to configure canonical links, social images, structured data, robots and the sitemap. `HANABI_SITE_NAME` controls the discovery title prefix and site name. These values come from deployment configuration. Request headers cannot select a metadata host.

## Room invitations

Old `/#room=047` links still resolve the current short code. The new `/join/047/<generation>` links reject a reused code. The generation is public and survives a rematch. A new visitor taps Join before subscribing. A returning browser can resume its remembered seat. A seat preference does not authenticate a player.

Both the table control and the room number in Settings open the system share sheet on supported devices. Canceling leaves the clipboard alone. Browsers without Web Share copy the link.

The creator takes seat A and a new joiner takes B. To test both sides, open the lobby or a room with `?debug=true`. Switch in Settings or double-tap the turn label. Reloading restores the remembered seat. Share and Copy Link omit the flag.

## Messages preview audit

[Apple TN3156](https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages) recommends a graphical image, a short caption in `og:title` and branding in `og:site_name`. Apple publishes no guaranteed safe area for text within the image. The current 1200 × 630 banner and 180 × 180 touch icon exceed the recommended minimums of 900 pixels wide and 108 pixels square. The invite HTML is about 20 KB and its image is under 660 KB, within the 1 MB page and 10 MB resource budgets.

The invite keeps “Bar Hanabi” on the artwork and uses “Join my game” as the link caption. The name sits about 120 pixels above the lower edge. Its letters are about 22 pixels high at a display width of 320 CSS pixels. The full name fits the centered square and 2.4∶1 crops tested locally. Confirm the preview with a fresh link on a physical device.

## Discovery and device checks

The sitemap lists only the home page. Invitations carry noindex and no-referrer. API and event responses carry noindex. Invite markup is generic and does not check whether the room exists. An ordinary GET or HEAD of an invite cannot subscribe to the game. The server sends metadata before JavaScript runs.

After publishing, inspect the home page in Search Console. Submit the canonical sitemap. Save the previous 28 days of impressions, clicks, CTR and average position for the home page, split by device. Compare with the following 28 days on the same property. Record unavailable history as missing. Search engines choose when to crawl and which image to display.

Check both PNGs in social preview tools. Send the homepage, two different invitations and an expired invitation in Messages. Verify each destination and confirm that a preview alone changes no seat. Check native share, cancel and Copy Link on iOS, macOS and Android.

## Home Screen checks

A cold launch opens the lobby. Reopening a link or entering a code restores the remembered seat in the same room. An existing session reconnects on return from the background. Seats, preferences and installations are tied to the origin.

On an iPhone, compare Safari and the installed app. Check safe areas, VoiceOver, zoom, long press, the keyboard, backgrounding, force quit, updates and server restarts. The app needs a network connection.
