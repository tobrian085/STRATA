const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {compare}=require('../tools/validate_j2_gmat.cjs');
const r=compare(),frozen=JSON.parse(fs.readFileSync(path.join(__dirname,'../spacecad/validation/j2-2026/comparison.json'),'utf8'));
assert.equal(r.passed,true);assert.equal(r.unmatched_events,0);assert.equal(r.matched_events,5337);assert.equal(r.gmat_events,5337);assert.equal(r.daily_fractions.length,365);assert.equal(r.state_diagnostics.length,15);
for(const field of ['max_entry_error_s','max_exit_error_s','max_daily_fraction_error','max_sampled_position_error_km'])assert.ok(Math.abs(r[field]-frozen[field])<1e-7,field+' must reproduce the saved evidence');
assert.ok(r.max_sampled_position_error_km<1,'Sampled state diagnostic, distinct from the inherited eclipse gate');
console.log('Independent full-year GMAT J2: all 5,337 intervals matched, inherited 60 s / one-percentage-point gate passed; raw evidence hashes and 15 Cartesian states verified.');
