"""Passive Codex lifecycle snapshot collector. No live installation by default."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys
import tempfile
from datetime import datetime, timezone

EVENTS = {
    'SessionStart': 'wave', 'UserPromptSubmit': 'careful-curiosity',
    'PreModelRequest': 'review', 'PreToolUse': 'work',
    'PostToolUse': 'review', 'PermissionRequest': 'waiting',
    'SubagentStart': 'look-around', 'SubagentStop': 'review',
    'Interrupt': 'waiting', 'Stop': 'review', 'SessionEnd': 'idle',
}
MAX_INPUT = 262144


def normalize(raw):
    if type(raw) is not dict:
        raise ValueError('invalid object')
    event, session = raw.get('hook_event_name'), raw.get('session_id')
    if type(event) is not str or event not in EVENTS:
        raise ValueError('unsupported event')
    if type(session) is not str or not session.strip() or len(session) > 256:
        raise ValueError('invalid session identifier')
    # No prompt, transcript, cwd, tool name, arguments, output, or other fields copied.
    return {'schema': 'verity.codex.observation/1',
            'source': 'codex-hook-unverified', 'event': event,
            'session': hashlib.sha256(session.encode('utf-8')).hexdigest(),
            'received_at': datetime.now(timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')}


def write_snapshot(record, destination):
    destination = Path(destination)
    if destination.name != 'latest.json' or not destination.parent.is_dir():
        raise ValueError('requires existing operator-selected directory and latest.json')
    if destination.is_symlink():
        raise ValueError('symlink destination denied')
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=destination.parent,
                                         prefix='.verity-', delete=False) as stream:
            temp = Path(stream.name)
            json.dump(record, stream, ensure_ascii=True, separators=(',', ':'))
            stream.write('\n')
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, destination)
    finally:
        if temp is not None and temp.exists():
            temp.unlink()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    try:
        raw = sys.stdin.buffer.read(MAX_INPUT + 1)
        if len(raw) > MAX_INPUT:
            raise ValueError('oversized input')
        record = normalize(json.loads(raw))
        write_snapshot(record, args.output)
    except (ValueError, OSError, UnicodeError, RecursionError):
        # No raw payload in diagnostics. No hook decision or context injection.
        print('verity observer: observation not stored', file=sys.stderr)
        return 0
    return 0

if __name__ == '__main__':
    sys.exit(main())
