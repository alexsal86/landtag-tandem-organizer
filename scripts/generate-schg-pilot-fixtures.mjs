// Erzeugt ausschließlich synthetische Pilotdaten für den Gesetzesreader.
// Es werden keine amtlichen Texte abgerufen, gespeichert oder nachgebildet.
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';

const outputDirectory = new URL('../data/legal-import/schg-bw/', import.meta.url);
const actKey = 'de-bw/pilot/synthetisches-schulgesetz/2026';
const sourceKey = 'synthetic/schg-bw-pilot/v1';
const sourceUrl = 'https://example.test/synthetic/schg-bw-pilot';
const retrievedAt = '2026-12-03T09:00:00Z';
const generatedOn = '2026-12-03';

const canonicalizeJson = value => {
  const normalize = current => {
    if (Array.isArray(current)) return current.map(normalize);
    if (current && typeof current === 'object') {
      return Object.keys(current)
        .sort()
        .reduce((result, key) => {
          if (current[key] !== undefined) result[key] = normalize(current[key]);
          return result;
        }, {});
    }
    return current;
  };
  return JSON.stringify(normalize(value));
};

const sha256 = value => createHash('sha256').update(value).digest('hex');

const provenance = {
  pilot: 'schg-bw',
  synthetic: true,
  real_law: false,
  historical_claim: false,
  generated_by: 'scripts/generate-schg-pilot-fixtures.mjs',
};

const paragraph = (label, text) => ({ label, text, heading: null });

const provision = ({ key, type, label, heading, paragraphs = [], children = [], changeType = 'original', variant }) => ({
  canonical_key: `${actKey}/${key}`,
  provision_type: type,
  label,
  heading,
  text: paragraphs.map(item => `${item.label} ${item.text}`).join('\n'),
  text_format: 'plain',
  paragraphs,
  status: 'in_force',
  change_type: changeType,
  completeness: 'complete',
  valid_from: variant === 'current' ? '2026-08-01' : '2025-08-01',
  valid_to: variant === 'current' ? null : '2026-08-01',
  source_key: sourceKey,
  source_url: `${sourceUrl}/provision/${key}`,
  source_document_id: `SYNTH-SCHG-BW-${variant === 'current' ? '2026' : '2025'}-${key}`,
  source_retrieved_at: retrievedAt,
  verification_status: 'unverified',
  content_hash: '',
  provenance,
  external_identifiers: [{ scheme: 'pilot', value: `SYNTH-SCHG-BW-${variant === 'current' ? '2026' : '2025'}-${key}` }],
  children,
});

const hashProvisions = nodes => nodes.map(node => {
  const children = hashProvisions(node.children);
  const contentHash = sha256(JSON.stringify({
    label: node.label,
    heading: node.heading,
    text: node.text,
    paragraphs: node.paragraphs,
  }));
  return { ...node, content_hash: contentHash, children };
});

