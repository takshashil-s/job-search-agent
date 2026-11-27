/**
 * Email rendering for the daily digest.
 *
 * Split out of src/email.js so it can be tested: the file around it opens the
 * database and sends mail at import time, which a unit test must not do.
 *
 * Everything here is pure -- row in, HTML out.
 */
import { industryLabel, subIndustryLabel, placeLabel } from './match.js';

export const esc = (s = '') => String(s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const VERDICT_COLOR = {
  strong: '#0b7a3b',
  'worth applying': '#1f6feb',
  stretch: '#9a6700',
  poor: '#82071e',
};

export const chip = (text, bg, fg = '#fff') =>
  `<span style="background:${bg};color:${fg};border-radius:3px;padding:1px 6px;` +
  `font-size:11px;font-weight:600;white-space:nowrap">${esc(text)}</span>`;

export function roleRow(r, i) {
  const verdict = r.llm_verdict
    ? chip(r.llm_verdict, VERDICT_COLOR[r.llm_verdict] ?? '#57606a')
    : chip('not scored', '#57606a');

  // The LLM reads the posting literally; the regex is a fallback. Prefer it.
  const sp = r.llm_sponsorship ?? r.sponsorship;
  // A government register listing is weaker than the posting's own words,
  // so it only shows when the posting says nothing either way.
  const spChip = sp === 'offered' ? chip('sponsors', '#0b7a3b')
    : sp === 'denied' ? chip('NO sponsorship', '#82071e')
    : r.licensed_sponsor ? chip(`licensed sponsor (${placeLabel(r.licensed_sponsor) ?? r.licensed_sponsor})`, '#dafbe1', '#116329')
    : '';

  const bits = [
    r.location || 'location unstated',
    // The sub-sector is the more useful of the two when it is known: "Payments"
    // says more than "Fintech & banking". A key no longer in the catalogue
    // resolves to null and drops out rather than printing itself.
    (r.sub_industry ? subIndustryLabel(r.sub_industry) : null)
      ?? (r.industry ? industryLabel(r.industry) : null),
    r.llm_level && r.llm_level !== 'right' ? `level: ${r.llm_level}` : null,
    r.variants > 1 ? `+${r.variants - 1} other location${r.variants > 2 ? 's' : ''}` : null,
  ].filter(Boolean).join(' · ');

  const gaps = r.llm_gaps ? JSON.parse(r.llm_gaps) : [];
  const gapLine = gaps.length
    ? `<div style="color:#57606a;font-size:12px;margin-top:4px">Gap: ${esc(gaps[0])}</div>`
    : '';

  return `<tr${i % 2 ? ' style="background:#f6f8fa"' : ''}>
    <td style="padding:10px 8px;vertical-align:top;font-weight:700;font-size:15px;color:#24292f">
      ${r.llm_fit ?? '–'}
    </td>
    <td style="padding:10px 8px;vertical-align:top">
      <a href="${esc(r.url)}" style="color:#0969da;font-weight:600;text-decoration:none;font-size:14px">
        ${esc(r.company)} — ${esc(r.title)}</a>
      <div style="color:#57606a;font-size:12px;margin-top:3px">${esc(bits)}</div>
      ${gapLine}
    </td>
    <td style="padding:10px 8px;vertical-align:top;text-align:right;white-space:nowrap">
      ${verdict}${spChip ? `<div style="margin-top:4px">${spChip}</div>` : ''}
      ${r.llm_salary ? `<div style="color:#57606a;font-size:11px;margin-top:4px">${esc(r.llm_salary)}</div>` : ''}
    </td>
  </tr>`;
}

