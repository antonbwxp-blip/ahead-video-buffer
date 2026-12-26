# Test plan for version 0.5.1

## Evidence and scope

### Standalone 0.5.1 candidate

In a fresh signed-out headless Chrome profile using normal media limits, a test harness loaded the main playback script directly on a public 2160p60 video. While paused at 10.5 seconds, the continuous buffer reached 51.2 seconds, giving about 41 seconds of reserve. K resumed playback from that position and the loaded endpoint then advanced to 60 seconds. The stream stopped advancing and became unavailable. A separate 1080p test also stopped at 60 seconds. A control run in a separate fresh, signed-out headless Chrome profile without Ahead selected 720p automatically. It also stopped receiving data at 60 seconds, and YouTube then displayed a playback error. This suggests a limitation of the test environment or stream. Since playback quality differed, we cannot isolate the cause. Do not rely on this build for uninterrupted playback.

This test exercised the playback script. Chrome's permission dialog, script registration, toolbar integration and full-session reliability need separate validation in the installed standalone extension. Seven automated tests cover local behavior with simulated browser objects.

### Earlier Windows prototype

The Windows prototype with larger Chrome buffer limits demonstrated a rolling reserve near five minutes during 4K playback. In a separate paused run the viewing clock held at 1:47 while the 2160p reserve grew from 23 seconds to 91 seconds, then resumed from 1:47. These observations describe the prototype. The portable release uses standard browser limits, new optional permission handling, and capacity recovery. The listing graphics show the actual popup layout rendered with example data.

The automated tests simulate permission grants, script registration, popup values, paused refills, gaps and memory pressure. These are unit tests. Complete the following checks in a fresh Chrome profile before submission.

## Browser checks

- Install the unpacked extension in a fresh profile. Declining site access should leave scripts unregistered. After enabling, check both scripts register, survive a restart and work after refreshing an existing watch page. Verify revocation and removal with refreshed tabs.
- At 1080p and 2160p, test starting from YouTube home and from a direct link. Compare playback, pause for 60 seconds and resume. Confirm that the viewed frame stays fixed while paused and the loaded endpoint advances when bandwidth allows. Check changes in quality, local controls, keyboard pause, seeking, end of video, fullscreen and returning from another tab.
- Keep playing past the target. Confirm refill restarts as the lead drops. When Chrome reaches a limit, verify the reserve remains playable or falls back to native playback. Check CPU, memory and network use on a long video.
- Verify captions, ads and transitions, livestreams, protected videos, Shorts, picture-in-picture and unrelated sites. Check that unsupported cases yield to YouTube. Watch for lost captions, double audio, inaccurate resume points and stuck frames.
- Check popup light and dark modes, high contrast, screen-reader labels and keyboard focus. Inspect the extension error list and verify the extension makes no external analytics or localhost requests. Repeat after updating Chrome.
