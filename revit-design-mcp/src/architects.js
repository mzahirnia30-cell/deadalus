// architects.js — Pritzker laureate design DNA.
// Loads data/architects.json once, detects architect aliases inside parsed
// briefs, and applies the DNA to a real concept: facade style forced to the
// architect's system, envelope ratio biased, massing variant nudged toward
// their bias, wall type + material tags propagated into the plan payload.
// Deterministic: same (spec, seed, architect) always yields the same design.
'use strict';

const fs = require('fs');
const path = require('path');

const DB = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'architects.json'), 'utf8'));
const BY_ID = new Map(DB.architects.map(a => [a.id, a]));

// Longest-alias-first so "zaha hadid" wins over "zaha" and "tadao ando" over "ando".
const ALIAS_INDEX = DB.architects
  .flatMap(a => a.aliases.map(alias => ({ alias: alias.toLowerCase(), id: a.id })))
  .sort((x, y) => y.alias.length - x.alias.length);

/** Detect an architect in normalized (lowercased) brief text. Returns id | null. */
function detectArchitect(normalizedText) {
  const g = String(normalizedText || '');
  if (!g) return null;
  for (const { alias, id } of ALIAS_INDEX) {
    if (g.includes(alias)) return id;
  }
  return null;
}

/**
 * Apply architect DNA to a concept. Mutates the concept's facade, envelope,
 * grid and honesty fields, and returns the applied DNA record.
 * spec.style may carry the detected architect id (set by parse.js).
 */
function applyArchitectDNA(concept, spec) {
  const dnaId = (spec && spec.architect) || null;
  if (!dnaId) return null;
  const dna = BY_ID.get(dnaId);
  if (!dna) return null;

  // 1 — facade: the architect's system overrides the seeded pick.
  concept.facade = {
    key: dna.facade.style,
    fa: dna.facade.fa,
    en: dna.facade.en,
    color: dna.facade.color,
    wallOpen: dna.facade.openRatio,
    architect: dna.id,
  };

  // 2 — envelope proportion: bias the plate toward the architect's ratio.
  //     SANAA 1.65 (thin & wide) vs Ando 1.05 (near-square).
  const target = dna.envelopeRatio || 1.18;
  const fp = concept.envelope.w * concept.envelope.d; // keep footprint
  concept.envelope.w = Math.round(Math.sqrt(fp * target) * 10) / 10;
  concept.envelope.d = Math.round((fp / concept.envelope.w) * 10) / 10;

  // 3 — massing nudge: if the current variant is outside the bias list and
  //     the spec didn't force one, switch to the architect's first bias.
  if (dna.massingBias && dna.massingBias.length && !concept.specVariantForced) {
    const allowed = dna.massingBias.filter(v => ['bar', 'L', 'U', 'courtyard', 'tower', 'terraced'].includes(v));
    if (allowed.length && !allowed.includes(concept.variant)) concept.variant = allowed[0];
  }
  concept.variantName = concept.variant === 'L' ? { fa: 'ال شکل', en: 'L-shape' }
    : concept.variant === 'U' ? { fa: 'U شکل', en: 'U-shape' }
    : concept.variant === 'courtyard' ? { fa: 'حیاط مرکزی', en: 'Courtyard' }
    : concept.variant === 'tower' ? { fa: 'برج با پایه', en: 'Tower + Podium' }
    : concept.variant === 'terraced' ? { fa: 'پله‌ای', en: 'Terraced' }
    : { fa: 'خطی', en: 'Bar' };

  // 5 — propagate doctrine into the concept for plan.js + clients.
  concept.architectDna = {
    id: dna.id,
    name: dna.name,
    pritzker: dna.pritzker,
    wallType: dna.wallType,
    materials: dna.materials,
    light: dna.light,
    keywordsFa: dna.keywordsFa,
    keyWorks: dna.keyWorks,
  };

  return dna;
}

/** The DNA critique line — call AFTER concept.critique exists. */
function dnaCritiqueNote(dna) {
  if (!dna) return null;
  return {
    fa: `سبک ${dna.name} اعمال شد: ${dna.facade.fa}، ${dna.light.split(';')[0]}`,
    en: `${dna.name} DNA applied: ${dna.facade.en}; ${dna.light.split(';')[0]}`,
  };
}

function listArchitects() {
  return DB.architects.map(a => ({
    id: a.id,
    name: a.name,
    pritzker: a.pritzker,
    nationality: a.nationality,
    aliases: a.aliases,
    facade: a.facade.en,
    massing: a.massingBias,
    materials: a.materials,
    keywordsFa: a.keywordsFa,
  }));
}

module.exports = { detectArchitect, applyArchitectDNA, dnaCritiqueNote, listArchitects, DB };
