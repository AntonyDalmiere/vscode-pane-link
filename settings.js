'use strict';
// Use the same defaults and bounds as the Settings UI, even for hand-edited JSON.
const groups = require('./package.json').contributes.configuration;
const properties = Object.assign({}, ...groups.map(group=>group.properties));

function readSettings(config) {
  const values={};
  for (const [fullKey,schema] of Object.entries(properties)) {
    const key=fullKey.slice('paneLink.'.length);
    const raw=config.get(key,schema.default);
    if(schema.type==='integer'){
      values[key]=Number.isInteger(raw)
        ? Math.max(schema.minimum, Math.min(schema.maximum,raw)) : schema.default;
    } else {
      const valid=schema.enum ? schema.enum.includes(raw) : typeof raw===schema.type;
      values[key]=valid ? raw : schema.default;
    }
  }
  return values;
}

function retryDelay(settings,attempt) {
  return Math.min(settings.maxRetryDelayMs,settings.retryDelayMs*2**Math.min(16,attempt-1));
}
module.exports={readSettings,retryDelay};
