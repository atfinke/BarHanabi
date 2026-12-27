# Bar Hanabi links and discovery

## Public metadata

The active public origin defaults to `https://bar-hanabi.onrender.com`. Set `HANABI_PUBLIC_ORIGIN` to an HTTPS origin without a path to configure canonical links, social images, structured data, robots and the sitemap. `HANABI_SITE_NAME` controls the discovery title prefix and site name. These values come from deployment configuration. Request headers cannot select a metadata host.

## Room invitations

Old `/#room=047` links still resolve the current short code. The new `/join/047/<generation>` links reject a reused code. The generation is public and survives a rematch. A new visitor taps Join before subscribing. A returning browser can resume its remembered seat. A seat preference does not authenticate a player.

Both the table control and the room number in Settings open the system share sheet on supported devices. Canceling leaves the clipboard alone. Browsers without Web Share copy the link.

## Discovery and device checks

The sitemap lists only the home page. Invitations carry noindex and no-referrer. API and event responses carry noindex. Invite markup is generic and does not check whether the room exists. An ordinary GET or HEAD of an invite cannot subscribe to the game. The server sends metadata before JavaScript runs.

After publishing, inspect the home page in Search Console. Submit the canonical sitemap. Save the previous 28 days of impressions, clicks, CTR and average position for the home page, split by device. Compare with the following 28 days on the same property. Record unavailable history as missing. Search engines choose when to crawl and which image to display.
