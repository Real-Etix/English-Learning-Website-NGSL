"""Deterministic offline tests; credentials and network are never used."""
import copy
import importlib.util
import json
import pathlib
import tempfile
import threading
import unittest
from unittest.mock import patch

SPEC = importlib.util.spec_from_file_location('pipeline', pathlib.Path(__file__).with_name('openai_guidance_pipeline.py'))
p = importlib.util.module_from_spec(SPEC) if SPEC else None
if SPEC and SPEC.loader and pathlib.Path(SPEC.origin).exists():
    SPEC.loader.exec_module(p)
else:
    p = None


def sense(sid='s1', status='published'):
    return dict(id=sid, status=status, partOfSpeech='verb', definition='to move', labels=['intransitive'],
                examples=[dict(text='We move.', sources=[{'sourceId': 'curated'}])], sources=[{'sourceId': 'curated'}])


def record(lemma='move', rank=1):
    return dict(lemma=lemma, display=lemma, publicationStatus='published', status='verified',
                partOfSpeech='verb', lists=[dict(id='ngsl', rank=rank)], sources=[{'sourceId': 'curated'}],
                senses=[sense(), sense('s2'), sense('hidden', 'hidden'), sense('review', 'review')])


def corpus(root, records=None):
    folder = root / 'content/vocabulary'
    folder.mkdir(parents=True)
    (folder/'00.ndjson').write_text(''.join(json.dumps(r)+'\n' for r in (records or [record()])))
    (folder/'sources.json').write_text(json.dumps({'sources': [{'id': 'curated', 'license': 'Project-authored'}]}))
    return folder


def guidance():
    return dict(patterns=[{'text': 'move to + place', 'example': 'We moved to Paris.'}], collocations=[], mistake=None, caveat=None)


