# Browser controller and gateway

**English** | [简体中文](README.zh-CN.md)

## Responsibilities

Serves the operator controller and translates browser requests into robotd IPC. Python owns HTTP, control-session/heartbeat handling, status collection, and request validation; JavaScript owns page interaction. The browser does not generate joint trajectories or run ONNX.

## File structure

| File / directory | Responsibility |
| --- | --- |
| [server.py](server.py) | RPC client, Gateway, snapshots, WebSocket heartbeat, HTTP endpoints |
| [usb_camera.py](usb_camera.py), [media_devices.py](media_devices.py) | USB camera preview and selection of the optional camera, microphone, and speaker module |
| [intercom.py](intercom.py), [android_intercom.py](android_intercom.py) | Board-side audio selection and Android intercom endpoints |
| [assets/index.html](assets/index.html) | Controller layout and navigation elements |
| [assets/app.js](assets/app.js) | Joysticks, buttons, keyboard, input cleanup, and ownership UI |
| [assets/style.css](assets/style.css) | Controller appearance and responsive layout |
| [tests/test_gateway.py](tests/test_gateway.py) | Mocked daemon/gateway regression checks |
| [tests/controls.test.cjs](tests/controls.test.cjs) | Browser interaction checks with mocked networking |
| [requirements.lock](requirements.lock) | Component Python dependency declaration |

## Call and data flow

1. The browser sends accepted interaction requests to server.py; Gateway manages the current page connection and forwards control through `/run/robotd.sock`.
2. robotd status and subscription data are assembled into snapshots for the UI. Shared navigation/address helpers come from deploy.
3. Page handoff goes through the setup service; calibration, rather than the web gateway, is the alternate hardware owner.
4. The preview and intercom prefer the ready `4c4a:4c55` USB module. When it is absent or still enumerating, the preview uses the existing USB camera list and intercom uses the onboard audio. The phone keeps the same MJPEG stream and 16 kHz PCM interface.
5. Intercom playback and robot sound effects share `easyduck_speaker`. On USB, the module's 8 kHz speaker uses a shared software volume. Its setting is saved and reused when the module reconnects.

## Subdirectories

| Directory | Description |
| --- | --- |
| [assets](assets/README.md) | Controller browser assets |

## Boundaries and change notes

- Control ownership is not account authentication. This service listens on port 9527 by default; its APIs require a trusted network.
- The web controller exposes walking/head/posture/pickup controls with current model/state limits; roulade/jumping are rejected. UI labels are currently Chinese, including when reading English documentation.

## Further reading

- [Detailed guide](../docs/en/web-control.md)
- [Documentation index](../docs/en/README.md)
- [Repository maintenance rules](../AGENTS.md)