const buildProvisions = variant => {
  return hashProvisions([
    provision({
      key: 'teil-1',
      type: 'part',
      label: 'Teil 1',
      heading: 'Synthetische Grundlagen',
      variant,
      children: [
        provision({
          key: 'abschnitt-1',
          type: 'section',
          label: 'Abschnitt 1',
          heading: 'Synthetischer Auftrag',
          variant,
          children: [
            provision({
              key: 'paragraph-1',
              type: 'paragraph',
              label: '§ 1',
              heading: 'Synthetischer Bildungsauftrag',
              variant,
              paragraphs: [
                paragraph('(1)', 'Diese Vorschrift ist ausschließlich Bestandteil eines synthetischen Pilotdatensatzes für den Gesetzesreader.'),
                paragraph('(2)', 'Sie beschreibt einen erfundenen Bildungsauftrag und hat keine rechtliche Wirkung.'),
              ],
            }),
            provision({
              key: 'paragraph-2',
              type: 'paragraph',
              label: '§ 2',
              heading: 'Synthetischer Geltungsbereich',
              variant,
              paragraphs: [
                paragraph('(1)', 'Der synthetische Geltungsbereich umfasst ausschließlich die Testumgebung und keine realen Schulverhältnisse.'),
              ],
            }),
          ],
        }),
        provision({
          key: 'abschnitt-2',
          type: 'section',
          label: 'Abschnitt 2',
          heading: 'Synthetische Gliederung',
          variant,
          children: [
            provision({
              key: 'paragraph-3',
              type: 'paragraph',
              label: '§ 3',
              heading: 'Synthetische Schularten',
              variant,
              paragraphs: [
                paragraph('(1)', 'Der Pilot unterscheidet eine synthetische Grundschule und eine synthetische weiterführende Schule.'),
                paragraph('(2)', 'Die Einteilung dient nur der Prüfung des hierarchischen Inhaltsverzeichnisses.'),
              ],
            }),
            provision({
              key: 'paragraph-4',
              type: 'paragraph',
              label: '§ 4',
              heading: 'Synthetische Schulpflicht',
              variant,
              changeType: variant === 'current' ? 'text_change' : 'original',
              paragraphs: variant === 'current'
                ? [
                    paragraph('(1)', 'Die synthetische Schulpflicht beginnt im Pilotjahr 2026.'),
                    paragraph('(2)', 'Sie endet mit dem synthetischen Schuljahresende und begründet keine Rechte oder Pflichten.'),
                  ]
                : [
                    paragraph('(1)', 'Die synthetische Schulpflicht beginnt im Pilotjahr 2025.'),
                    paragraph('(2)', 'Sie endet mit dem synthetischen Schuljahresende und begründet keine Rechte oder Pflichten.'),
                  ],
            }),
          ],
        }),
      ],
    }),
    provision({
      key: 'teil-2',
      type: 'part',
      label: 'Teil 2',
      heading: 'Synthetisches Schulverhältnis',
      variant,
      children: [
        provision({
          key: 'paragraph-5',
          type: 'paragraph',
          label: '§ 5',
          heading: 'Synthetische Mitwirkung',
          variant,
          paragraphs: [
            paragraph('(1)', 'Die synthetische Mitwirkung ist ein Testgegenstand ohne rechtliche Bedeutung.'),
          ],
        }),
        ...(variant === 'current'
          ? [
              provision({
                key: 'paragraph-6',
                type: 'paragraph',
                label: '§ 6',
                heading: 'Synthetische Datenerhebung',
                variant,
                changeType: 'inserted',
                paragraphs: [
                  paragraph('(1)', 'Der Pilot erhebt ausschließlich erfundene Testdaten.'),
                  paragraph('(2)', 'Eine Verarbeitung realer personenbezogener Daten findet nicht statt.'),
                ],
              }),
            ]
          : []),
      ],
    }),
  ]);
};

