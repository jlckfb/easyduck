"""Identify the optional USB camera, microphone and speaker as one device."""
from dataclasses import dataclass
from pathlib import Path


SYS = Path('/sys')
DEV = Path('/dev')
MODULE_ID = ('4c4a', '4c55')
# If two identical composite devices are attached, prefer the verified module port.
MODULE_PORT = '3-1'


def _value(path):
    try:
        return path.read_text().strip()
    except OSError:
        return ''


def usb_parent(node):
    try:
        return (node / 'device').resolve(strict=True).parent
    except OSError:
        return None


def uvc_nodes():
    for node in sorted((SYS / 'class/video4linux').glob('video*')):
        driver = node / 'device/driver'
        if driver.exists() and driver.resolve().name == 'uvcvideo':
            yield node


def _module_port():
    ports = []
    for node in (SYS / 'bus/usb/devices').glob('*'):
        if (_value(node / 'idVendor'), _value(node / 'idProduct')) != MODULE_ID:
            continue
        port = node.resolve()
        # A camera-only device may share the VID/PID. Check its interface class.
        if any(_value(interface) == '01' for interface in port.glob(f'{node.name}:*/bInterfaceClass')):
            ports.append(port)
    if len(ports) == 1:
        return ports[0]
    return next((port for port in ports if port.name == MODULE_PORT), None)


@dataclass(frozen=True)
class UsbMedia:
    port: Path
    camera: Path
    card: int

    @property
    def pcm(self):
        # The USB module runs at 8 kHz. ALSA plug keeps the phone protocol at 16 kHz.
        return f'plughw:{self.card},0'

    def audio_present(self):
        return (usb_parent(SYS / 'class/sound' / f'card{self.card}') == self.port
                and (DEV / 'snd' / f'pcmC{self.card}D0c').exists()
                and (DEV / 'snd' / f'pcmC{self.card}D0p').exists())


def usb_media():
    """Return the ready module and its reserved port, even if a node is still missing."""
    port = _module_port()
    if port is None:
        return None, None
    for node in uvc_nodes():
        camera = DEV / node.name
        if usb_parent(node) != port or _value(node / 'index') != '0' or not camera.exists():
            continue
        for card in (SYS / 'class/sound').glob('card[0-9]*'):
            media = UsbMedia(port, camera, int(card.name.removeprefix('card')))
            if media.audio_present():
                return media, port
        break
    return None, port


def camera_devices():
    media, reserved_port = usb_media()
    if media is not None:
        yield media.camera
    for node in uvc_nodes():
        if reserved_port is None or usb_parent(node) != reserved_port:
            yield DEV / node.name