class FakeTransport:
    def __init__(self, errors=None, missing_usage=False, invalid=False):
        self.calls = []
        self.errors = list(errors or [])
        self.missing_usage = missing_usage
        self.invalid = invalid

    def __call__(self, request):
        self.calls.append(copy.deepcopy(request))
        if self.errors:
            raise self.errors.pop(0)
        data = json.loads(request['input'][1]['content'])
        items = []
        for c in data['contexts']:
            item = {'id': c['id'], 'context_hash': c['context_hash']}
            if data['phase'] == 'draft':
                item['guidance'] = guidance()
            else:
                item.update(decision='accept_proposal', feedback='Fits this sense.', replacement=None)
            items.append(item)
        if self.invalid:
            items = []
        result = {'id': 'resp_fake_'+str(len(self.calls)), 'model': request['model'], 'status': 'completed',
                  'output': [{'type': 'message', 'content': [{'type': 'output_text', 'text': json.dumps({'items': items})}]}]}
        if not self.missing_usage:
            result['usage'] = dict(input_tokens=100, input_tokens_details={'cached_tokens': 0}, output_tokens=100,
                                   output_tokens_details={'reasoning_tokens': 40})
        return result


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.assertIsNotNone(p, 'offline pipeline module must be implemented')
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = pathlib.Path(self.tmp.name)

    def prepared(self, records=None, budget='27.99'):
        corpus(self.root, records)
        out = self.root/'output'
        p.prepare(self.root, out, budget)
        return out

    def test_cost_counts_output_including_reasoning(self):
        self.assertEqual(p.usage_cost('gpt-6.1-sol', {'input_tokens': 1000, 'input_tokens_details': {'cached_tokens': 400}, 'output_tokens': 200, 'output_tokens_details': {'reasoning_tokens': 150}}), 3240000)

    def test_cache_write_cost_default_and_mixed_lifetimes(self):
        usage = dict(input_tokens=1000, output_tokens=200,
                     input_tokens_details=dict(cached_tokens=400, cache_write_tokens=600))
        self.assertEqual(p.usage_cost('gpt-6.1-sol', usage), 3540000)
        usage = dict(input_tokens=12000, output_tokens=0,
                     input_tokens_details=dict(cached_tokens=4000, cache_write_tokens=7000,
                         cache_write_tokens_details=dict(ttl_30m_tokens=3000, ttl_12h_tokens=4000)))
        self.assertEqual(p.usage_cost('gpt-6.1-terra', usage), 14950000)
        usage['input_tokens_details'] = {}
        self.assertEqual(p.usage_cost('gpt-6.1-terra', usage), 12000000)
        usage['input_tokens_details']['cache_write_tokens_details'] = dict(ttl_30m_tokens=0, ttl_12h_tokens=0)
        self.assertEqual(p.usage_cost('gpt-6.1-terra', usage), 12000000)

    def test_cache_write_usage_rejects_invalid_counts_and_lifetime_details(self):
        base = dict(input_tokens=1000, output_tokens=200,
                    input_tokens_details=dict(cached_tokens=400, cache_write_tokens=600,
                        cache_write_tokens_details=dict(ttl_30m_tokens=600, ttl_12h_tokens=0)))
        invalid = []
        for key in ('input_tokens', 'output_tokens', 'cached_tokens', 'cache_write_tokens',
                    'ttl_30m_tokens', 'ttl_12h_tokens'):
            for value in (-1, True, 1.5, '1', None):
                usage = copy.deepcopy(base)
                target = usage if key in ('input_tokens', 'output_tokens') else usage['input_tokens_details']
                if key.startswith('ttl_'): target = target['cache_write_tokens_details']
                target[key] = value
                invalid.append(usage)
        for details in (None, {}, {'ttl_30m_tokens': 600}, {'ttl_30m_tokens': 599, 'ttl_12h_tokens': 0}):
            usage = copy.deepcopy(base)
            usage['input_tokens_details']['cache_write_tokens_details'] = details
            invalid.append(usage)
        usage = copy.deepcopy(base)
        usage['input_tokens_details']['cache_write_tokens'] = 601
        usage['input_tokens_details']['cache_write_tokens_details']['ttl_30m_tokens'] = 601
        invalid.append(usage)
        for usage in invalid:
            with self.subTest(usage=usage): self.assertIsNone(p.usage_cost('gpt-6.1-sol', usage))

    def test_cache_write_reservation_and_request_pin_for_all_models(self):
        contexts = p.read_contexts(self.prepared())[:1]
        for model, rates in p.RATES.items():
            for phase in ('draft', 'review'):
                with self.subTest(model=model, phase=phase):
                    request = p.make_request(contexts, phase, model)
                    self.assertEqual(request.get('prompt_cache_options'), {'ttl': '30m'})
                    expected = (p.estimate_input(request)+123)*rates[0]*5//4 + request['max_output_tokens']*rates[2]
                    self.assertEqual(p.maximum_cost(request, 123), expected)

    def test_new_ledger_records_accounting_version_without_manifest_change(self):
        out = self.prepared()
        value = p.status(out)
        self.assertEqual(value.get('accounting_version'), 'cache-writes-v2-20261030')
        self.assertEqual(value.get('required_accounting_version'), 'cache-writes-v2-20261030')
        self.assertIs(value.get('accounting_reconciliation_required'), False)
        self.assertEqual(json.loads((out/'manifest.json').read_text())['version'], 'ngsl-guidance-v1-20261030')

    def test_legacy_accounting_blocks_run_reservation_dispatch_without_upgrading(self):
        out = self.prepared()
        ledger = p.Ledger(out/'ledger.sqlite')
        draft, _ = ledger.reserve_pair('before', [], 'a', 'b', 20, 30)
        original_rows = ledger.rows()
        fake = FakeTransport()
        for version in (None, 'old-accounting'):
            with self.subTest(version=version):
                with ledger.connect() as db:
                    db.execute("DELETE FROM meta WHERE key='accounting_version'")
                    if version is not None:
                        db.execute("INSERT INTO meta VALUES('accounting_version',?)", (version,))
                reopened = p.Ledger(out/'ledger.sqlite', p.MAX_CEILING)
                with self.assertRaisesRegex(p.PipelineError, 'accounting_reconciliation_required'):
                    reopened.reserve_pair('new', [], 'a', 'b', 1, 1)
                with self.assertRaisesRegex(p.PipelineError, 'accounting_reconciliation_required'):
                    reopened.dispatch(draft)
                with patch.object(p, 'load_credentials', side_effect=AssertionError('no credentials')):
                    with self.assertRaisesRegex(p.PipelineError, 'accounting_reconciliation_required'):
                        p.run(out, pilot_words=1, transport=fake)
                    for value in (p.status(out), p.report(out)):
                        self.assertEqual(value.get('accounting_version'), version)
                        self.assertIs(value.get('accounting_reconciliation_required'), True)
                        self.assertEqual(value.get('required_accounting_version'), 'cache-writes-v2-20261030')
                self.assertEqual(reopened.rows(), original_rows)
        self.assertEqual(fake.calls, [])

    def test_cache_write_end_to_end_report_reconciles_without_duplicate_calls(self):
        out = self.prepared()
        fake = FakeTransport()
        def cached_transport(request):
            result = fake(request)
            details = dict(cached_tokens=20, cache_write_tokens=60)
            if len(fake.calls) == 2:
                details['cache_write_tokens_details'] = dict(ttl_30m_tokens=30, ttl_12h_tokens=30)
            result['usage']['input_tokens_details'] = details
            return result
        p.run(out, pilot_words=1, transport=cached_transport)
        p.run(out, pilot_words=1, transport=cached_transport)
        summary = p.report(out)
        self.assertEqual(len(fake.calls), 2)
        self.assertEqual(summary.get('accounting_version'), 'cache-writes-v2-20261030')
        rows = p.Ledger(out/'ledger.sqlite').rows()
        self.assertEqual(summary['spent_nanodollars'], sum(p.usage_cost(r['model'], json.loads(r['usage'])) for r in rows))
        self.assertEqual(summary['reserved_nanodollars'], 0)
        for index, model in enumerate(('gpt-6.1-sol', 'gpt-6-astra')):
            info = summary['models'][model]
            self.assertEqual(info.get('cache_write_tokens'), 60)
            self.assertEqual(info.get('ttl_30m_tokens'), 60 if index == 0 else 30)
            self.assertEqual(info.get('ttl_12h_tokens'), 0 if index == 0 else 30)
            self.assertEqual(info['spent_nanodollars'], rows[index]['spent'])
        self.assertIn('cache-writes-v2-20261030', (out/'REVIEW.md').read_text())

    def test_atomic_concurrent_ceiling_and_reopen(self):
        path = self.root/'ledger.sqlite'
        p.Ledger(path, 100)
        admitted = []
        def reserve():
            ledger = p.Ledger(path)
            try:
                admitted.append(ledger.reserve_pair('job-'+threading.current_thread().name, [], 'a', 'b', 30, 30))
            except p.BudgetExhausted:
                pass
        threads = [threading.Thread(target=reserve) for _ in range(8)]
        for t in threads: t.start()
        for t in threads: t.join()
        self.assertEqual(len(admitted), 1)
        ledger = p.Ledger(path)
        ledger.dispatch(admitted[0][0])
        self.assertEqual(p.Ledger(path).totals()['reserved_nanodollars'], 60)
        self.assertTrue(p.Ledger(path).unresolved())

    def test_unsent_release_and_dispatched_cannot_refund(self):
        ledger = p.Ledger(self.root/'ledger', 100)
        draft, review = ledger.reserve_pair('job', [], 'a', 'b', 20, 30)
        ledger.release(review)
        ledger.dispatch(draft)
        with self.assertRaises(p.PipelineError): ledger.release(draft)
        ledger.mark_unknown(draft, 'transport_ambiguous')
        with self.assertRaises(p.PipelineError): ledger.release(draft)
        self.assertEqual(ledger.totals()['reserved_nanodollars'], 20)

    def test_over_reservation_latches_anomaly(self):
        ledger = p.Ledger(self.root/'ledger', 100)
        draft, _ = ledger.reserve_pair('job', [], 'a', 'b', 20, 30)
        ledger.dispatch(draft)
        ledger.settle(draft, 21, {'input_tokens': 1}, 'r', 'a')
        with self.assertRaises(p.PipelineError): ledger.reserve_pair('new', [], 'a', 'b', 1, 1)
        self.assertEqual(ledger.totals()['stop_reason'], 'settlement_over_reservation')

    def test_selection_filters_orders_and_preserves_provenance(self):
        hidden = record('secret'); hidden['publicationStatus'] = 'hidden'
        retired = record('retired'); retired['editorial'] = {'scope': {'status': 'archived'}}
        out = self.prepared([record('later', 9), hidden, retired, record('first', 1)])
        contexts = p.read_contexts(out)
        self.assertEqual([(c['lemma'], c['sense_id']) for c in contexts], [('first','s1'),('later','s1'),('first','s2'),('later','s2')])
        self.assertEqual(contexts[0]['examples'][0]['sources'], [{'sourceId': 'curated'}])
        self.assertEqual(contexts[0]['definition'], 'to move')
        self.assertEqual(contexts[0]['context_hash'], p.context_digest(contexts[0]))
        self.assertNotEqual(contexts[0]['id'], contexts[2]['id'])
        self.assertEqual(p.read_contexts(out), contexts)
        with self.assertRaises(p.PipelineError): p.prepare(self.root, out, '28')

    def test_snapshot_detects_input_change(self):
        folder = corpus(self.root)
        original = p.snapshot_inputs
        def changed(repo):
            result = original(repo)
            (folder/'00.ndjson').write_text((folder/'00.ndjson').read_text()+'\n')
            return result
        with patch.object(p, 'snapshot_inputs', changed):
            with self.assertRaises(p.PipelineError): p.prepare(self.root, self.root/'out', '27.99')
        self.assertFalse((self.root/'out/manifest.json').exists())

    def test_validation_rejects_ids_hashes_extra_fields_and_identical_mistake(self):
        contexts = p.read_contexts(self.prepared())[:1]
        item = {'id': contexts[0]['id'], 'context_hash': contexts[0]['context_hash'], 'guidance': guidance()}
        for items in ([], [item, item], [dict(item, id='unknown')], [dict(item, context_hash='wrong')], [dict(item, sources=['invented'])]):
            with self.subTest(items=items), self.assertRaises(p.InvalidOutput): p.validate_output({'items': items}, contexts, 'draft')
        bad = copy.deepcopy(item)
        bad['guidance']['mistake'] = {'incorrect': 'Move here.', 'correction': 'Move here.', 'explanation': 'Bad.'}
        with self.assertRaises(p.InvalidOutput): p.validate_output({'items': [bad]}, contexts, 'draft')
        good = {'id': item['id'], 'context_hash': item['context_hash'], 'decision': 'publish', 'feedback': 'fine', 'replacement': None}
        with self.assertRaises(p.InvalidOutput): p.validate_output({'items': [good]}, contexts, 'review')

    def test_request_schema_constrains_context_metadata(self):
        contexts = p.read_contexts(self.prepared())[:2]
        self.assertEqual(len(contexts), 2)
        original = copy.deepcopy(contexts)
        for phase in ('draft', 'review'):
            with self.subTest(phase=phase):
                request = p.make_request(contexts, phase, 'gpt-6.1-sol')
                schema = request['text']['format']['schema']
                items = []
                for context in contexts:
                    item = dict(id=context['id'], context_hash=context['context_hash'])
                    if phase == 'draft':
                        item['guidance'] = guidance()
                    else:
                        item.update(decision='accept_proposal', feedback='Fits this sense.', replacement=None)
                    items.append(item)
                value = {'items': items}
                p.validate_schema(value, schema)
                self.assertEqual(p.validate_output(value, contexts, phase), items)
                for field, invalid in (('id', 'unknown-context'), ('id', contexts[0]['id']+'-typo'),
                                       ('context_hash', 'f'*64),
                                       ('context_hash', contexts[0]['context_hash'][:32]+contexts[1]['context_hash'][32:])):
                    with self.subTest(field=field, invalid=invalid):
                        self.assertNotIn(invalid, [context[field] for context in contexts])
                        bad = copy.deepcopy(value)
                        bad['items'][0][field] = invalid
                        with self.assertRaises(p.InvalidOutput):
                            p.validate_schema(bad, schema)
                wrong_pair = copy.deepcopy(value)
                wrong_pair['items'][0]['context_hash'] = contexts[1]['context_hash']
                p.validate_schema(wrong_pair, schema)
                with self.assertRaisesRegex(p.InvalidOutput, 'context_hash_mismatch'):
                    p.validate_output(wrong_pair, contexts, phase)
                default_fields = p.output_schema(phase)['properties']['items']['items']['properties']
                self.assertNotIn('enum', default_fields['id'])
                self.assertNotIn('enum', default_fields['context_hash'])
        self.assertEqual(contexts, original)

    def test_mistake_comparison_preserves_capitalization_and_normalizes_whitespace(self):
        contexts = p.read_contexts(self.prepared())[:1]
        item = {'id': contexts[0]['id'], 'context_hash': contexts[0]['context_hash'], 'guidance': guidance()}
        item['guidance']['mistake'] = {'incorrect': 'i moved to Paris.', 'correction': 'I moved to Paris.',
                                       'explanation': 'Capitalize the pronoun I.'}
        try:
            validated = p.validate_output({'items': [item]}, contexts, 'draft')
        except p.InvalidOutput as error:
            self.fail('Capitalization-only correction was rejected: '+str(error))
        self.assertEqual(validated, [item])
        for correction in ('i moved to Paris.', '  i  moved to Paris.  '):
            with self.subTest(correction=correction):
                item['guidance']['mistake']['correction'] = correction
                with self.assertRaisesRegex(p.InvalidOutput, 'identical_mistake_correction'):
                    p.validate_output({'items': [item]}, contexts, 'draft')

    def test_end_to_end_pilot_resume_rebuild_and_corpus_unchanged(self):
        records = [record('word'+str(i), i) for i in range(55)]
        out = self.prepared(records)
        hashes = p.snapshot_inputs(self.root)
        fake = FakeTransport()
        p.run(out, pilot_words=50, workers=2, transport=fake)
        self.assertEqual(len(fake.calls), 20)
        proposals = [json.loads(l) for l in (out/'proposals.ndjson').read_text().splitlines()]
        self.assertEqual(len(proposals), 50)
        self.assertTrue(all(x['publication_status']=='review' and x['origin']=='llm_proposal' for x in proposals))
        self.assertEqual(len({x['lemma'] for x in proposals}), 50)
        self.assertEqual(p.snapshot_inputs(self.root), hashes)
        p.run(out, pilot_words=50, workers=2, transport=fake)
        self.assertEqual(len(fake.calls), 20)
        (out/'proposals.ndjson').unlink()
        p.report(out)
        self.assertEqual(len((out/'proposals.ndjson').read_text().splitlines()), 50)
        p.run(out, continue_run=True, workers=2, transport=fake)
        self.assertEqual(len((out/'proposals.ndjson').read_text().splitlines()),110)
        for req in fake.calls:
            self.assertFalse(req['store']); self.assertEqual(req['service_tier'], 'default')
            self.assertNotIn('tools', req)
            self.assertLess(p.estimate_input(req), 272000)
            self.assertEqual(req['text']['format']['type'], 'json_schema')

    def test_credit_error_stops_without_review_and_no_secret_leak(self):
        out = self.prepared()
        fake = FakeTransport([p.HTTPFailure(429, 'insufficient_quota', 'sk-secret-should-never-appear')])
        p.run(out, pilot_words=1, transport=fake)
        self.assertEqual(len(fake.calls), 1)
        status = p.status(out)
        self.assertEqual(status['stop_reason'], 'insufficient_quota')
        self.assertEqual(status['reserved_nanodollars'], 0)
        for path in out.rglob('*'):
            if path.is_file(): self.assertNotIn(b'sk-secret-should-never-appear', path.read_bytes())

    def test_rate_limit_retries_finitely(self):
        out = self.prepared()
        fake = FakeTransport([p.HTTPFailure(429, 'rate_limit_exceeded') for _ in range(10)])
        with patch.object(p.time, 'sleep'):
            p.run(out, pilot_words=1, transport=fake)
        self.assertEqual(len(fake.calls),4)
        self.assertEqual(p.status(out)['stop_reason'],'rate_limit_exceeded')

    def test_missing_usage_charged_maximum(self):
        out = self.prepared()
        fake = FakeTransport(missing_usage=True)
        p.run(out, pilot_words=1, transport=fake)
        ledger = p.Ledger(out/'ledger.sqlite')
        rows = ledger.rows()
        self.assertTrue(all(row['spent']==row['maximum'] for row in rows))
        self.assertEqual(p.status(out)['reserved_nanodollars'], 0)

    def test_ambiguous_request_blocks_resume_without_replay(self):
        out = self.prepared()
        fake = FakeTransport([TimeoutError('secret')])
        p.run(out, pilot_words=1, transport=fake)
        self.assertEqual(p.status(out)['stop_reason'],'transport_ambiguous')
        p.run(out, pilot_words=1, transport=fake)
        self.assertEqual(len(fake.calls),1)
        self.assertGreater(p.status(out)['reserved_nanodollars'],0)

    def test_invalid_output_usage_and_raw_are_durable_before_validation(self):
        out = self.prepared()
        p.run(out, pilot_words=1, transport=FakeTransport(invalid=True))
        rows = p.Ledger(out/'ledger.sqlite').rows()
        draft = [r for r in rows if r['phase']=='draft'][0]
        self.assertEqual(draft['state'],'invalid_output')
        self.assertGreater(draft['spent'],0)
        self.assertEqual(draft['response_id'],'resp_fake_1')
        self.assertTrue(list((out/'responses').glob('*.json')))
        self.assertEqual(p.status(out)['stop_reason'],'invalid_output')

    def test_prepare_status_report_never_load_key(self):
        with patch.object(p,'load_credentials', side_effect=AssertionError('no credentials')):
            out = self.prepared()
            p.status(out); p.report(out)

    def test_request_bound_and_model_fallback(self):
        out = self.prepared(budget='0.03')
        fake = FakeTransport()
        p.run(out, pilot_words=1, transport=fake)
        self.assertTrue(fake.calls)
        self.assertNotEqual(fake.calls[1]['model'], 'gpt-6-astra')
        with self.assertRaises(p.PipelineError): p.make_request([{'id': 'synthetic', 'context_hash': 'a'*64, 'definition': 'x'*272000}], 'draft', 'gpt-6.1-sol')

    def test_credentials_preflight_failure_is_provably_unsent(self):
        out = self.prepared()
        with patch.object(p, 'load_credentials', side_effect=p.PipelineError('credentials_unavailable_or_provider_url_refused')):
            p.run(out, pilot_words=1)
        rows = p.Ledger(out/'ledger.sqlite').rows()
        self.assertTrue(rows)
        self.assertTrue(all(row['attempt']==0 for row in rows))
        self.assertEqual(p.status(out)['reserved_nanodollars'], 0)
        self.assertEqual(p.status(out)['stop_reason'],'credentials_unavailable_or_provider_url_refused')

    def test_complete_draft_reserved_review_recovers_without_redrafting(self):
        out = self.prepared()
        contexts = p.read_contexts(out)[:1]
        ledger = p.Ledger(out/'ledger.sqlite')
        ids, supplied, models = p.reserve_job(ledger,contexts)
        fake = FakeTransport()
        p.send_phase(out,ledger,ids[0],p.make_request(supplied,'draft',models[0]),supplied,'draft',fake,threading.Event())
        (out/'drafts'/(ids[0]+'.json')).unlink()
        p.run(out,pilot_words=1,transport=fake)
        self.assertEqual(len(fake.calls),2)
        self.assertEqual(json.loads(fake.calls[1]['input'][1]['content'])['phase'],'review')
        self.assertEqual(p.status(out)['counts']['accepted'],1)

    def test_transient_draft_batch_write_failure_preserves_funded_review_on_resume(self):
        out = self.prepared()
        fake = FakeTransport()
        atomic_json = p.atomic_json
        failures = []
        def fail_draft_batch_once(path, value):
            if pathlib.Path(path).parent == (out/'drafts').resolve() and not failures:
                failures.append(path)
                raise OSError('synthetic transient draft batch write failure')
            return atomic_json(path, value)
        with patch.object(p, 'atomic_json', side_effect=fail_draft_batch_once):
            with self.assertRaisesRegex(OSError, 'synthetic transient'):
                p.run(out, pilot_words=1, workers=1, transport=fake)
        self.assertEqual(len(failures), 1)
        ledger = p.Ledger(out/'ledger.sqlite')
        draft, review = ledger.rows()
        self.assertEqual(draft['state'], 'complete')
        self.assertEqual(review['state'], 'reserved', 'Recoverable paid draft must retain its funded review')
        self.assertEqual(review['attempt'], 0)
        self.assertEqual(ledger.totals()['spent_nanodollars'], 1200000)
        self.assertEqual(ledger.totals()['reserved_nanodollars'], review['maximum'])
        self.assertFalse(p.status(out)['pilot_complete'])
        self.assertNotEqual(p.status(out)['stop_reason'], 'pilot_complete')
        p.run(out, pilot_words=1, workers=1, transport=fake)
        p.run(out, pilot_words=1, workers=1, transport=fake)
        self.assertEqual([json.loads(call['input'][1]['content'])['phase'] for call in fake.calls],
                         ['draft', 'review'])
        rows = ledger.rows()
        self.assertEqual(len(rows), 2)
        self.assertEqual([row['attempt'] for row in rows], [1, 1])
        self.assertTrue(all(row['state'] == 'complete' for row in rows))
        status = p.status(out)
        self.assertEqual(status['spent_nanodollars'], 7200000)
        self.assertEqual(status['reserved_nanodollars'], 0)
        self.assertEqual(status['remaining_nanodollars'], status['ceiling_nanodollars']-7200000)
        self.assertEqual(status['unresolved_requests'], 0)
        self.assertTrue(status['pilot_complete'])
        self.assertEqual(status['stop_reason'], 'pilot_complete')
        self.assertEqual(status['counts'], dict(accepted=1, revised=0, withheld=0, pending=0))
        proposals = [json.loads(line) for line in (out/'proposals.ndjson').read_text().splitlines()]
        self.assertEqual(len(proposals), 1)
        self.assertEqual(proposals[0]['publication_status'], 'review')
        self.assertEqual(proposals[0]['review_request_id'], review['id'])
        self.assertEqual(len(list((out/'responses').glob('*.json'))), 2)

    def test_incomplete_pilot_never_claims_pilot_complete_stop(self):
        out = self.prepared([record('first', 1), record('second', 2)])
        fake = FakeTransport()
        p.run(out, pilot_words=1, workers=1, transport=fake)
        self.assertFalse(p.status(out)['pilot_complete'])
        self.assertEqual(p.status(out)['stop_reason'], 'pilot_incomplete')
        p.run(out, pilot_words=2, workers=1, transport=fake)
        self.assertEqual(len(fake.calls), 4)
        self.assertTrue(p.status(out)['pilot_complete'])
        self.assertEqual(p.status(out)['stop_reason'], 'pilot_complete')

    def test_all_credit_error_codes_stop_and_retain_no_unsent_reservation(self):
        for code in p.CREDIT_ERRORS:
            with self.subTest(code=code), tempfile.TemporaryDirectory() as directory:
                root = pathlib.Path(directory)
                corpus(root)
                out = root/'out'
                p.prepare(root,out,'27.99')
                fake = FakeTransport([p.HTTPFailure(429,code)])
                p.run(out,pilot_words=1,transport=fake)
                p.run(out,pilot_words=1,transport=fake)
                self.assertEqual(len(fake.calls),1)
                self.assertEqual(p.status(out)['stop_reason'],code)
                self.assertEqual(p.status(out)['reserved_nanodollars'],0)

    def test_raw_incomplete_response_preserves_usage_and_id(self):
        out = self.prepared()
        fake = FakeTransport()
        def incomplete(request):
            raw = fake(request)
            raw['status'] = 'incomplete'
            return raw
        p.run(out,pilot_words=1,transport=incomplete)
        row = p.Ledger(out/'ledger.sqlite').rows()[0]
        self.assertEqual(row['state'],'invalid_output')
        self.assertEqual(row['response_id'],'resp_fake_1')
        self.assertGreater(row['spent'],0)
        self.assertEqual(json.loads((out/'responses'/(row['id']+'.json')).read_text())['status'],'incomplete')

    def test_successful_body_is_bounded_and_artifacts_are_private(self):
        import io
        with self.assertRaises(p.PipelineError): p.read_bounded(io.BytesIO(b'x'*(p.MAX_BODY+1)))
        out = self.prepared()
        p.run(out,pilot_words=1,transport=FakeTransport())
        for path in out.rglob('*'):
            if path.is_file(): self.assertEqual(path.stat().st_mode & 0o077,0, str(path))

    def test_continue_cannot_bypass_pilot(self):
        out = self.prepared()
        with self.assertRaises(p.PipelineError): p.run(out,continue_run=True,transport=FakeTransport())

    def test_model_mismatch_is_a_persistent_anomaly(self):
        out = self.prepared()
        fake = FakeTransport()
        def wrong_model(request):
            raw = fake(request)
            raw['model'] = 'unexpected-paid-model'
            return raw
        p.run(out,pilot_words=1,transport=wrong_model)
        self.assertEqual(len(fake.calls),1)
        self.assertEqual(p.status(out)['stop_reason'],'response_model_mismatch')

    def test_model_mismatch_stop_is_atomic_with_settlement(self):
        out = self.prepared()
        contexts = p.read_contexts(out)[:1]
        ledger = p.Ledger(out/'ledger.sqlite')
        ids, supplied, models = p.reserve_job(ledger, contexts)
        fake = FakeTransport()
        def wrong_model(request):
            raw = fake(request)
            raw['model'] = 'unexpected-paid-model'
            return raw
        settle = ledger.settle
        def crash_after_settlement(*args):
            settle(*args)
            raise KeyboardInterrupt()
        with patch.object(ledger, 'settle', side_effect=crash_after_settlement):
            with self.assertRaises(KeyboardInterrupt):
                p.send_phase(out, ledger, ids[0], p.make_request(supplied, 'draft', models[0]),
                             supplied, 'draft', wrong_model, threading.Event())
        reopened = p.Ledger(out/'ledger.sqlite')
        self.assertEqual(reopened.totals()['stop_reason'], 'response_model_mismatch')
        row = reopened.rows()[0]
        self.assertEqual(row['spent'], row['maximum'])
        self.assertEqual(row['reserved'], 0)
        self.assertEqual(row['response_model'], 'unexpected-paid-model')
        with self.assertRaises(p.PipelineError): reopened.dispatch(ids[1])

    def test_model_mismatch_recovery_blocks_legacy_crash_window(self):
        for existing_batch in (False, True):
            with self.subTest(existing_batch=existing_batch), tempfile.TemporaryDirectory() as directory:
                root = pathlib.Path(directory)
                corpus(root)
                out = root/'out'
                p.prepare(root, out, '27.99')
                contexts = p.read_contexts(out)[:1]
                ledger = p.Ledger(out/'ledger.sqlite')
                ids, supplied, models = p.reserve_job(ledger, contexts)
                fake = FakeTransport()
                request = p.make_request(supplied, 'draft', models[0])
                raw = fake(request)
                raw['model'] = 'unexpected-paid-model'
                ledger.dispatch(ids[0])
                # Reproduce rows committed by the previous runner before its separate stop write.
                with ledger.transaction() as db:
                    db.execute("UPDATE requests SET state='complete',spent=maximum,reserved=0,usage=?,response_id=?,response_model=? WHERE id=?",
                               (json.dumps(raw['usage']), raw['id'], raw['model'], ids[0]))
                    ledger._transition(db, ids[0], 'complete')
                p.atomic_json(out/'responses'/(ids[0]+'.json'), raw)
                if existing_batch:
                    p.atomic_json(out/'drafts'/(ids[0]+'.json'), dict(request_id=ids[0], prompt_version=p.VERSION,
                                  model=models[0], response_model=raw['model'], response_id=raw['id'],
                                  usage=raw['usage'], items=p.response_content(raw)['items']))
                p.run(out, pilot_words=1, transport=fake)
                self.assertEqual(len(fake.calls), 1, 'Recovery must never send the reserved review')
                self.assertEqual(p.status(out)['stop_reason'], 'response_model_mismatch')
                self.assertFalse(list((out/'reviews').glob('*.json')))

    def test_model_snapshot_identity_is_accepted(self):
        out = self.prepared()
        fake = FakeTransport()
        def snapshot_model(request):
            raw = fake(request)
            raw['model'] += '-2026-10-30'
            return raw
        p.run(out, pilot_words=1, transport=snapshot_model)
        self.assertEqual(len(fake.calls), 2)
        self.assertEqual(p.status(out)['counts']['accepted'], 1)
        self.assertEqual(p.status(out)['stop_reason'], 'pilot_complete')

    def test_rpc_credentials_stay_in_memory_and_transport_redacts_echo(self):
        import io
        service_dir = self.root/'.claude-code-router'
        service_dir.mkdir()
        (service_dir/'service.json').write_text(json.dumps({'url': 'http://127.0.0.1:3458/?ccr_web_token=test-rpc-token'}))
        key = 'sk-test-only-never-production'
        config = {'value': {'Providers': [{'name':'openai-credits','api_base_url':'https://api.openai.com/v1','api_key':key}]}}
        class Opener:
            def __init__(self): self.requests = []
            def open(self, request, timeout):
                self.requests.append((request,timeout))
                return io.BytesIO(json.dumps(config).encode())
        rpc = Opener()
        with patch.object(p.Path,'home',return_value=self.root), patch.object(p.urllib.request,'build_opener',return_value=rpc):
            self.assertEqual(p.load_credentials(),key)
        request, timeout = rpc.requests[0]
        self.assertEqual(request.full_url,'http://127.0.0.1:3458/api/ccr/rpc')
        self.assertEqual(json.loads(request.data),{'method':'getConfig','args':[]})
        self.assertEqual(request.get_header('X-ccr-web-auth'),'test-rpc-token')
        config['value']['Providers'][0]['api_base_url']='https://example.org/v1'
        with patch.object(p.Path,'home',return_value=self.root), patch.object(p.urllib.request,'build_opener',return_value=rpc):
            with self.assertRaises(p.PipelineError): p.load_credentials()
        class API:
            def open(self, request, timeout):
                self.request,self.timeout = request,timeout
                return io.BytesIO(json.dumps({'id':'resp_test','echo':key}).encode())
        api = API()
        transport = p.OpenAITransport(); transport.key=key; transport.opener=api
        self.assertEqual(transport({'model':'gpt-6.1-sol'})['echo'],'[REDACTED]')
        self.assertEqual(api.request.full_url,'https://api.openai.com/v1/responses')
        self.assertLessEqual(api.timeout,120)
        self.assertIsNone(p.NoRedirect().redirect_request(None,None,302,'',{},'https://example.org'))

    def test_report_rejects_tampered_context_bound_durable_batch(self):
        out = self.prepared()
        p.run(out,pilot_words=1,transport=FakeTransport())
        path = next((out/'reviews').glob('*.json'))
        batch=json.loads(path.read_text())
        batch['items'][0]['context_hash']='tampered'
        path.write_text(json.dumps(batch))
        with self.assertRaises(p.InvalidOutput): p.report(out)

    def test_events_recover_incomplete_trailing_record_from_ledger(self):
        out = self.prepared()
        p.run(out, pilot_words=1, transport=FakeTransport())
        path = out/'events.ndjson'
        original = path.read_bytes()
        lines = original.splitlines(keepends=True)
        for suffix in (lines[-1][:10], lines[-1].rstrip(b'\n'), b'{"seq":', b'{"state":"\xe4'):
            with self.subTest(suffix=suffix):
                path.write_bytes(b''.join(lines[:-1])+suffix)
                try:
                    p.report(out)
                except (p.PipelineError, UnicodeDecodeError) as error:
                    self.fail('Incomplete trailing event was not recovered: '+str(error))
                self.assertEqual(path.read_bytes(), original)
                p.report(out)
                self.assertEqual(path.read_bytes(), original, 'Recovery must not duplicate transitions')

    def test_events_reject_corruption_outside_incomplete_tail(self):
        out = self.prepared()
        p.run(out, pilot_words=1, transport=FakeTransport())
        path = out/'events.ndjson'
        lines = path.read_bytes().splitlines(keepends=True)
        for corrupted in (b'{bad}\n'+b''.join(lines[1:]), b''.join(lines[:-1])+b'{bad}\n'):
            with self.subTest(corrupted=corrupted):
                path.write_bytes(corrupted)
                with self.assertRaisesRegex(p.PipelineError, 'events_require_reconciliation'):
                    p.report(out)
                self.assertEqual(path.read_bytes(), corrupted)

    def test_process_lock_blocks_competing_runner(self):
        out = self.prepared()
        with p.process_lock(out):
            with self.assertRaises(p.PipelineError): p.run(out,pilot_words=1,transport=FakeTransport())

    def test_smaller_astra_job_precedes_cheaper_pair(self):
        out = self.prepared([record('a',1),record('b',2)])
        contexts = p.read_contexts(out)[:2]
        draft=p.maximum_cost(p.make_request(contexts[:1],'draft',p.PAIRS[0][0]))
        review=p.maximum_cost(p.make_request(contexts[:1],'review',p.PAIRS[0][1]),20000)
        ledger=p.Ledger(self.root/'small-ledger',draft+review)
        ids,batch,models=p.reserve_job(ledger,contexts)
        self.assertEqual(len(batch),1)
        self.assertEqual(models,p.PAIRS[0])

    def test_unknown_usage_fields_are_conservatively_charged(self):
        for usage in (None,{}, {'input_tokens':5,'output_tokens':3,'input_tokens_details':{'cached_tokens':6}},
                      {'input_tokens':True,'output_tokens':1}):
            with self.subTest(usage=usage): self.assertIsNone(p.usage_cost('gpt-6.1-sol',usage))

    def test_output_path_inside_corpus_rejected(self):
        corpus(self.root)
        with self.assertRaises(p.PipelineError): p.prepare(self.root, self.root/'content/vocabulary/out','27.99')


if __name__ == '__main__':
    unittest.main()
