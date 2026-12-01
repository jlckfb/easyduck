"""Publish the selected USB speaker as a volatile ALSA playback override."""

import fcntl
import os
from pathlib import Path
import sys
import tempfile


ROUTE = Path('/run/easyduck-usb-audio/speaker.conf')


def refresh():
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'xgoduck-web'))
    from media_devices import usb_media
    from usb_speaker import prepare_usb_speaker

    ROUTE.parent.mkdir(mode=0o755, parents=True, exist_ok=True)
    with (ROUTE.parent / 'speaker.lock').open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        media, _ = usb_media()
        if media is None:
            ROUTE.unlink(missing_ok=True)
            return

        selected = f'pcm "easyduck_usb_volume:CARD={media.card}"\n'
        if ROUTE.exists() and ROUTE.read_text() == selected:
            return
        prepare_usb_speaker(media.card)
        with tempfile.NamedTemporaryFile(mode='w', dir=ROUTE.parent, delete=False) as stream:
            temporary = Path(stream.name)
            try:
                stream.write(selected)
                stream.close()
                temporary.chmod(0o644)
                os.replace(temporary, ROUTE)
            finally:
                temporary.unlink(missing_ok=True)


if __name__ == '__main__':
    refresh()
