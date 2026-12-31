"""Read-only counts for an explicit local Swarm run. No tool arguments or messages in output."""
import argparse
from collections import Counter, defaultdict
from contextlib import closing
from hashlib import sha256
import json
import os
from pathlib import Path
import re
import sqlite3


def db(path):
    con = sqlite3.connect(path.as_uri() + '?mode=ro', uri=True, timeout=3)
    con.execute('PRAGMA query_only=ON')
    return closing(con)


def latest(home, prefix):
    files = [p for p in home.glob(prefix + '_[0-9]*.sqlite')
             if p.stem.rsplit('_', 1)[-1].isdigit() and p.is_file()]
    if not files:
        raise ValueError(f'No retained Codex {prefix} database in the selected directory')
    return max(files, key=lambda p: int(p.stem.rsplit('_', 1)[1]))


def obj(value):
    if isinstance(value, str):
        try:
            value = json.loads(value)
        except ValueError:
            return {}
    return value if isinstance(value, dict) else {}


def report(home, run, sqlite_home=None):
    home = Path(home).expanduser().resolve()
    history_dir = Path(sqlite_home).expanduser().resolve() if sqlite_home else home
    with db(home/'swarm'/'boards.sqlite') as board:
        row = board.execute('SELECT doc FROM boards WHERE id=?', (run,)).fetchone()
        if not row:
            raise ValueError('Local board not found')
        b = json.loads(row[0])
    # Same private participant key as Swarm.call. No thread identifiers are exported.
    actors = {m['thread']: m['name'] for m in b['members'] if m.get('thread')}
    actors[b['owner']] = 'coordinator'
    participants = set(b.get('participants', [])) | set(actors)
    with db(latest(history_dir, 'state')) as state:
        match = [(tid, actors.get(key, 'former')) for tid, in state.execute('SELECT id FROM threads')
                 if (key := sha256(tid.encode()).hexdigest()) in participants]
    tasks = {task['id'] for task in b.get('tasks', [])}
    counts = defaultdict(Counter)
    per_task = {name: Counter(calls=0) for name in sorted(tasks)}
    per_task['(shared)'] = Counter(calls=0)
    aggregate = Counter(calls=0)
    with db(latest(history_dir, 'thread_history')) as history:
        for thread, role in match:
            # Retained items are keyed by thread, turn and item. An item_id
            # alone can be reused by a different turn or participant.
            sql = """SELECT item_json FROM thread_items WHERE thread_id=?
                   AND item_type='mcpToolCall'
                   AND instr(item_json,?)>0"""
            for payload, in history.execute(sql, (thread, run)):
                event = obj(payload)
                if event.get('server') != 'swarm' or event.get('status') not in ('completed', 'failed'):
                    continue
                args = obj(event.get('arguments'))
                tool = event.get('tool')
                result = obj(event.get('result'))
                content = result.get('content')
                first = content[0] if isinstance(content, list) and content else {}
                body = obj(result.get('structuredContent')) or obj(obj(first).get('text'))
                if (body.get('id') if tool == 'start' else args.get('id')) != run:
                    continue
                failed = event.get('status') == 'failed' or result.get('isError')
                task = args.get('task')
                # A successful ordinary assignment creates a task of the same name.
                # Replacements may cover several tasks, and join, inbox and batch
                # review calls are shared unless a task is explicitly identified.
                if tool == 'assign' and not failed and not args.get('memberOnly') and not args.get('replace'):
                    task = args.get('name')
                if isinstance(task, str):
                    task = task.strip().removeprefix('@').lower()
                if not isinstance(task, str) or task not in tasks:
                    task = '(shared)'
                metrics = Counter(calls=1)
                if failed:
                    metrics['failed'] += 1
                if tool == 'board' and args.get('view') in ('status', 'packet', 'feed', 'inbox'):
                    metrics[args['view']] += 1
                if args.get('action') == 'ack':
                    metrics['ack'] += 1
                if not failed:
                    if isinstance(body.get('inbox'), list):
                        metrics['pages'] += 1
                        if not body['inbox']:
                            metrics['empty'] += 1
                    if args.get('ackThrough') is not None:
                        metrics['folded_ack'] += 1
                    if body.get('unchanged'):
                        metrics['unchanged'] += 1
                    if tool == 'post' and isinstance(args.get('also'), list):
                        metrics['extra_notes'] += len(args['also'])
                    if args.get('action') == 'capacity':
                        metrics['quota_updates'] += 1
                aggregate.update(metrics)
                per_task[task].update(metrics)
                counts[role, task].update(metrics)
    return {'matched_threads': len(match), 'participants': len(participants), 'total': dict(aggregate),
            'by_task': {name: dict(c) for name, c in per_task.items()},
            'by_member_task': [dict(member=m, task=t, **c) for (m, t), c in sorted(counts.items())]}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description='Aggregate retained local Swarm history. Omits archived-only and unlinked items.')
    parser.add_argument('--run', required=True, help='One explicit sw_ run identifier')
    parser.add_argument('--home', type=Path, help='Codex home containing swarm/boards.sqlite')
    parser.add_argument('--sqlite-home', type=Path, help='Directory containing Codex state and thread history')
    args = parser.parse_args()
    if not re.fullmatch('sw_[a-f0-9]{16}', args.run):
        parser.error('Expected a Swarm run ID')
    try:
        home = args.home or os.environ.get('CODEX_HOME') or Path.home()/'.codex'
        history = args.sqlite_home or (None if args.home else os.environ.get('CODEX_SQLITE_HOME'))
        print(json.dumps(report(home, args.run, history), indent=2))
    except (sqlite3.Error, ValueError, KeyError, OSError) as exc:
        parser.error(str(exc))