const buildDocument = variant => {
  const isCurrent = variant === 'current';
  const provisions = buildProvisions(variant);
  const versionContentHash = sha256(canonicalizeJson(provisions));
  return {
    format: 'legal-act-import',
    schema_version: '1.0.0',
    source: {
      source_key: sourceKey,
      publisher: 'Synthetische Pilotquelle (kein amtlicher Herausgeber)',
      source_url: sourceUrl,
      retrieved_at: retrievedAt,
      usage_basis: 'synthetic-test-data',
      provenance: {
        ...provenance,
        rights_status: 'synthetic-only',
        note: 'Keine Nutzung amtlicher Volltexte; der reale Import ist bis zur Rechteklärung blockiert.',
      },
    },
    act: {
      canonical_key: actKey,
      jurisdiction: 'land',
      title: 'Synthetisches Schulgesetz Baden-Württemberg (Pilot)',
      short_title: 'SynthSchG BW (Pilot)',
      official_abbreviation: 'SynthSchG BW',
      gliederungsnummer: 'PILOT-2200',
      official_reference: 'SYNTHETISCH – keine amtliche Fundstelle',
      source_url: `${sourceUrl}/act`,
      description: 'Ausschließlich synthetische Daten für den Reader-Pilot. Kein amtlicher Gesetzestext, keine historische Fassung des Schulgesetzes Baden-Württemberg und keine Rechtswirkung.',
      external_identifiers: [
        { scheme: 'pilot', value: 'SYNTH-SCHG-BW-2026' },
        { scheme: 'source-doc', value: 'SYNTH-SCHG-BW-PILOT' },
      ],
    },
    version: {
      version_kind: 'consolidated',
      version_label: isCurrent ? 'Synthetische Pilotfassung 2026/27' : 'Synthetische Pilotfassung 2025/26',
      status: isCurrent ? 'in_force' : 'repealed',
      completeness: 'complete',
      valid_from: isCurrent ? '2026-08-01' : '2025-08-01',
      valid_to: isCurrent ? null : '2026-08-01',
      promulgated_on: isCurrent ? '2026-07-15' : '2025-07-15',
      official_reference: 'SYNTHETISCH – keine amtliche Fundstelle',
      source_key: sourceKey,
      source_url: `${sourceUrl}/version/${variant}`,
      source_document_id: isCurrent ? 'SYNTH-SCHG-BW-2026' : 'SYNTH-SCHG-BW-2025',
      source_retrieved_at: retrievedAt,
      verification_status: 'unverified',
      content_hash: versionContentHash,
      provenance: {
        ...provenance,
        variant,
        note: 'Nicht gegen eine Originalquelle geprüft, weil keine zulässig nutzbare reale Quelle vorliegt.',
      },
      notes: isCurrent
        ? 'Synthetische aktuelle Pilotfassung. Keine historische SchG-Fassung, kein amtlicher Wortlaut.'
        : 'Synthetische ältere Pilotfassung ausschließlich für den Fassungsvergleich. Keine historische SchG-Fassung, kein amtlicher Wortlaut.',
    },
    provisions,
  };
};

const collect = nodes => nodes.flatMap(node => [node, ...collect(node.children)]);

await mkdir(outputDirectory, { recursive: true });

const fixtures = [];
for (const variant of ['previous', 'current']) {
  const document = buildDocument(variant);
  const nodes = collect(document.provisions);
  const payloadHash = sha256(canonicalizeJson(document));
  const fileName = `pilot-${variant}.json`;
  await writeFile(new URL(fileName, outputDirectory), `${JSON.stringify(document, null, 2)}\n`);
  fixtures.push({
    file: fileName,
    variant,
    version_label: document.version.version_label,
    valid_from: document.version.valid_from,
    valid_to: document.version.valid_to,
    provisions: nodes.length,
    paragraphs: nodes.filter(node => node.provision_type === 'paragraph').length,
    payload_hash: payloadHash,
    version_content_hash: document.version.content_hash,
  });
}

const manifest = {
  format: 'schg-bw-pilot-manifest/v1',
  prepared_on: generatedOn,
  pglite_test_on: generatedOn,
  production_import_date: null,
  real_import_status: 'blocked',
  blocker: 'Für die Volltexte des Schulgesetzes Baden-Württemberg liegt keine Nutzungsfreigabe für den geplanten Anwendungszweck vor.',
  data_classification: 'synthetic-only',
  historical_claim: false,
  legal_act_key: actKey,
  source_key: sourceKey,
  fixtures,
  link: {
    law_title: 'Pilotakte Schulrecht Baden-Württemberg',
    law_short_title: 'SchulR-Pilot',
    jurisdiction: 'land',
    note: 'Die Gesetzesakte wird erst nach dem Import mit der synthetischen Rechtsvorschrift verknüpft.',
  },
  checks: [
    'Beide Dokumente tragen usage_basis=synthetic-test-data.',
    'Beide Fassungen sind vollständig und teilen dieselbe Act-Identität.',
    'Die ältere Fassung endet am Inkrafttretensdatum der aktuellen Fassung.',
    'Die ältere Fassung ist ausdrücklich keine historische SchG-Fassung.',
  ],
};

await writeFile(new URL('manifest.json', outputDirectory), `${JSON.stringify(manifest, null, 2)}\n`);

console.log(`SchG-Pilot-Fixtures erzeugt: ${fixtures.map(item => `${item.file} (${item.provisions} Normen, ${item.payload_hash.slice(0, 12)}…)`).join(', ')}`);
