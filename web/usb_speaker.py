"""Persistent volume for the microphone/camera module's shared playback path."""

from contextlib import contextmanager
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile


PREFERENCE = Path('/var/lib/easyduck/usb-speaker-volume')
LOCK = Path('/run/easyduck-usb-audio/volume.lock')
CONTROL = 'name=EasyDuck USB Playback Volume'
VOLUME_DB_RANGE = 60
MAX_GAIN = 255


@contextmanager
def _volume_lock():
    import fcntl

    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with LOCK.open('a') as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        yield


def _amixer(card, *args):
    return subprocess.check_output(
        ('amixer', '-c', str(card), *args), text=True, timeout=2,
        stderr=subprocess.DEVNULL, env={**os.environ, 'LC_ALL': 'C'},
    )


def _legacy_level(card):
    result = _amixer(card, 'sget', 'PCM')
    playback = re.search(r'\bPlayback \d+ \[(\d+)%\][^\n]* \[(on|off)\]', result)
    if playback is None:
        raise ValueError('Invalid USB speaker volume')
    return round(int(playback[1]) / 5) * 5 if playback[2] == 'on' else 0


def _save(level):
    PREFERENCE.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', dir=PREFERENCE.parent, delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(f'{level}\n')
            stream.close()
            os.replace(temporary, PREFERENCE)
        finally:
            temporary.unlink(missing_ok=True)


def _set_gain(card, level):
    # ALSA reserves zero for mute and spaces the other steps evenly in dB.
    steps = 0
    if level:
        db = 20 * math.log10(level / 100)
        steps = max(1, round(MAX_GAIN * (1 + db / VOLUME_DB_RANGE)))
    _amixer(card, 'cset', CONTROL, str(steps))


def _prepare(card):
    try:
        level = int(PREFERENCE.read_text())
        if not 0 <= level <= 100 or level % 5:
            raise ValueError('Invalid saved USB speaker volume')
        migrate = False
    except (FileNotFoundError, ValueError):
        level = _legacy_level(card)
        migrate = True

    try:
        _amixer(card, 'cget', CONTROL)
    except subprocess.CalledProcessError:
        # Opening the software PCM creates the control. No samples are played.
        subprocess.run(('aplay', '-q', '-D', f'easyduck_usb_volume:CARD={card}', '-t', 'raw',
                        '-r', '8000', '-f', 'S16_LE', '-c', '1', '/dev/null'),
                       check=True, timeout=3, stderr=subprocess.PIPE)
    _set_gain(card, level)
    if migrate:
        _save(level)
    return level


def prepare_usb_speaker(card):
    with _volume_lock():
        _prepare(card)
        _amixer(card, 'sset', 'PCM', '100%', 'unmute')


def usb_speaker_volume(card, level=None):
    with _volume_lock():
        previous = _prepare(card)
        if level is None or level == previous:
            return previous
        _set_gain(card, level)
        try:
            _save(level)
        except OSError:
            _set_gain(card, previous)
            raise
        return level
