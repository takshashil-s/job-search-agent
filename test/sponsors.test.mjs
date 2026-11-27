/**
 * src/lib/sponsors.js -- government registers of visa sponsors, and matching
 * a job board's brand name to a register's legal name. The samples copy the
 * real files' shapes (gov.uk CSV, Canada and Ireland spreadsheets, the IND and
 * SIRI pages).
 */
import {
  words, core, buildIndex, licensedIn, coresOf, parseCsv, parseUk, parseCanada, parseIreland,
  parseNetherlands, parseDenmark, ukCsvUrl, canadaXlsxUrls, irelandXlsxUrl, REGISTER_COUNTRIES,
} from '../src/lib/sponsors.js';
import { suite } from './helpers.mjs';

const t = suite('sponsors: government registers of visa sponsors');

t.section('legal name -> brand core');
t.is('Ltd and a corporate word go', core('Monzo Bank Ltd'), 'monzo');
t.is('Limited and Payments go', core('Wise Payments Limited'), 'wise');
t.is('B.V. goes', core('Adyen N.V.'), 'adyen');
t.is('A/S goes', core('Novo Nordisk A/S'), 'novo nordisk');
t.is('a country in brackets goes', core('Google (UK) Limited'), 'google');
t.is('.com goes on both sides', core('Trainline.com Ltd'), core('Trainline'));
t.is('Booking.com B.V. matches Booking.com', core('Booking.com B.V.'), core('Booking.com'));
t.is('Danish letters', core('Mærsk Line A/S'), 'maersk line');
t.is('accents', core('Société Générale'), 'societe generale');
t.is('R&D is a corporate word', core('Intercom R&D Unlimited Company'), 'intercom');
t.is('Computing and U.K. go', core('Snowflake Computing U.K. Limited'), 'snowflake');
t.is('a distinctive second word stays', core('Costello Medical Consulting Limited'), 'costello medical');

t.section('look-alikes that must not match');
t.not = (label, a, b) => t.ok(label, a !== b);
t.not('Wise Owl Care is not Wise', core('Wise Owl Care Ltd'), core('Wise'));
t.not('a leading "AB" is a name, not a legal form', core('Ab Rogers Limited'), core('Rogers'));
t.not('Snowflake Gelato is not Snowflake', core('Snowflake Gelato Group Ltd'), core('Snowflake'));
t.is('a name of only corporate words has no core', core('Global Services Ltd'), '');
t.is('too short to trust', core('AB Ltd'), '');
t.eq('words keeps "and"', words('Ben & Jerry'), ['ben', 'and', 'jerry']);

t.section('looking up an employer');
const index = buildIndex({ cores: { uk: coresOf(['Monzo Bank Ltd', 'Wise Payments Limited']), ireland: coresOf(['Stripe Payments Europe Limited']) } });
t.is('Monzo in the UK', licensedIn(index, 'Monzo', 'uk'), 'uk');
t.is('Wise in the UK', licensedIn(index, 'Wise', 'uk'), 'uk');
t.is('Stripe in Ireland', licensedIn(index, 'Stripe', 'ireland'), 'ireland');
t.is('Stripe is not on the UK sample', licensedIn(index, 'Stripe', 'uk'), null);
t.is('a register applies only to its own country', licensedIn(index, 'Monzo', 'ireland'), null);
t.is('a country with no register', licensedIn(index, 'Monzo', 'germany'), null);
t.is('no country', licensedIn(index, 'Monzo', null), null);
t.is('no index', licensedIn(null, 'Monzo', 'uk'), null);
t.eq('the five registers', REGISTER_COUNTRIES, ['uk', 'ireland', 'canada', 'netherlands', 'denmark']);

t.section('CSV');
t.eq('quotes, commas and doubled quotes', parseCsv('a,"b, c","say ""hi"""\r\nd,e,f\n'), [['a', 'b, c', 'say "hi"'], ['d', 'e', 'f']]);
t.eq('a newline inside quotes', parseCsv('"x\ny",z'), [['x\ny', 'z']]);

t.section('UK: Home Office register');
const ukCsv = `Organisation Name,Town/City,County,Type & Rating,Route
Monzo Bank Ltd,London,,Worker (A rating),Skilled Worker
Google (UK) Limited,London,,Worker (A (Premium)),Skilled Worker
"Smith, Jones & Co Ltd",Leeds,,Worker (A (SME+)),Global Business Mobility: Senior or Specialist Worker
Revolut Ltd,London,,Worker (A rating),Scale-up
Downgraded Ltd,Leeds,,Worker (B rating),Skilled Worker
Choir Ltd,York,,Temporary Worker (A rating),Creative Worker
`;
t.eq('A-rated, professional routes; B-rated and other routes dropped', parseUk(ukCsv),
  ['Monzo Bank Ltd', 'Google (UK) Limited', 'Smith, Jones & Co Ltd', 'Revolut Ltd']);
