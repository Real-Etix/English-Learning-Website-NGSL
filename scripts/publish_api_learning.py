#!/usr/bin/env python3
"""Publish the saved campaign without editorial filtering. No network or database access."""
import argparse
import collections
import hashlib
import json
from pathlib import Path

from openai_guidance_pipeline import context_digest

ROOT = Path(__file__).resolve().parents[1]
CAMPAIGN = ROOT / 'outputs/credit-improvements/2026-11-30/scale-up'
OCTOBER = ROOT / 'outputs/openai-guidance/2026-10-30'


def rows(path):
    return [json.loads(line) for line in path.read_text().splitlines() if line.strip()]


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def choose_content(card, previous):
    selected = dict(origin='llm', editorialReview='not-reviewed', status='published',
                    proposalId=card['id'], contextHash=card['context_hash'],
                    variant='audio-only', note=None, example=None, question=None,
                    answer=None, explanation=None, patterns=[], collocations=[], mistake=None)
    for variant in ('revision', 'card'):
        text = card.get(variant) or {}
        if any(text.get(field) for field in ('note', 'example', 'question', 'answer', 'explanation')):
            selected.update(variant=variant)
            for field in ('note', 'example', 'question', 'answer', 'explanation'):
                selected[field] = text.get(field) or None
            return selected
    guidance = (previous or {}).get('guidance') or {}
    if guidance.get('patterns') or guidance.get('collocations') or guidance.get('mistake'):
        selected.update(variant='october-proposal', mistake=guidance.get('mistake'))
        for field in ('patterns', 'collocations'):
            selected[field] = [dict(text=item['text'], example=item.get('example') or None)
                               for item in guidance.get(field, [])]
        return selected
    return None


