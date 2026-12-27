# Bar Hanabi links and discovery

## Public metadata

The production origin is `https://hanabi.andrewfinke.com`. The Worker uses the configured `PUBLIC_ORIGIN` for canonical links, social images, structured data, robots and the sitemap.

## Room invitations

Invitations use `/join/047/<generation>` to reject a reused code. Players can also type a three-digit code in the lobby. The generation is public and survives a rematch. A new visitor taps Join before subscribing. A returning browser can resume its remembered seat. A host-only HttpOnly cookie authenticates the seat. Never put it in a URL.

Both the table control and the room number in Settings open the system share sheet on supported devices. Canceling leaves the clipboard alone. Browsers without Web Share copy the link.

The creator takes seat A and a new joiner takes B. Use two independent browser profiles to test both seats locally.

## Messages preview audit

[Apple TN3156](https://developer.apple.com/documentation/technotes/tn3156-create-rich-previews-for-messages) recommends a graphical image, a short caption in `og:title` and branding in `og:site_name`. Apple publishes no guaranteed safe area for text within the image. The current 1200 × 630 banner and 180 × 180 touch icon exceed the recommended minimums of 900 pixels wide and 108 pixels square. The invite HTML is about 20 KB and its image is under 660 KB, within the 1 MB page and 10 MB resource budgets.

The homepage and invitations share the moonlit lake artwork and the browser title “Bar Hanabi”. The homepage link caption is “Bar Hanabi · Play Hanabi online for two” and invitations use “Join my game”. The name sits about 120 pixels above the lower edge of the artwork. Its letters are about 22 pixels high at a display width of 320 CSS pixels. The full name fits the centered square and 2.4∶1 crops tested locally. Confirm the preview with a fresh link on a physical device.

## Discovery and device checks

The sitemap lists only the home page. Invitations carry noindex and no-referrer. API and event responses carry noindex. Invite markup is generic and does not check whether the room exists. An ordinary GET or HEAD of an invite cannot subscribe to the game. The server sends metadata before JavaScript runs.

After publishing, inspect the home page in Search Console. Submit the canonical sitemap. Save the previous 28 days of impressions, clicks, CTR and average position for the home page, split by device. Compare with the following 28 days on the same property. Record unavailable history as missing. Search engines choose when to crawl and which image to display.

Check both captions and the shared image in social preview tools. Send the homepage, two different invitations and an expired invitation in Messages. Verify each destination and confirm that a preview alone changes no seat. Check native share, cancel and Copy Link on iOS, macOS and Android.

## Home Screen checks

A cold launch opens the lobby. Reopening a link or entering a code restores the remembered seat in the same room. An existing session reconnects on return from the background. Seats, preferences and installations are tied to the origin.

On an iPhone, compare Safari and the installed app. Check safe areas, VoiceOver, zoom, long press, the keyboard, backgrounding, force quit, updates and server restarts. The app needs a network connection.
