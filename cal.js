// cal.js - mu = typical value, sd = normal spread. Starting values are estimates.
const CAL = {
  version: 'estimate-1',
  asym:      { mu: 0.030, sd: 0.012 },
  tilt:      { mu: 7.5,   sd: 4.0 },
  open:      { mu: 0.325, sd: 0.06 },
  gap:       { mu: 1.22,  sd: 0.15 },
  jaw:       { mu: 0.81,  sd: 0.05 },
  midLower:  { male: { mu: 0.95, sd: 0.10 }, female: { mu: 1.03, sd: 0.10 } },
  icdFace:   { mu: 0.25,  sd: 0.025 },
  icdNose:   { male: { mu: 0.89, sd: 0.13 }, female: { mu: 1.01, sd: 0.11 } },
  lipRatio:  { mu: 0.65,  sd: 0.12 },
  mouthNose: { mu: 1.6,   sd: 0.2 },
  tex:       { mu: 4.0,   sd: 1.8 },
  blotch:    { mu: 0.07,  sd: 0.035 },
  red:       { mu: 1.6,   sd: 0.7 }
};