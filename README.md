# EdgeWARN-Extension
A Chrome extension for EdgeWARN. Every new tab shows a live scene of the weather at your location, or a radar map of it, and National Weather Service alerts reach you in the background with a notification and a tone. The toolbar popup shows the weather at three levels of detail. Built with WXT, React, TypeScript, and Manifest V3.

An early storm notice, off by default, estimates from NOAA storm data whether severe weather will reach you within an hour. It is experimental and not an NWS warning.

It replaces Chrome's new tab page. It covers the United States and its territories, and it checks for alerts only while the browser is open and the computer is awake, so keep Wireless Emergency Alerts or a weather radio as your main source of warnings.

## Install from source

Needs Chrome 116 or later.

1. Run `npm install`, then `npm run build`.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose the `.output/chrome-mv3` folder.
4. Set your location on the settings page that opens. Chrome may ask on the first new tab whether to keep the changed page.

## Development

```sh
npm install      # install deps (also runs `wxt prepare` to generate .wxt types)
npm run dev      # dev mode with HMR; loads the unpacked extension from a browser tab
npm run build    # production build to .output/chrome-mv3/
npm run zip      # production build + zip, ready for the Chrome Web Store
npm run compile  # typecheck
npm test         # unit tests
```

- `entrypoints/background.ts` checks NWS once a minute, saves what it finds, and notifies. The pages only read the saved copy.
- `shared/horizon/` draws the scene. It is the website dashboard's horizon code with a lighter palette, and text that switches between navy and white to suit the sky.
- `shared/alerts.ts` holds the alert rules: each alert notifies once, then again only if NWS upgrades it.
- `shared/widgets/` holds the weather widgets, used by the popup and the new tab. The user's order is saved for each level.
- `entrypoints/newtab/radar/` is the Radar view. It draws one frame from NOAA's public MRMS files; a worker decodes it, and all tabs share one downloaded copy. MapLibre loads only with this view.
- `shared/storm/` is the early storm notice. It converts NOAA ProbSevere storms and NWS warnings for `@edgewarn/web-utils/forecast`, and decides when to notify. Missing or old data shows as unavailable, never as clear.