def prepare():
    cards = rows(CAMPAIGN / 'learning-cards.ndjson')
    inputs = {c['id']: c for c in rows(CAMPAIGN / 'inputs.ndjson')}
    contexts = {c['id']: c for c in rows(OCTOBER / 'contexts.ndjson')}
    old = {c['id']: c for c in rows(OCTOBER / 'proposals.ndjson')}
    assert len({c['id'] for c in cards}) == len(cards), 'Duplicate proposal IDs'
    assert len({(c['lemma'], c['sense_id']) for c in cards}) == len(cards), 'Duplicate sense bindings'
    files = {p: p.read_text().splitlines() for p in (ROOT / 'content/vocabulary').glob('*.ndjson')}
    canonical = {}
    for path, lines in files.items():
        for index, line in enumerate(lines):
            record = json.loads(line)
            assert record['lemma'] not in canonical
            canonical[record['lemma']] = (path, index, record)

    by_id = {c['id']: c for c in cards}
    audio = {}
    for metadata in sorted((CAMPAIGN / 'listening').glob('*.json')):
        entry = json.loads(metadata.read_text())
        card = by_id[entry['id']]
        assert entry['id'] not in audio
        assert entry['context_hash'] == card['context_hash'] and entry['lemma'] == card['lemma']
        saved_input = inputs[entry['id']]
        assert saved_input['context_hash'] == card['context_hash']
        if entry['corpus_id'] is None:
            assert entry['text'] == card['lemma']
        else:
            transcript = saved_input['corpus'][entry['corpus_id']]
            assert entry['text'] == card['lemma'] + '. ' + transcript
        wav = metadata.with_suffix('.wav')
        assert sha(wav) == entry['wav_sha256'], 'Audio hash mismatch'
        audio[entry['id']] = (wav, dict(url=f"/generated/ai-listening/{entry['id']}.wav",
            transcript=entry['text'], corpusUrl=f"https://tatoeba.org/en/sentences/show/{entry['corpus_id']}" if entry['corpus_id'] else None, sha256=entry['wav_sha256']))

    variants = collections.Counter()
    disposition = []
    changed = set()
    for card in cards:
        context = contexts[card['id']]
        assert context_digest(context) == context['context_hash'] == card['context_hash']
        path, index, record = canonical[card['lemma']]
        sense = next(s for s in record['senses'] if s['id'] == card['sense_id'])
        assert hashlib.sha256((card['lemma'] + '\0' + card['sense_id']).encode()).hexdigest() == card['id']
        assert record['publicationStatus'] == sense['status'] == 'published'
        assert record['display'] == context['display']
        assert sense['definition'] == context['definition'] == card['meaning']
        assert sense['partOfSpeech'] == context['part_of_speech'] == card['pos']
        assert sense['labels'] == context['labels'] and sense['sources'] == context['sense_sources']
        assert sense['examples'][:2] == context['examples']
        assert record['sources'] == context['record_sources'] and record['lists'] == context['lists']
        previous = old.get(card['id'])
        if previous:
            assert previous['context_hash'] == card['context_hash'] and previous['sense_id'] == card['sense_id']
        content = choose_content(card, previous)
        if card['id'] in audio:
            if content is None:
                content = dict(origin='llm', editorialReview='not-reviewed', status='published',
                    proposalId=card['id'], contextHash=card['context_hash'], variant='audio-only',
                    note=None, example=None, question=None, answer=None, explanation=None,
                    patterns=[], collocations=[], mistake=None)
            content['audio'] = audio[card['id']][1]
        variants[content['variant'] if content else 'no-generated-text'] += 1
        if content:
            assert sense.get('aiLearning') in (None, content), 'Existing supplement differs'
            sense['aiLearning'] = content
            changed.add(record['lemma'])
        disposition.append(dict(id=card['id'], lemma=card['lemma'], senseId=card['sense_id'],
            contextHash=card['context_hash'], result='published' if content else 'no-generated-text',
            variant=content['variant'] if content else None, audio=card['id'] in audio))

    changed_files = set()
    for lemma in changed:
        path, index, record = canonical[lemma]
        files[path][index] = json.dumps(record, ensure_ascii=False, separators=(',', ':'))
        changed_files.add(path)
    manifest = dict(schemaVersion=1, publicationDate='2026-12-01',
        authorization='User requested publication of all available API content without further review.',
        editorialReview='not-performed', baselineCommit='cc1527178fff0ddd55f105997660f06c89d22c1c',
        selection='Latest non-empty November revision, then original card, then available October guidance. Model retain/revise/withhold recommendations do not filter this release.',
        summary=dict(campaignSenses=len(cards), publishedSenses=len(cards)-variants['no-generated-text'],
            noGeneratedText=variants['no-generated-text'], publishedWords=len(changed), audioRecordings=len(audio), variants=dict(variants)),
        inputHashes={str(p.relative_to(ROOT)): sha(p) for p in
            [CAMPAIGN/'learning-cards.ndjson', CAMPAIGN/'inputs.ndjson', OCTOBER/'contexts.ndjson', OCTOBER/'proposals.ndjson']},
        audioLicense='AI-generated voice; 151 sentence transcripts from the saved Tatoeba CC0 export and one headword-only recording. Pronunciation/script fidelity not listening-reviewed.',
        records=disposition)
    return {p: '\n'.join(files[p])+'\n' for p in changed_files}, audio, manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--apply', action='store_true', help='Write canonical supplements, manifest and copied recordings; default is dry-run.')
    args = parser.parse_args()
    files, audio, manifest = prepare()
    print(json.dumps(manifest['summary'], indent=2))
    if not args.apply:
        print('Dry-run complete. No files changed.')
        return
    for path, text in files.items():
        path.write_text(text)
    dest = ROOT / 'public/generated/ai-listening'
    dest.mkdir(parents=True, exist_ok=True)
    for source, metadata in audio.values():
        target = ROOT / 'public' / metadata['url'].lstrip('/')
        target.write_bytes(source.read_bytes())
        assert sha(target) == metadata['sha256']
    report = ROOT / 'content/releases/2026-12-01-api-learning.json'
    report.parent.mkdir(parents=True, exist_ok=True)
    report.write_text(json.dumps(manifest, ensure_ascii=False, indent=2)+'\n')
    print('Published canonical supplements and copied recordings. Rebuild graph assets before deployment.')


if __name__ == '__main__':
    main()
