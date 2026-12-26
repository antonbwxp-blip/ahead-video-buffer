# Ahead – Video Buffer

**0.5.1 · Experimental release candidate** · [MIT license](LICENSE) · [Privacy policy](PRIVACY.md)

The standalone build has not completed browser testing. In a signed-out test, the player stopped supplying video at the one-minute mark. The standard Chrome test did not reach five minutes. See [test results and known issues](TESTING.md) before installing.

An experimental Chrome extension that builds a reserve of playable video on regular YouTube watch pages. Open the toolbar popup to see the time buffered ahead, playback position, loaded endpoint and current resolution. Playback and pausing both work toward a five-minute goal, subject to available bandwidth, Chrome memory limits and the stream.

![Popup in light and dark modes using sample values](preview.png)

## Try the source

1. Use a separate Chrome testing profile with no other copy of Ahead. Extract the source ZIP and choose the **extension** folder through **Load unpacked** on chrome://extensions with developer mode on.
2. Open **Ahead – Video Buffer** from the Extensions menu. Read the disclosure. Choose **Enable on YouTube** and allow site access if you want to proceed. Reload existing YouTube tabs. Pinning the icon is optional.
3. Play a regular recorded video in a visible tab. Let the controls rest for several seconds. Pause after playback starts and keep the video visible to build a head start. Check **Loaded to** in the popup. The reserve can increase in bursts.
4. Move the pointer over the player to use YouTube controls. Use **Alt+B** on the page to suspend or retry for that video. To turn off the extension completely, disable or remove it in Chrome and reload open YouTube tabs.

## Limits and side effects

- The native player seeks forward to request data. This can change YouTube history, resume positions, recommendations and the progress bar. Handing back control can cause a short interruption. Captions may disappear while the second player is active. Use Alt+B for native playback.
- Loading extra media consumes data and RAM. Sustained low bandwidth can drain the reserve. High-bitrate streams can fill Chrome’s available buffer early. This build uses normal Chrome settings and requires no desktop helper.
- No support is promised for Shorts, live streams, embedded players, protected streams, ads or picture-in-picture. Changes to YouTube can break compatibility. Avoid using this for anything that requires accurate watch history.

## How it works

Chrome registers the two packaged scripts after the user grants optional access to www.youtube.com. The main-world script follows the browser’s audio and video SourceBuffers and mirrors data into an in-memory MediaSource. A second playback clock keeps the displayed frame separate from the native loading position. The meter uses the continuous buffered range containing the viewing position. Gaps do not count. The isolated script relays a numeric snapshot to the open popup. No extension server, downloader, telemetry, external library or build step is involved.

See [Privacy](PRIVACY.md) for data handling. This is an independent project, unaffiliated with Google or YouTube.

## Development

Run `node --test test/release.test.cjs` from this directory with Node 22 or newer. Tests use synthetic browser and media objects. See [Testing](TESTING.md) before distributing a build. To package, zip the contents of **extension** with manifest.json at the archive root. Exclude tests and documentation.