t.throws('a changed layout is an error, not an empty list', () => parseUk('Name,Town\nA,B\n'));
t.is('the current CSV link on the gov.uk page',
  ukCsvUrl('<a href="https://assets.publishing.service.gov.uk/media/abc/Register_-_2026-11-27.csv">CSV</a>'),
  'https://assets.publishing.service.gov.uk/media/abc/Register_-_2026-11-27.csv');

t.section('Canada: positive LMIA list');
const caRows = [
  ['Employers Who Were Issued a Positive LMIA ... April to June 2026'],
  ['Province/Territory', 'Program Stream', 'Employer', 'Address', 'Occupation'],
  ['Ontario', 'Global Talent Stream  ', 'Shopify Inc.', 'Ottawa', '21231-Software engineers'],
  ['Ontario', 'High Wage          ', 'Wealthsimple Technologies Inc.', 'Toronto', '21232'],
  ['Alberta', 'Primary Agriculture  ', 'Some Farm Ltd', 'Red Deer', '85100'],
  ['Alberta', 'Low Wage            ', 'Some Diner', 'Calgary', '65201'],
  ['4. Effective September 2024, NOC 2021 is being used.'],
];
t.eq('high-wage and Global Talent only', parseCanada(caRows), ['Shopify Inc.', 'Wealthsimple Technologies Inc.']);
const pkg = { result: { resources: [
  { format: 'XLSX', language: ['en'], url: 'https://x/resource/zzz/download/tfwp_2025q4_pos_en.xlsx' },
  { format: 'XLSX', language: ['fr'], url: 'https://x/resource/aaa/download/tfwp_2026q2_pos_fr.xlsx' },
  { format: 'XLSX', language: ['en'], url: 'https://x/resource/aaa/download/tfwp_2026q2_pos_en.xlsx' },
  { format: 'XLSX', language: ['en'], url: 'https://x/resource/bbb/download/tfwp_2026q1_pos_en.xlsx' },
] } };
t.eq('English files, newest quarter first (by file name, not the random path)', canadaXlsxUrls(pkg, 2),
  ['https://x/resource/aaa/download/tfwp_2026q2_pos_en.xlsx', 'https://x/resource/bbb/download/tfwp_2026q1_pos_en.xlsx']);

t.section('Ireland: permits issued to companies');
t.eq('this year\'s layout', parseIreland([
  ['Employer Name', 'Permits Issued Jan', 'Permits Issued Grand Total'],
  ['Stripe Payments Europe Limited', '3', '40'], ['Total', '3226', '33362'],
]), ['Stripe Payments Europe Limited']);
t.eq('last year\'s layout: blank header over month columns', parseIreland([
  ['', 'January', 'February', 'Grand Total'], ['Grand Total', '3798', '2994', '31044'],
  [' IQVIA RDS IRELAND LTD', '', '1', '2'], ['19th Hole Hospitality Limited', '', '1', '1'],
]), ['IQVIA RDS IRELAND LTD', '19th Hole Hospitality Limited']);
t.is('the spreadsheet link, made absolute',
  irelandXlsxUrl('<a href="/en/publications/publication-files/permits-issued-to-companies-2025.xlsx">x</a>'),
  'https://enterprise.gov.ie/en/publications/publication-files/permits-issued-to-companies-2025.xlsx');

t.section('Netherlands and Denmark: web pages');
t.eq('IND: one <th scope="row"> per sponsor', parseNetherlands(`<table><tr><th scope="col">Organisation</th><th scope="col">KVK</th></tr>
<tr><th scope="row">Adyen N.V.</th><td>34259528</td></tr>
<tr><th scope="row">"AAE" Advanced &amp; Automated B.V.</th><td>17037842</td></tr></table>`),
['Adyen N.V.', '"AAE" Advanced & Automated B.V.']);
t.eq('text escaped twice keeps one level, not none', parseNetherlands('<th scope="row">A &amp;quot;B&amp;quot; &amp; C</th>'),
  ['A &quot;B&quot; & C']);
t.eq('SIRI: first cell of each row, header skipped', parseDenmark(`<table>
<tr><td><h4>Name of company</h4></td><td><h4>CVR no.</h4></td></tr>
<tr><td><p class="bodycopy-small">&amp;TRADITION A/S</p></td><td><p>18169304</p></td></tr>
<tr><td><p class="bodycopy-small">3Shape A/S&nbsp;</p></td><td><p>25553489&nbsp;</p></td></tr></table>`),
['&TRADITION A/S', '3Shape A/S']);

t.done();
