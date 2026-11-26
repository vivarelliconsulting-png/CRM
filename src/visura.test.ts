import assert from 'node:assert/strict';
import { cfCognome, cfNome, companyFromVisura, parseVisura, splitNome } from './visura.ts';

assert.equal(cfCognome('Rossi'), 'RSS');
assert.equal(cfNome('Gianfranco'), 'GFR'); // 4+ consonants: 1st, 3rd, 4th
assert.deepEqual(splitNome('AMMINISTRATORE UNICO DE LUCA MARIO', 'DLCMRA80C15F205X'), { cognome: 'DE LUCA', nome: 'MARIO' });

const visura = `Camera di Commercio Industria Artigianato e Agricoltura di ROMA
VISURA ORDINARIA SOCIETA' DI CAPITALE
ALFA SERVIZI S.R.L.
DATI ANAGRAFICI
Indirizzo Sede legale ROMA (RM) VIA DEL CORSO 12 CAP 00186
Indirizzo PEC ALFASERVIZI@LEGALMAIL.IT
Numero REA RM - 1234567
Codice fiscale e n.iscr. al Registro Imprese 01234567890
Partita IVA 01234567890
Forma giuridica societa' a responsabilita' limitata
Data atto di costituzione 15/03/2012
Capitale sociale in Euro Deliberato: 10.000,00
Codice ATECO 62.01 - produzione di software non connesso all'edizione
Amministratori
Amministratore Unico
DE LUCA MARIO
Nato a MILANO (MI) il 15/03/1980
Codice fiscale: DLCMRA80C15F205X`;

assert.deepEqual(companyFromVisura(parseVisura(visura)), {
  name: 'ALFA SERVIZI S.R.L.',
  vat: '01234567890',
  pec: 'alfaservizi@legalmail.it',
  ateco: '62.01',
  address: 'VIA DEL CORSO 12, 00186 ROMA (RM)',
  notes: [
    'Dalla visura camerale:',
    "Forma giuridica: societa' a responsabilita' limitata",
    'REA: RM - 1234567',
    'Costituita il 15/03/2012',
    'Capitale sociale: € 10.000,00',
    'Legale rappresentante: DE LUCA MARIO (C.F. DLCMRA80C15F205X, nato/a il 15/03/1980 a MILANO (MI))',
  ].join('\n'),
});
assert.deepEqual(companyFromVisura(parseVisura('testo senza etichette')), {});

// Real layout (Registro Imprese 2026): address wrapped over lines, "Domicilio digitale/PEC", role after the name.
const reale = companyFromVisura(parseVisura(`DATI ANAGRAFICI
Indirizzo Sede legale MONTE ARGENTARIO (GR)
VIA DEL PORTO 16/17/22 CAP
58019 FRAZIONE: PORTO
SANTO STEFANO
Domicilio digitale/PEC beta@legalmail.it
Numero REA GR - 12345
Socio Amministratore
DE LUCA MARIO Rappresentante dell'impresa
Nato a MILANO (MI) il 15/03/1980
Codice fiscale: DLCMRA80C15F205X`));
assert.equal(reale.address, 'VIA DEL PORTO 16/17/22, 58019 MONTE ARGENTARIO (GR)');
assert.equal(reale.pec, 'beta@legalmail.it');
assert.match(reale.notes!, /Legale rappresentante: DE LUCA MARIO/);

console.log('visura: all checks passed');
